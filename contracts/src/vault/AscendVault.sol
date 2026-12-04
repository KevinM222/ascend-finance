// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPriceOracle} from "../oracle/IPriceOracle.sol";
import {IAaveV3Pool} from "../interfaces/IAaveV3Pool.sol";

/// @title AscendVault
/// @notice Non-custodial ERC-4626 vault that (optionally) supplies its asset (USDC) to an Aave v3
///         market. Depositors get vault shares; the vault holds Aave aTokens. Any interest is
///         whatever the underlying market happens to pay — variable, possibly zero, never promised.
///
/// Non-custodial guarantees (enforced by the absence of code paths):
///  - No owner / admin / roles / upgrade / pause / sweep. Market addresses are immutable.
///  - Assets leave only via `withdraw` / `redeem` / `redeemInKind`, to the share owner or an
///    address they approved (standard ERC-4626 allowance semantics).
///  - Withdrawals never depend on the oracle, CCIP, or any Ascend contract.
///  - If the lending market lacks liquidity (funds borrowed out), `redeemInKind` still lets you
///    exit immediately by taking your pro-rata share of the vault's aTokens + idle balance.
///  - The deposit cap is immutable and only limits deposits.
/// @dev `aavePool == address(0)` → idle mode (assets held in the vault).
contract AscendVault is ERC4626, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IPriceOracle public immutable priceOracle; // informational USD views only
    uint256 public immutable depositCap; // 0 = unlimited
    IAaveV3Pool public immutable aavePool;
    IERC20 public immutable aToken;

    uint8 private constant DECIMALS_OFFSET = 6; // inflation/donation-attack mitigation

    event RedeemedInKind(
        address indexed caller,
        address indexed receiver,
        address indexed owner,
        uint256 shares,
        uint256 aTokens,
        uint256 idleAssets
    );

    error InvalidMarket();
    error ZeroShares();
    error MarketShortfall(uint256 requested, uint256 received);

    constructor(
        IERC20 asset_,
        string memory name_,
        string memory symbol_,
        IPriceOracle oracle_,
        uint256 cap_,
        IAaveV3Pool aavePool_,
        IERC20 aToken_
    ) ERC20(name_, symbol_) ERC4626(asset_) {
        if ((address(aavePool_) == address(0)) != (address(aToken_) == address(0))) {
            revert InvalidMarket();
        }
        priceOracle = oracle_;
        depositCap = cap_;
        aavePool = aavePool_;
        aToken = aToken_;
    }

    // ------------------------------------------------------------------ accounting

    function isLendingEnabled() public view returns (bool) {
        return address(aavePool) != address(0);
    }

    function idleAssets() public view returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
    }

    function suppliedAssets() public view returns (uint256) {
        return isLendingEnabled() ? aToken.balanceOf(address(this)) : 0;
    }

    function totalAssets() public view override returns (uint256) {
        return idleAssets() + suppliedAssets();
    }

    /// @notice Underlying the vault can pull out of the market right now.
    function availableLiquidity() public view returns (uint256) {
        if (!isLendingEnabled()) return idleAssets();
        uint256 marketCash = IERC20(asset()).balanceOf(address(aToken));
        return idleAssets() + Math.min(suppliedAssets(), marketCash);
    }

    // ------------------------------------------------------------------ limits

    function maxDeposit(address) public view override returns (uint256) {
        if (depositCap == 0) return type(uint256).max;
        uint256 total = totalAssets();
        return total >= depositCap ? 0 : depositCap - total;
    }

    function maxMint(address receiver) public view override returns (uint256) {
        uint256 maxAssets = maxDeposit(receiver);
        if (maxAssets == type(uint256).max) return type(uint256).max;
        return _convertToShares(maxAssets, Math.Rounding.Floor);
    }

    function maxWithdraw(address owner_) public view override returns (uint256) {
        return Math.min(super.maxWithdraw(owner_), availableLiquidity());
    }

    function maxRedeem(address owner_) public view override returns (uint256) {
        return Math.min(super.maxRedeem(owner_), _convertToShares(availableLiquidity(), Math.Rounding.Floor));
    }

    // ------------------------------------------------------------------ state-changing

    function deposit(uint256 assets, address receiver) public override nonReentrant returns (uint256) {
        return super.deposit(assets, receiver);
    }

    function mint(uint256 shares, address receiver) public override nonReentrant returns (uint256) {
        return super.mint(shares, receiver);
    }

    function withdraw(uint256 assets, address receiver, address owner_) public override nonReentrant returns (uint256) {
        return super.withdraw(assets, receiver, owner_);
    }

    function redeem(uint256 shares, address receiver, address owner_) public override nonReentrant returns (uint256) {
        return super.redeem(shares, receiver, owner_);
    }

    /// @notice Exit hatch that never depends on market liquidity: burns `shares` and sends the
    ///         caller's pro-rata slice of aTokens and idle underlying.
    function redeemInKind(uint256 shares, address receiver, address owner_)
        external
        nonReentrant
        returns (uint256 aTokens, uint256 idle)
    {
        if (shares == 0) revert ZeroShares();
        if (msg.sender != owner_) _spendAllowance(owner_, msg.sender, shares);
        uint256 supplyWithVirtual = totalSupply() + 10 ** DECIMALS_OFFSET;
        aTokens = isLendingEnabled() ? Math.mulDiv(suppliedAssets(), shares, supplyWithVirtual) : 0;
        idle = Math.mulDiv(idleAssets(), shares, supplyWithVirtual);
        _burn(owner_, shares);
        if (aTokens > 0) aToken.safeTransfer(receiver, aTokens);
        if (idle > 0) IERC20(asset()).safeTransfer(receiver, idle);
        emit RedeemedInKind(msg.sender, receiver, owner_, shares, aTokens, idle);
    }

    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        super._deposit(caller, receiver, assets, shares);
        if (isLendingEnabled()) {
            IERC20(asset()).forceApprove(address(aavePool), assets);
            aavePool.supply(asset(), assets, address(this), 0);
        }
    }

    function _withdraw(address caller, address receiver, address owner_, uint256 assets, uint256 shares)
        internal
        override
    {
        uint256 idle = idleAssets();
        if (isLendingEnabled() && idle < assets) {
            uint256 need = assets - idle;
            uint256 got = aavePool.withdraw(asset(), need, address(this));
            // Check both the market's return value and the vault's real balance afterwards, so a
            // misreporting market can't make the vault pay out assets it doesn't hold.
            if (got < need || idleAssets() < assets) revert MarketShortfall(need, got);
        }
        super._withdraw(caller, receiver, owner_, assets, shares);
    }

    // ------------------------------------------------------------------ views

    function positionUsd(address account) external view returns (uint256) {
        return _usd(convertToAssets(balanceOf(account)));
    }

    function totalAssetsUsd() external view returns (uint256) {
        return _usd(totalAssets());
    }

    function _usd(uint256 assets) internal view returns (uint256) {
        if (address(priceOracle) == address(0)) return 0;
        return priceOracle.toUsd(assets, IERC20Metadata(asset()).decimals());
    }

    function _decimalsOffset() internal pure override returns (uint8) {
        return DECIMALS_OFFSET;
    }
}
