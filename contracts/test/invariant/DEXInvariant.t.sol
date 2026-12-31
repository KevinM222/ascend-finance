// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockV3Aggregator} from "@chainlink/local/src/data-feeds/MockV3Aggregator.sol";
import {AscendDEX, IAscendStaking} from "../../src/dex/AscendDEX.sol";
import {AscendStaking} from "../../src/staking/AscendStaking.sol";
import {AscendToken} from "../../src/token/AscendToken.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {PriceFeedConsumer} from "../../src/oracle/PriceFeedConsumer.sol";
import {MockERC20} from "../mocks/MockERC20.sol";

contract DEXHandler is Test {
    AscendDEX public dex;
    MockERC20 public weth;
    MockERC20 public usdc;
    MockV3Aggregator public ethFeed;
    address public gov;
    address public trader = makeAddr("trader");
    address public lp = makeAddr("lp2");
    uint256 public ghostKDecreasedOnSwap;
    uint256 public ghostGuardViolation;
    uint256 public ghostOutOfBoundsParamAccepted;

    constructor(AscendDEX d, MockERC20 w, MockERC20 u, MockV3Aggregator f, address g) {
        dex = d;
        weth = w;
        usdc = u;
        ethFeed = f;
        gov = g;
        w.mint(trader, 1e30);
        u.mint(trader, 1e30);
        w.mint(lp, 1e30);
        u.mint(lp, 1e30);
        vm.startPrank(trader);
        w.approve(address(d), type(uint256).max);
        u.approve(address(d), type(uint256).max);
        vm.stopPrank();
        vm.startPrank(lp);
        w.approve(address(d), type(uint256).max);
        u.approve(address(d), type(uint256).max);
        vm.stopPrank();
    }

    function _k() internal view returns (uint256 rw, uint256 ru, uint256 k) {
        (rw, ru) = dex.getReserves(address(weth), address(usdc));
        k = rw * ru;
    }

    /// @dev Independent re-implementation of the guard metric, in the swap's direction
    ///      (tokenOut per tokenIn, as the DEX quotes it), 1e18 = 100%. USDC is pegged at $1.
    function _dev(bool wethIn, uint256 rw, uint256 ru) internal view returns (uint256) {
        (, int256 ans,,,) = ethFeed.latestRoundData();
        uint256 ethUsd = uint256(ans) * 1e10; // 1e18
        uint256 oracle = wethIn ? ethUsd : (1e36 / ethUsd); // USDC/WETH or WETH/USDC
        uint256 spot = wethIn ? (ru * 1e12 * 1e18) / rw : (rw * 1e18) / (ru * 1e12);
        return Math.mulDiv(spot > oracle ? spot - oracle : oracle - spot, 1e18, oracle);
    }

    function swap(bool wethIn, uint256 amt) external {
        (uint256 rw0, uint256 ru0, uint256 k0) = _k();
        uint256 d0 = _dev(wethIn, rw0, ru0);
        amt = wethIn ? bound(amt, 1e12, 200e18) : bound(amt, 1e3, 400_000e6);
        (address tin, address tout) = wethIn ? (address(weth), address(usdc)) : (address(usdc), address(weth));
        vm.prank(trader);
        try dex.swapExactIn(tin, tout, amt, 0, trader, block.timestamp) {
            (uint256 rw1, uint256 ru1, uint256 k1) = _k();
            if (k1 < k0) ghostKDecreasedOnSwap++;
            uint256 d1 = _dev(wethIn, rw1, ru1);
            // 1e-12 slack absorbs the independent rounding of the two implementations
            if (d1 > dex.maxOracleDeviationBps() * 1e14 + 1e6 && d1 > d0 + 1e6) ghostGuardViolation++;
        } catch {}
    }

    function addLiquidity(uint256 w) external {
        w = bound(w, 1e15, 100e18);
        (uint256 rw, uint256 ru,) = _k();
        uint256 u = (w * ru) / rw + 1;
        vm.prank(lp);
        try dex.addLiquidity(address(weth), address(usdc), w, u, 0, 0, lp, block.timestamp) {} catch {}
    }

    function removeLiquidity(uint256 pct) external {
        bytes32 id = dex.poolId(address(weth), address(usdc));
        uint256 s = dex.sharesOf(id, lp);
        if (s == 0) return;
        s = (s * bound(pct, 1, 100)) / 100;
        vm.prank(lp);
        try dex.removeLiquidity(address(weth), address(usdc), s, 0, 0, lp, block.timestamp) {} catch {}
    }

    function moveOracle(uint256 price) external {
        ethFeed.updateAnswer(int256(bound(price, 1500e8, 2500e8)));
    }

    function setFees(uint256 fee, uint256 share) external {
        fee = bound(fee, 0, 30_000);
        share = bound(share, 0, 9_000);
        vm.prank(gov);
        try dex.setFeeParams(fee, share) {
            if (fee > dex.MAX_FEE_PIPS() || share > dex.MAX_PROTOCOL_SHARE_BPS()) ghostOutOfBoundsParamAccepted++;
        } catch {}
    }

    function distribute() external {
        try dex.distributeFees(address(weth)) {} catch {}
        try dex.distributeFees(address(usdc)) {} catch {}
    }
}

contract DEXInvariantTest is Test {
    AscendDEX dex;
    MockERC20 weth;
    MockERC20 usdc;
    AscendStaking staking;
    AscendToken asc;
    MockV3Aggregator ethFeed;
    DEXHandler h;
    address gov = makeAddr("gov");

    function setUp() public {
        vm.warp(1_700_000_000);
        asc = new AscendToken(gov, address(this), 1_000_000e18);
        weth = new MockERC20("Wrapped Ether", "WETH", 18);
        usdc = new MockERC20("USD Coin", "USDC", 6);
        staking = new AscendStaking(asc, gov);
        dex = new AscendDEX(IAscendStaking(address(staking)), gov, gov);
        ethFeed = new MockV3Aggregator(8, 2000e8);
        MockV3Aggregator usdcFeed = new MockV3Aggregator(8, 1e8);
        vm.startPrank(gov);
        dex.setPriceFeed(address(weth), new PriceFeedConsumer(address(ethFeed), 365 days, address(0), 0));
        dex.setPriceFeed(address(usdc), new PriceFeedConsumer(address(usdcFeed), 365 days, address(0), 0));
        staking.addRewardToken(address(weth));
        staking.addRewardToken(address(usdc));
        vm.stopPrank();
        asc.approve(address(staking), 1_000e18);
        staking.stake(1_000e18);
        weth.mint(address(this), 1_000e18);
        usdc.mint(address(this), 2_000_000e6);
        weth.approve(address(dex), type(uint256).max);
        usdc.approve(address(dex), type(uint256).max);
        dex.addLiquidity(address(weth), address(usdc), 1_000e18, 2_000_000e6, 0, 0, address(this), block.timestamp);
        h = new DEXHandler(dex, weth, usdc, ethFeed, gov);
        targetContract(address(h));
    }

    function invariant_KNeverDecreasesOnSwap() public view {
        assertEq(h.ghostKDecreasedOnSwap(), 0);
    }

    function invariant_OracleGuardHolds() public view {
        assertEq(h.ghostGuardViolation(), 0);
    }

    function invariant_FeeParamsWithinBounds() public view {
        assertLe(dex.defaultFeePips(), dex.MAX_FEE_PIPS());
        assertLe(dex.protocolShareBps(), dex.MAX_PROTOCOL_SHARE_BPS());
        assertLe(dex.feeFor(h.trader()), dex.defaultFeePips());
        assertEq(h.ghostOutOfBoundsParamAccepted(), 0);
    }

    function invariant_ReservesAndFeesBacked() public view {
        (uint256 rw, uint256 ru) = dex.getReserves(address(weth), address(usdc));
        assertGe(weth.balanceOf(address(dex)), rw + dex.protocolFees(address(weth)));
        assertGe(usdc.balanceOf(address(dex)), ru + dex.protocolFees(address(usdc)));
    }
}
