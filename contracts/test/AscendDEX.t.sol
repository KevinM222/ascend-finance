// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockV3Aggregator} from "@chainlink/local/src/data-feeds/MockV3Aggregator.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";
import {MockERC20, FeeOnTransferToken} from "./mocks/MockERC20.sol";

contract AscendDEXTest is Test {
    AscendToken asc;
    MockERC20 usdc; // 6 dec
    MockERC20 weth; // 18 dec
    AscendStaking staking;
    AscendDEX dex;
    MockV3Aggregator ethFeed;
    MockV3Aggregator usdcFeed;

    address gov = makeAddr("timelock");
    address lp = makeAddr("lp");
    address trader = makeAddr("trader");
    uint256 deadline;

    function setUp() public {
        vm.warp(1_700_000_000);
        deadline = block.timestamp + 1 hours;
        asc = new AscendToken(gov, address(this), 1_000_000e18);
        usdc = new MockERC20("USD Coin", "USDC", 6);
        weth = new MockERC20("Wrapped Ether", "WETH", 18);
        staking = new AscendStaking(asc, gov);
        dex = new AscendDEX(IAscendStaking(address(staking)), gov);

        ethFeed = new MockV3Aggregator(8, 2000e8);
        usdcFeed = new MockV3Aggregator(8, 1e8);

        usdc.mint(lp, 10_000_000e6);
        weth.mint(lp, 10_000e18);
        usdc.mint(trader, 1_000_000e6);
        weth.mint(trader, 1_000e18);
        vm.startPrank(lp);
        usdc.approve(address(dex), type(uint256).max);
        weth.approve(address(dex), type(uint256).max);
        // 1000 WETH : 2,000,000 USDC  => 2000 USDC / WETH
        dex.addLiquidity(address(weth), address(usdc), 1000e18, 2_000_000e6, 0, 0, lp, deadline);
        vm.stopPrank();
        vm.startPrank(trader);
        usdc.approve(address(dex), type(uint256).max);
        weth.approve(address(dex), type(uint256).max);
        vm.stopPrank();
    }

    function _setFeeds() internal {
        vm.startPrank(gov);
        dex.setPriceFeed(address(weth), new PriceFeedConsumer(address(ethFeed), 1 days, address(0), 0));
        dex.setPriceFeed(address(usdc), new PriceFeedConsumer(address(usdcFeed), 1 days, address(0), 0));
        vm.stopPrank();
    }

    function test_SwapExactIn_ConstantProduct() public {
        (uint256 rIn, uint256 rOut) = dex.getReserves(address(weth), address(usdc));
        uint256 expected = dex.getAmountOut(1e18, rIn, rOut, 30);
        vm.prank(trader);
        uint256 out = dex.swapExactIn(address(weth), address(usdc), 1e18, expected, trader, deadline);
        assertEq(out, expected);
        assertApproxEqRel(out, 1994e6, 0.001e18); // ~2000 minus 0.3% fee and impact
        // protocol cut accrued outside reserves
        assertEq(dex.protocolFees(address(weth)), (1e18 * 30 * 1667) / 1e8);
    }

    function test_RevertWhen_SlippageOrDeadline() public {
        vm.startPrank(trader);
        vm.expectRevert(AscendDEX.Slippage.selector);
        dex.swapExactIn(address(weth), address(usdc), 1e18, 2000e6, trader, deadline);
        vm.expectRevert(AscendDEX.Expired.selector);
        dex.swapExactIn(address(weth), address(usdc), 1e18, 0, trader, block.timestamp - 1);
        vm.stopPrank();
    }

    function test_AddRemoveLiquidity_ProRata() public {
        address lp2 = makeAddr("lp2");
        usdc.mint(lp2, 20_000e6);
        weth.mint(lp2, 10e18);
        vm.startPrank(lp2);
        usdc.approve(address(dex), type(uint256).max);
        weth.approve(address(dex), type(uint256).max);
        (uint256 a, uint256 b, uint256 shares) =
            dex.addLiquidity(address(weth), address(usdc), 10e18, 30_000e6, 10e18, 19_999e6, lp2, deadline);
        assertEq(a, 10e18);
        assertEq(b, 20_000e6);
        (uint256 outA, uint256 outB) = dex.removeLiquidity(address(weth), address(usdc), shares, 0, 0, lp2, deadline);
        vm.stopPrank();
        assertApproxEqAbs(outA, 10e18, 1e6);
        assertApproxEqAbs(outB, 20_000e6, 1);
    }

    function test_RemoveLiquidityWorksWhenOracleBroken() public {
        _setFeeds();
        vm.warp(block.timestamp + 30 days); // feeds stale -> swaps revert
        vm.prank(trader);
        vm.expectRevert();
        dex.swapExactIn(address(weth), address(usdc), 1e18, 0, trader, block.timestamp + 1);
        bytes32 id = dex.poolId(address(weth), address(usdc));
        uint256 shares = dex.sharesOf(id, lp);
        vm.prank(lp);
        dex.removeLiquidity(address(weth), address(usdc), shares, 0, 0, lp, block.timestamp + 1);
        assertGt(weth.balanceOf(lp), 9_999e18);
    }

    function test_OracleGuard_BlocksSwapsAwayFromOracle_AllowsArbitrageBack() public {
        _setFeeds();
        // small swap in line with oracle is fine
        vm.prank(trader);
        dex.swapExactIn(address(weth), address(usdc), 1e18, 0, trader, deadline);
        // huge swap that pushes pool spot > 3% away from oracle reverts
        vm.prank(trader);
        vm.expectRevert();
        dex.swapExactIn(address(weth), address(usdc), 100e18, 0, trader, deadline);

        // oracle moves +10% -> pool is now 'cheap' vs oracle; buying WETH (moving toward oracle) is allowed
        ethFeed.updateAnswer(2200e8);
        vm.prank(trader);
        dex.swapExactIn(address(usdc), address(weth), 40_000e6, 0, trader, deadline);
        // but selling WETH (moving further away) is blocked
        vm.prank(trader);
        vm.expectRevert();
        dex.swapExactIn(address(weth), address(usdc), 1e18, 0, trader, deadline);
    }

    function test_FeeDiscountForAgedStake() public {
        AscendDEX.Tier[] memory t = new AscendDEX.Tier[](2);
        t[0] = AscendDEX.Tier({minStake: 1_000e18, discountBps: 2_500});
        t[1] = AscendDEX.Tier({minStake: 10_000e18, discountBps: 5_000});
        vm.prank(gov);
        dex.setTiers(t);

        asc.transfer(trader, 10_000e18);
        vm.startPrank(trader);
        asc.approve(address(staking), type(uint256).max);
        staking.stake(10_000e18);
        vm.stopPrank();
        assertEq(dex.feeFor(trader), 30); // not aged yet
        vm.warp(block.timestamp + 1 days);
        assertEq(dex.feeFor(trader), 15);
    }

    function test_ProtocolFeesStreamToStakers() public {
        vm.prank(gov);
        staking.addRewardToken(address(weth));
        address staker = makeAddr("staker");
        asc.transfer(staker, 100e18);
        vm.startPrank(staker);
        asc.approve(address(staking), type(uint256).max);
        staking.stake(100e18);
        vm.stopPrank();

        vm.prank(trader);
        dex.swapExactIn(address(weth), address(usdc), 10e18, 0, trader, deadline);
        uint256 accrued = dex.protocolFees(address(weth));
        assertGt(accrued, 0);
        dex.distributeFees(address(weth)); // permissionless
        assertEq(dex.protocolFees(address(weth)), 0);
        vm.warp(block.timestamp + 7 days);
        assertApproxEqAbs(staking.earned(staker, address(weth)), accrued, 1e6);
    }

    function test_DistributeFeesRevertsForUnregisteredToken_FeesKept() public {
        vm.prank(trader);
        dex.swapExactIn(address(usdc), address(weth), 1000e6, 0, trader, deadline);
        uint256 accrued = dex.protocolFees(address(usdc));
        vm.expectRevert();
        dex.distributeFees(address(usdc));
        assertEq(dex.protocolFees(address(usdc)), accrued);
    }

    function test_AdminBounds() public {
        vm.startPrank(gov);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setFeeParams(101, 0);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setFeeParams(30, 5_001);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setMaxOracleDeviation(10);
        vm.stopPrank();
        vm.prank(trader);
        vm.expectRevert();
        dex.setFeeParams(0, 0);
    }

    function test_RevertWhen_FeeOnTransferToken() public {
        FeeOnTransferToken fot = new FeeOnTransferToken();
        fot.mint(lp, 1000e18);
        vm.startPrank(lp);
        fot.approve(address(dex), type(uint256).max);
        vm.expectRevert(AscendDEX.UnsupportedToken.selector);
        dex.addLiquidity(address(fot), address(usdc), 100e18, 100e6, 0, 0, lp, deadline);
        vm.stopPrank();
    }

    function test_RevertWhen_RemovingOthersLiquidity() public {
        bytes32 id = dex.poolId(address(weth), address(usdc));
        uint256 shares = dex.sharesOf(id, lp);
        vm.prank(trader);
        vm.expectRevert(AscendDEX.InsufficientLiquidity.selector);
        dex.removeLiquidity(address(weth), address(usdc), shares, 0, 0, trader, deadline);
    }

    function testFuzz_SwapPreservesK(uint256 amtIn) public {
        amtIn = bound(amtIn, 1e9, 100e18);
        (uint256 r0, uint256 r1) = dex.getReserves(address(weth), address(usdc));
        vm.prank(trader);
        dex.swapExactIn(address(weth), address(usdc), amtIn, 0, trader, deadline);
        (uint256 n0, uint256 n1) = dex.getReserves(address(weth), address(usdc));
        assertGe(n0 * n1, r0 * r1);
        // DEX token balances always cover reserves + accrued protocol fees
        assertGe(weth.balanceOf(address(dex)), n0 + dex.protocolFees(address(weth)));
        assertGe(usdc.balanceOf(address(dex)), n1 + dex.protocolFees(address(usdc)));
    }

    function test_RevertWhen_OraclePriceIsZero() public {
        _setFeeds();
        // ETH/USD collapses relative to USDC so the derived cross price (pIn * 1e18 / pOut) is 0
        ethFeed.updateAnswer(1); // 1e-8 USD
        usdcFeed.updateAnswer(1e16 * 1e8); // 1e16 USD per USDC -> ratio underflows to 0
        vm.prank(trader);
        vm.expectRevert(AscendDEX.InvalidOraclePrice.selector);
        dex.swapExactIn(address(weth), address(usdc), 1e15, 0, trader, deadline);
    }

    function test_DistributeFeesRevertsWhenNoStaking_FeesKept() public {
        AscendDEX noStaking = new AscendDEX(IAscendStaking(address(0)), gov);
        vm.prank(trader);
        weth.approve(address(noStaking), type(uint256).max);
        vm.startPrank(lp);
        usdc.approve(address(noStaking), type(uint256).max);
        weth.approve(address(noStaking), type(uint256).max);
        noStaking.addLiquidity(address(weth), address(usdc), 1000e18, 2_000_000e6, 0, 0, lp, deadline);
        vm.stopPrank();
        vm.prank(trader);
        noStaking.swapExactIn(address(weth), address(usdc), 10e18, 0, trader, deadline);
        uint256 accrued = noStaking.protocolFees(address(weth));
        assertGt(accrued, 0);
        vm.expectRevert(AscendDEX.ZeroAddress.selector);
        noStaking.distributeFees(address(weth));
        assertEq(noStaking.protocolFees(address(weth)), accrued);
    }
}
