// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {MockV3Aggregator} from "@chainlink/local/src/data-feeds/MockV3Aggregator.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";
import {MockERC20, FeeOnTransferToken} from "./mocks/MockERC20.sol";

contract AscendDEXTest is Test {
    AscendToken asc;
    MockERC20 usdc; // 6 dec
    MockERC20 usdt; // 6 dec (stable pair testing)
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
        usdt = new MockERC20("Tether USD", "USDT", 6);
        weth = new MockERC20("Wrapped Ether", "WETH", 18);
        staking = new AscendStaking(asc, gov);
        dex = new AscendDEX(IAscendStaking(address(staking)), gov, gov);

        ethFeed = new MockV3Aggregator(8, 2000e8);
        usdcFeed = new MockV3Aggregator(8, 1e8);

        usdc.mint(lp, 10_000_000e6);
        usdt.mint(lp, 10_000_000e6);
        weth.mint(lp, 10_000e18);
        usdc.mint(trader, 1_000_000e6);
        usdt.mint(trader, 1_000_000e6);
        weth.mint(trader, 1_000e18);
        vm.startPrank(lp);
        usdc.approve(address(dex), type(uint256).max);
        usdt.approve(address(dex), type(uint256).max);
        weth.approve(address(dex), type(uint256).max);
        // 1000 WETH : 2,000,000 USDC => 2000 USDC / WETH
        dex.addLiquidity(address(weth), address(usdc), 1000e18, 2_000_000e6, 0, 0, lp, deadline);
        // 1,000,000 USDC : 1,000,000 USDT => 1:1 stable pool
        dex.addLiquidity(address(usdc), address(usdt), 1_000_000e6, 1_000_000e6, 0, 0, lp, deadline);
        vm.stopPrank();
        vm.startPrank(trader);
        usdc.approve(address(dex), type(uint256).max);
        usdt.approve(address(dex), type(uint256).max);
        weth.approve(address(dex), type(uint256).max);
        vm.stopPrank();
    }

    function _setFeeds() internal {
        vm.startPrank(gov);
        dex.setPriceFeed(address(weth), new PriceFeedConsumer(address(ethFeed), 1 days, address(0), 0));
        dex.setPriceFeed(address(usdc), new PriceFeedConsumer(address(usdcFeed), 1 days, address(0), 0));
        vm.stopPrank();
    }

    function _setStandardTiers() internal {
        AscendDEX.Tier[] memory t = new AscendDEX.Tier[](3);
        t[0] = AscendDEX.Tier({minStake: 1_000e18, discountBps: 1_000});
        t[1] = AscendDEX.Tier({minStake: 10_000e18, discountBps: 2_500});
        t[2] = AscendDEX.Tier({minStake: 100_000e18, discountBps: 5_000});
        vm.prank(gov);
        dex.setTiers(t);
    }

    function test_SwapExactIn_ConstantProduct() public {
        (uint256 rIn, uint256 rOut) = dex.getReserves(address(weth), address(usdc));
        uint256 expected = dex.getAmountOut(1e18, rIn, rOut, 3_000);
        vm.prank(trader);
        uint256 out = dex.swapExactIn(address(weth), address(usdc), 1e18, expected, trader, deadline);
        assertEq(out, expected);
        assertApproxEqRel(out, 1994e6, 0.001e18); // ~2000 minus 0.30% fee and impact
        // protocol cut accrued outside reserves: 1e18 * 3000 * 1667 / (1e6 * 1e4)
        assertEq(dex.protocolFees(address(weth)), (1e18 * 3_000 * 1_667) / 1e10);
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
        _setStandardTiers();

        asc.transfer(trader, 100_000e18);
        vm.startPrank(trader);
        asc.approve(address(staking), type(uint256).max);
        staking.stake(100_000e18);
        vm.stopPrank();
        assertEq(dex.feeFor(trader), 3_000); // not aged yet
        assertEq(dex.feeForPool(address(weth), address(usdc), trader), 3_000);
        vm.warp(block.timestamp + 1 days);
        assertEq(dex.feeFor(trader), 1_500); // 50% off 0.30% = 0.15%
        assertEq(dex.feeForPool(address(weth), address(usdc), trader), 1_500);
    }

    function test_PerPoolCustomFee_VolatileAndClear() public {
        _setStandardTiers();
        // Set WETH/USDC custom volatile fee = 2,000 pips (0.20%)
        vm.prank(gov);
        dex.setPoolConfig(address(weth), address(usdc), 2_000, false);

        (uint24 feePips, bool customSet, bool isStable) = dex.poolConfig(address(weth), address(usdc));
        assertEq(feePips, 2_000);
        assertTrue(customSet);
        assertFalse(isStable);
        assertEq(dex.poolFeePips(address(weth), address(usdc)), 2_000);
        // Other pool untouched: still default 3,000
        assertEq(dex.poolFeePips(address(usdc), address(usdt)), 3_000);

        // Staker with 100k aged ASC gets 50% off the custom volatile fee (1,000 pips = 0.10%)
        asc.transfer(trader, 100_000e18);
        vm.startPrank(trader);
        asc.approve(address(staking), type(uint256).max);
        staking.stake(100_000e18);
        vm.stopPrank();
        vm.warp(block.timestamp + 1 days);
        assertEq(dex.feeForPool(address(weth), address(usdc), trader), 1_000);

        // Clear config -> back to defaultFeePips (3,000 -> 1,500 after 50% discount)
        vm.prank(gov);
        dex.clearPoolConfig(address(weth), address(usdc));
        (feePips, customSet, isStable) = dex.poolConfig(address(weth), address(usdc));
        assertEq(feePips, 3_000);
        assertFalse(customSet);
        assertFalse(isStable);
        assertEq(dex.feeForPool(address(weth), address(usdc), trader), 1_500);
    }

    function test_StablePool_0008Percent_NoDiscount_NoProtocolCut() public {
        _setStandardTiers();
        // Configure USDC/USDT as stable pool at 80 pips (0.008%)
        uint24 stableFee = uint24(dex.DEFAULT_STABLE_FEE_PIPS());
        vm.prank(gov);
        dex.setPoolConfig(address(usdc), address(usdt), stableFee, true);

        // Give trader max aged stake (50% discount on volatile pools)
        asc.transfer(trader, 100_000e18);
        vm.startPrank(trader);
        asc.approve(address(staking), type(uint256).max);
        staking.stake(100_000e18);
        vm.stopPrank();
        vm.warp(block.timestamp + 1 days);

        // Volatile pool gets 50% discount; stable pool gets NO discount (stays 80 pips)
        assertEq(dex.feeForPool(address(weth), address(usdc), trader), 1_500);
        assertEq(dex.feeForPool(address(usdc), address(usdt), trader), 80);

        (uint256 qOut, uint256 qFee) = dex.quote(address(usdc), address(usdt), 10_000e6, trader);
        assertEq(qFee, 80);

        vm.prank(trader);
        uint256 out = dex.swapExactIn(address(usdc), address(usdt), 10_000e6, qOut, trader, block.timestamp + 1 hours);
        assertEq(out, qOut);

        // Zero protocol cut on stable pool!
        assertEq(dex.protocolFees(address(usdc)), 0);
        // Entire fee stays in pool reserves for LPs
        (uint256 rUsdc, uint256 rUsdt) = dex.getReserves(address(usdc), address(usdt));
        assertEq(rUsdc, 1_010_000e6);
        assertEq(rUsdt, 1_000_000e6 - out);
    }

    function test_ProtocolFeesStreamToTreasury_NotStakers() public {
        address newTreasury = makeAddr("safeTreasury");
        vm.prank(gov);
        dex.setTreasury(newTreasury);
        assertEq(dex.treasury(), newTreasury);

        vm.prank(trader);
        dex.swapExactIn(address(weth), address(usdc), 10e18, 0, trader, deadline);
        uint256 accrued = dex.protocolFees(address(weth));
        assertGt(accrued, 0);

        // Permissionless distribution sends to treasury, never to AscendStaking
        vm.prank(makeAddr("anyone"));
        dex.distributeFees(address(weth));
        assertEq(dex.protocolFees(address(weth)), 0);
        assertEq(weth.balanceOf(newTreasury), accrued);
        assertEq(weth.balanceOf(address(staking)), 0);
    }

    function test_RevertWhen_ZeroTreasury() public {
        vm.expectRevert(AscendDEX.ZeroAddress.selector);
        new AscendDEX(IAscendStaking(address(staking)), address(0), gov);

        vm.prank(gov);
        vm.expectRevert(AscendDEX.ZeroAddress.selector);
        dex.setTreasury(address(0));
    }

    function test_AdminBounds() public {
        vm.startPrank(gov);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setFeeParams(10_001, 0);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setFeeParams(3_000, 5_001);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setPoolConfig(address(weth), address(usdc), 10_001, false);
        vm.expectRevert(AscendDEX.IdenticalTokens.selector);
        dex.setPoolConfig(address(weth), address(weth), 80, true);
        vm.expectRevert(AscendDEX.ZeroAddress.selector);
        dex.setPoolConfig(address(0), address(usdc), 80, true);
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setMaxOracleDeviation(10);
        // minStake == 0 rejected
        AscendDEX.Tier[] memory bad = new AscendDEX.Tier[](1);
        bad[0] = AscendDEX.Tier({minStake: 0, discountBps: 1_000});
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setTiers(bad);
        vm.stopPrank();

        // Non-owner rejected on all admin setters
        vm.startPrank(trader);
        vm.expectRevert();
        dex.setFeeParams(0, 0);
        vm.expectRevert();
        dex.setPoolConfig(address(usdc), address(usdt), 80, true);
        vm.expectRevert();
        dex.clearPoolConfig(address(usdc), address(usdt));
        vm.expectRevert();
        dex.setTreasury(trader);
        vm.stopPrank();
    }

    function test_TimelockGatedSetters() public {
        address[] memory proposers = new address[](1);
        proposers[0] = address(this);
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        TimelockController tl = new TimelockController(2 days, proposers, executors, address(this));

        AscendDEX tlDex = new AscendDEX(IAscendStaking(address(staking)), address(tl), address(this));
        tlDex.transferOwnership(address(tl));

        // 1. Schedule acceptOwnership + setPoolConfig through 2-day timelock
        bytes memory acceptData = abi.encodeCall(tlDex.acceptOwnership, ());
        bytes memory cfgData = abi.encodeCall(AscendDEX.setPoolConfig, (address(usdc), address(usdt), 80, true));
        bytes32 salt = keccak256("dex-v2-timelock-test");

        address[] memory targets = new address[](2);
        targets[0] = address(tlDex);
        targets[1] = address(tlDex);
        uint256[] memory values = new uint256[](2);
        bytes[] memory payloads = new bytes[](2);
        payloads[0] = acceptData;
        payloads[1] = cfgData;

        tl.scheduleBatch(targets, values, payloads, bytes32(0), salt, 2 days);
        bytes32 opId = tl.hashOperationBatch(targets, values, payloads, bytes32(0), salt);
        assertTrue(tl.isOperationPending(opId));

        // Cannot execute early
        vm.expectRevert();
        tl.executeBatch(targets, values, payloads, bytes32(0), salt);

        // Execute after 2 days
        vm.warp(block.timestamp + 2 days);
        tl.executeBatch(targets, values, payloads, bytes32(0), salt);

        assertEq(tlDex.owner(), address(tl));
        (uint24 feePips, bool customSet, bool isStable) = tlDex.poolConfig(address(usdc), address(usdt));
        assertEq(feePips, 80);
        assertTrue(customSet);
        assertTrue(isStable);
    }

    function test_RevertWhen_DustZeroOutputSwap() public {
        // 1 wei of WETH into 1000e18 WETH / 2e12 USDC pool produces 0 USDC -> must revert
        vm.prank(trader);
        vm.expectRevert(AscendDEX.InsufficientAmount.selector);
        dex.swapExactIn(address(weth), address(usdc), 1, 0, trader, deadline);
    }

    function test_RevertWhen_GetAmountOutFeeOutOfBounds() public {
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.getAmountOut(1e18, 1000e18, 2_000_000e6, 1_000_000);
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

    function test_DistributeFeesWorksWithoutStaking() public {
        address treas = makeAddr("treasury");
        AscendDEX noStaking = new AscendDEX(IAscendStaking(address(0)), treas, gov);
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
        noStaking.distributeFees(address(weth));
        assertEq(noStaking.protocolFees(address(weth)), 0);
        assertEq(weth.balanceOf(treas), accrued);
    }
}
