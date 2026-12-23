// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IPriceOracle} from "../oracle/IPriceOracle.sol";

interface IAscendStaking {
    function discountBalanceOf(address user) external view returns (uint256);
    function notifyRewardAmount(address token, uint256 amount) external;
    function isRewardToken(address token) external view returns (bool);
}

/// @title AscendDEX
/// @notice Modular constant-product (x*y=k) swap + liquidity, with:
///   - per-pool LP share accounting (per provider, transferable only by removing liquidity),
///   - slippage (`min*`) and `deadline` on every state change,
///   - optional Chainlink Price Feed guard: if both tokens have a feed, swaps that would
///     execute more than `maxOracleDeviationBps` away from the oracle-implied price revert,
///   - ASC fee discounts for staked ASC (utility), and
///   - a protocol share of fees streamed permissionlessly to AscendStaking.
///
/// Non-custodial guarantees:
///  - Reserves only move through user calls: add/remove liquidity and swaps. There is no owner
///    withdraw, no pause, no upgrade, no token blacklist.
///  - `removeLiquidity` never depends on oracles, staking or owner state.
///  - Owner (intended: TimelockController driven by AscendGovernor) may only change bounded
///    technical parameters: fee (<= MAX_FEE_BPS), protocol share (<= MAX_PROTOCOL_SHARE_BPS),
///    discount tiers, oracle feeds/deviation (bounded). Accrued protocol fees can only be sent to
///    the immutable staking contract.
contract AscendDEX is ReentrancyGuard, Ownable2Step {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_FEE_BPS = 100; // 1.00%
    uint256 public constant MAX_PROTOCOL_SHARE_BPS = 5_000; // max 50% of the fee
    uint256 public constant MAX_TIERS = 4;
    uint256 public constant MIN_ORACLE_DEVIATION_BPS = 50; // 0.5%
    uint256 public constant MAX_ORACLE_DEVIATION_BPS = 2_000; // 20%
    uint256 public constant MINIMUM_LIQUIDITY = 1_000;

    IAscendStaking public immutable staking;

    uint256 public feeBps = 30; // 0.30%
    uint256 public protocolShareBps = 1_667; // ~1/6 of the fee
    uint256 public maxOracleDeviationBps = 300; // 3%
    uint256 internal constant DEV_PRECISION = 1e18;

    struct Tier {
        uint256 minStake; // ASC (18 dec) staked & aged
        uint256 discountBps; // discount on the fee, in bps OF THE FEE (e.g. 5000 = half fee)
    }

    Tier[] internal s_tiers;

    struct Pool {
        uint128 reserve0;
        uint128 reserve1;
        uint256 totalShares;
    }

    mapping(bytes32 => Pool) public pools;
    mapping(bytes32 => mapping(address => uint256)) public sharesOf;
    mapping(address => uint256) public protocolFees; // token => accrued, outside reserves
    mapping(address => IPriceOracle) public priceFeeds; // token => USD feed (optional)

    event PoolCreated(bytes32 indexed poolId, address indexed token0, address indexed token1);
    event LiquidityAdded(
        bytes32 indexed poolId, address indexed provider, address to, uint256 amountA, uint256 amountB, uint256 shares
    );
    event LiquidityRemoved(
        bytes32 indexed poolId, address indexed provider, address to, uint256 amountA, uint256 amountB, uint256 shares
    );
    event Swap(
        bytes32 indexed poolId,
        address indexed trader,
        address tokenIn,
        uint256 amountIn,
        uint256 amountOut,
        uint256 feeBpsApplied,
        address to
    );
    event FeesDistributed(address indexed token, uint256 amount);
    event FeeParamsSet(uint256 feeBps, uint256 protocolShareBps);
    event TiersSet(uint256 count);
    event PriceFeedSet(address indexed token, address feed);
    event OracleDeviationSet(uint256 bps);

    error Expired();
    error IdenticalTokens();
    error ZeroAddress();
    error PoolMissing();
    error InsufficientAmount();
    error InsufficientLiquidity();
    error Slippage();
    error OracleDeviation(uint256 executionPrice, uint256 oraclePrice);
    error InvalidOraclePrice();
    error UnsupportedToken(); // fee-on-transfer / rebasing
    error ParamOutOfBounds();

    constructor(IAscendStaking staking_, address owner_) Ownable(owner_) {
        staking = staking_;
    }

    modifier ensure(uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        _;
    }

    // ================================================================== views

    function sortTokens(address a, address b) public pure returns (address t0, address t1) {
        if (a == b) revert IdenticalTokens();
        (t0, t1) = a < b ? (a, b) : (b, a);
        if (t0 == address(0)) revert ZeroAddress();
    }

    function poolId(address a, address b) public pure returns (bytes32) {
        (address t0, address t1) = sortTokens(a, b);
        return keccak256(abi.encodePacked(t0, t1));
    }

    function getReserves(address tokenA, address tokenB) public view returns (uint256 rA, uint256 rB) {
        (address t0,) = sortTokens(tokenA, tokenB);
        Pool storage p = pools[poolId(tokenA, tokenB)];
        (rA, rB) = tokenA == t0 ? (p.reserve0, p.reserve1) : (p.reserve1, p.reserve0);
    }

    function tiers() external view returns (Tier[] memory) {
        return s_tiers;
    }

    /// @notice Effective fee for `trader` after ASC staking discount.
    function feeFor(address trader) public view returns (uint256) {
        uint256 discount = 0;
        if (address(staking) != address(0) && s_tiers.length > 0) {
            uint256 staked = staking.discountBalanceOf(trader);
            for (uint256 i = s_tiers.length; i > 0; --i) {
                if (staked >= s_tiers[i - 1].minStake) {
                    discount = s_tiers[i - 1].discountBps;
                    break;
                }
            }
        }
        return feeBps - (feeBps * discount) / BPS;
    }

    function getAmountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut, uint256 fee)
        public
        pure
        returns (uint256)
    {
        if (amountIn == 0) revert InsufficientAmount();
        if (reserveIn == 0 || reserveOut == 0) revert InsufficientLiquidity();
        uint256 inWithFee = amountIn * (BPS - fee);
        return (inWithFee * reserveOut) / (reserveIn * BPS + inWithFee);
    }

    function quote(address tokenIn, address tokenOut, uint256 amountIn, address trader)
        external
        view
        returns (uint256 amountOut, uint256 fee)
    {
        fee = feeFor(trader);
        (uint256 rIn, uint256 rOut) = getReserves(tokenIn, tokenOut);
        amountOut = getAmountOut(amountIn, rIn, rOut, fee);
    }

    // ================================================================== pools & liquidity

    function addLiquidity(
        address tokenA,
        address tokenB,
        uint256 amountADesired,
        uint256 amountBDesired,
        uint256 amountAMin,
        uint256 amountBMin,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 amountA, uint256 amountB, uint256 shares) {
        if (to == address(0)) revert ZeroAddress();
        (amountA, amountB) = _optimalAmounts(tokenA, tokenB, amountADesired, amountBDesired, amountAMin, amountBMin);
        _pullExact(tokenA, amountA);
        _pullExact(tokenB, amountB);
        shares = _mintShares(tokenA, tokenB, amountA, amountB, to);
    }

    function _optimalAmounts(
        address tokenA,
        address tokenB,
        uint256 aDesired,
        uint256 bDesired,
        uint256 aMin,
        uint256 bMin
    ) internal view returns (uint256 amountA, uint256 amountB) {
        (uint256 rA, uint256 rB) = getReserves(tokenA, tokenB);
        if (pools[poolId(tokenA, tokenB)].totalShares == 0) {
            (amountA, amountB) = (aDesired, bDesired);
        } else {
            uint256 bOptimal = (aDesired * rB) / rA;
            if (bOptimal <= bDesired) {
                (amountA, amountB) = (aDesired, bOptimal);
            } else {
                (amountA, amountB) = ((bDesired * rA) / rB, bDesired);
            }
        }
        if (amountA < aMin || amountB < bMin) revert Slippage();
        if (amountA == 0 || amountB == 0) revert InsufficientAmount();
    }

    function _mintShares(address tokenA, address tokenB, uint256 amountA, uint256 amountB, address to)
        internal
        returns (uint256 shares)
    {
        bytes32 id = poolId(tokenA, tokenB);
        Pool storage p = pools[id];
        (uint256 rA, uint256 rB) = getReserves(tokenA, tokenB);
        if (p.totalShares == 0) {
            (address t0, address t1) = sortTokens(tokenA, tokenB);
            emit PoolCreated(id, t0, t1);
            shares = Math.sqrt(amountA * amountB);
            if (shares <= MINIMUM_LIQUIDITY) revert InsufficientLiquidity();
            shares -= MINIMUM_LIQUIDITY;
            p.totalShares = MINIMUM_LIQUIDITY; // permanently locked, mitigates share-inflation
        } else {
            shares = Math.min((amountA * p.totalShares) / rA, (amountB * p.totalShares) / rB);
        }
        if (shares == 0) revert InsufficientLiquidity();
        p.totalShares += shares;
        sharesOf[id][to] += shares;
        _setReserves(tokenA, tokenB, rA + amountA, rB + amountB);
        emit LiquidityAdded(id, msg.sender, to, amountA, amountB, shares);
    }

    /// @notice Always available to LPs. No oracle, staking, or owner dependency.
    function removeLiquidity(
        address tokenA,
        address tokenB,
        uint256 shares,
        uint256 amountAMin,
        uint256 amountBMin,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 amountA, uint256 amountB) {
        if (to == address(0)) revert ZeroAddress();
        (amountA, amountB) = _burnShares(tokenA, tokenB, shares);
        if (amountA < amountAMin || amountB < amountBMin) revert Slippage();
        IERC20(tokenA).safeTransfer(to, amountA);
        IERC20(tokenB).safeTransfer(to, amountB);
        emit LiquidityRemoved(poolId(tokenA, tokenB), msg.sender, to, amountA, amountB, shares);
    }

    function _burnShares(address tokenA, address tokenB, uint256 shares)
        internal
        returns (uint256 amountA, uint256 amountB)
    {
        bytes32 id = poolId(tokenA, tokenB);
        Pool storage p = pools[id];
        if (p.totalShares == 0) revert PoolMissing();
        if (shares == 0 || sharesOf[id][msg.sender] < shares) revert InsufficientLiquidity();
        (uint256 rA, uint256 rB) = getReserves(tokenA, tokenB);
        amountA = (shares * rA) / p.totalShares;
        amountB = (shares * rB) / p.totalShares;
        sharesOf[id][msg.sender] -= shares;
        p.totalShares -= shares;
        _setReserves(tokenA, tokenB, rA - amountA, rB - amountB);
    }

    // ================================================================== swap

    function swapExactIn(
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        address to,
        uint256 deadline
    ) external nonReentrant ensure(deadline) returns (uint256 amountOut) {
        if (to == address(0)) revert ZeroAddress();
        bytes32 id = poolId(tokenIn, tokenOut);
        if (pools[id].totalShares == 0) revert PoolMissing();
        uint256 fee = feeFor(msg.sender);
        amountOut = _executeSwap(tokenIn, tokenOut, amountIn, fee);
        if (amountOut < minAmountOut) revert Slippage();
        IERC20(tokenOut).safeTransfer(to, amountOut);
        emit Swap(id, msg.sender, tokenIn, amountIn, amountOut, fee, to);
    }

    function _executeSwap(address tokenIn, address tokenOut, uint256 amountIn, uint256 fee)
        internal
        returns (uint256 amountOut)
    {
        (uint256 rIn, uint256 rOut) = getReserves(tokenIn, tokenOut);
        amountOut = getAmountOut(amountIn, rIn, rOut, fee);
        if (amountOut >= rOut) revert InsufficientLiquidity();
        uint256 protocolCut = (amountIn * fee * protocolShareBps) / (BPS * BPS);
        _checkOracle(tokenIn, tokenOut, rIn, rOut, rIn + amountIn - protocolCut, rOut - amountOut);
        _pullExact(tokenIn, amountIn);
        protocolFees[tokenIn] += protocolCut;
        _setReserves(tokenIn, tokenOut, rIn + amountIn - protocolCut, rOut - amountOut);
    }

    // ================================================================== protocol fees

    /// @notice Permissionless: stream accrued protocol fees of `token` to ASC stakers.
    ///         Reverts (fees stay accrued) if `token` is not a registered staking reward token.
    function distributeFees(address token) external nonReentrant {
        uint256 amt = protocolFees[token];
        if (amt == 0) revert InsufficientAmount();
        if (address(staking) == address(0)) revert ZeroAddress(); // no staking wired: keep fees accrued
        protocolFees[token] = 0;
        IERC20(token).forceApprove(address(staking), amt);
        staking.notifyRewardAmount(token, amt);
        emit FeesDistributed(token, amt);
    }

    // ================================================================== bounded admin

    function setFeeParams(uint256 feeBps_, uint256 protocolShareBps_) external onlyOwner {
        if (feeBps_ > MAX_FEE_BPS || protocolShareBps_ > MAX_PROTOCOL_SHARE_BPS) revert ParamOutOfBounds();
        feeBps = feeBps_;
        protocolShareBps = protocolShareBps_;
        emit FeeParamsSet(feeBps_, protocolShareBps_);
    }

    /// @param newTiers ascending by minStake; discountBps <= BPS (100% of fee).
    function setTiers(Tier[] calldata newTiers) external onlyOwner {
        if (newTiers.length > MAX_TIERS) revert ParamOutOfBounds();
        delete s_tiers;
        for (uint256 i; i < newTiers.length; ++i) {
            if (newTiers[i].discountBps > BPS) revert ParamOutOfBounds();
            if (i > 0 && newTiers[i].minStake <= newTiers[i - 1].minStake) revert ParamOutOfBounds();
            s_tiers.push(newTiers[i]);
        }
        emit TiersSet(newTiers.length);
    }

    function setPriceFeed(address token, IPriceOracle feed) external onlyOwner {
        priceFeeds[token] = feed;
        emit PriceFeedSet(token, address(feed));
    }

    function setMaxOracleDeviation(uint256 bps) external onlyOwner {
        if (bps < MIN_ORACLE_DEVIATION_BPS || bps > MAX_ORACLE_DEVIATION_BPS) revert ParamOutOfBounds();
        maxOracleDeviationBps = bps;
        emit OracleDeviationSet(bps);
    }

    // ================================================================== internals

    /// @dev Oracle guard on the pool's SPOT price (tokenOut per tokenIn, 1e18, decimals-normalised).
    ///      A swap reverts only if, after the swap, the spot price is further than
    ///      `maxOracleDeviationBps` from the Chainlink-implied price AND the swap moved the price
    ///      away from the oracle. Swaps that move a drifted pool back toward the oracle (arbitrage)
    ///      are always allowed, so the guard can't freeze a pool. Price impact against the user is
    ///      handled by `minAmountOut`, not here.
    function _checkOracle(address tokenIn, address tokenOut, uint256 rIn0, uint256 rOut0, uint256 rIn1, uint256 rOut1)
        internal
        view
    {
        IPriceOracle fIn = priceFeeds[tokenIn];
        IPriceOracle fOut = priceFeeds[tokenOut];
        if (address(fIn) == address(0) || address(fOut) == address(0)) return;
        (uint256 pIn,) = fIn.getPrice(); // USD per whole tokenIn, 1e18
        (uint256 pOut,) = fOut.getPrice();
        uint256 oraclePrice = (pIn * 1e18) / pOut;
        if (oraclePrice == 0) revert InvalidOraclePrice(); // derived cross-rate underflowed: fail closed
        uint256 scaleIn = 10 ** (18 - IERC20Metadata(tokenIn).decimals());
        uint256 scaleOut = 10 ** (18 - IERC20Metadata(tokenOut).decimals());
        // Compare at 1e18 precision (not whole bps) so dust swaps can't creep the price away
        // from the oracle in sub-bps steps once the pool is already outside the band.
        uint256 before_ = _dev((rOut0 * scaleOut * 1e18) / (rIn0 * scaleIn), oraclePrice);
        uint256 after_ = _dev((rOut1 * scaleOut * 1e18) / (rIn1 * scaleIn), oraclePrice);
        if (after_ > maxOracleDeviationBps * DEV_PRECISION / BPS && after_ > before_) {
            revert OracleDeviation((rOut1 * scaleOut * 1e18) / (rIn1 * scaleIn), oraclePrice);
        }
    }

    /// @dev |a - b| / b, scaled by DEV_PRECISION (1e18 = 100%)
    function _dev(uint256 a, uint256 b) internal pure returns (uint256) {
        return Math.mulDiv(a > b ? a - b : b - a, DEV_PRECISION, b);
    }

    function _pullExact(address token, uint256 amount) internal {
        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        if (IERC20(token).balanceOf(address(this)) - before != amount) revert UnsupportedToken();
    }

    function _setReserves(address tokenA, address tokenB, uint256 rA, uint256 rB) internal {
        Pool storage p = pools[poolId(tokenA, tokenB)];
        (uint256 r0, uint256 r1) = tokenA < tokenB ? (rA, rB) : (rB, rA);
        p.reserve0 = SafeCast.toUint128(r0);
        p.reserve1 = SafeCast.toUint128(r1);
    }
}
