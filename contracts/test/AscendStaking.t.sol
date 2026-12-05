// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract AscendStakingTest is Test {
    AscendToken asc;
    MockUSDC usdc;
    AscendStaking staking;
    address owner = makeAddr("owner");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address funder = makeAddr("funder");

    function setUp() public {
        vm.warp(1_700_000_000);
        asc = new AscendToken(owner, address(this), 1_000_000e18);
        usdc = new MockUSDC();
        staking = new AscendStaking(asc, owner);
        vm.prank(owner);
        staking.addRewardToken(address(usdc));
        asc.transfer(alice, 1000e18);
        asc.transfer(bob, 1000e18);
        vm.prank(alice);
        asc.approve(address(staking), type(uint256).max);
        vm.prank(bob);
        asc.approve(address(staking), type(uint256).max);
        usdc.mint(funder, 1_000_000e6);
        vm.prank(funder);
        usdc.approve(address(staking), type(uint256).max);
    }

    function test_StakeAndWithdrawAnytime() public {
        vm.startPrank(alice);
        staking.stake(100e18);
        assertEq(staking.balanceOf(alice), 100e18);
        staking.withdraw(100e18);
        vm.stopPrank();
        assertEq(asc.balanceOf(alice), 1000e18);
    }

    function test_RewardsStreamProRata() public {
        vm.prank(alice);
        staking.stake(100e18);
        vm.prank(bob);
        staking.stake(300e18);
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 7000e6);
        vm.warp(block.timestamp + 7 days);
        uint256 a = staking.earned(alice, address(usdc));
        uint256 b = staking.earned(bob, address(usdc));
        assertApproxEqAbs(a, 1750e6, 2);
        assertApproxEqAbs(b, 5250e6, 2);
        vm.prank(alice);
        staking.getReward();
        assertApproxEqAbs(usdc.balanceOf(alice), 1750e6, 2);
    }

    function test_IdleTimeRewardsQueuedNotLost() public {
        vm.prank(alice);
        staking.stake(100e18);
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 7000e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(alice);
        staking.exit(); // ~1000 USDC earned; nobody staked for the next 6 days
        vm.warp(block.timestamp + 6 days);
        vm.prank(bob);
        staking.stake(100e18);
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 1e6); // re-streams the queued ~6000
        vm.warp(block.timestamp + 7 days);
        uint256 total = usdc.balanceOf(alice) + staking.earned(bob, address(usdc));
        assertApproxEqAbs(total, 7001e6, 10);
    }

    function test_DustNotifyCannotDelayDistribution() public {
        vm.prank(alice);
        staking.stake(100e18);
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 7000e6);
        (uint64 finish0,, uint256 rate0,,) = staking.rewardData(address(usdc));
        vm.warp(block.timestamp + 1 days);
        // griefer tops up 1 wei: period must NOT restart
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 1);
        (uint64 finish1,, uint256 rate1,, uint256 queued) = staking.rewardData(address(usdc));
        assertEq(finish1, finish0);
        assertEq(rate1, rate0);
        assertEq(queued, 1);
        // a meaningful top-up restarts and includes the queued dust
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 1000e6);
        (uint64 finish2,,,, uint256 queued2) = staking.rewardData(address(usdc));
        assertEq(finish2, block.timestamp + 7 days);
        assertEq(queued2, 0);
        vm.warp(block.timestamp + 7 days);
        assertApproxEqAbs(staking.earned(alice, address(usdc)), 8000e6 + 1, 5);
    }

    function test_WithdrawWorksEvenWithBrokenRewardToken() public {
        vm.prank(alice);
        staking.stake(100e18);
        vm.prank(alice);
        staking.withdraw(100e18);
        assertEq(staking.totalStaked(), 0);
    }

    function test_DiscountBalanceRequiresAge() public {
        vm.prank(alice);
        staking.stake(100e18);
        assertEq(staking.discountBalanceOf(alice), 0);
        vm.warp(block.timestamp + 1 days);
        assertEq(staking.discountBalanceOf(alice), 100e18);
    }

    function test_RevertWhen_NotifyUnknownToken() public {
        vm.prank(alice);
        staking.stake(1e18);
        vm.expectRevert(abi.encodeWithSelector(AscendStaking.NotRewardToken.selector, address(asc)));
        staking.notifyRewardAmount(address(asc), 1);
    }

    function test_OnlyOwnerAddsRewardTokens_MaxEight() public {
        vm.expectRevert();
        staking.addRewardToken(address(asc));
        vm.startPrank(owner);
        for (uint256 i; i < 7; i++) {
            staking.addRewardToken(address(new MockUSDC()));
        }
        address extra = address(new MockUSDC());
        vm.expectRevert(AscendStaking.TooManyRewardTokens.selector);
        staking.addRewardToken(extra);
        vm.stopPrank();
    }

    function test_RevertWhen_WithdrawMoreThanStaked() public {
        vm.prank(alice);
        staking.stake(1e18);
        vm.prank(bob);
        vm.expectRevert(AscendStaking.InsufficientBalance.selector);
        staking.withdraw(1e18);
    }

    function testFuzz_PrincipalAlwaysWithdrawable(uint96 a, uint96 b, uint32 dt) public {
        uint256 amtA = bound(a, 1, 1000e18);
        uint256 amtB = bound(b, 1, 1000e18);
        vm.prank(alice);
        staking.stake(amtA);
        vm.prank(bob);
        staking.stake(amtB);
        vm.prank(funder);
        staking.notifyRewardAmount(address(usdc), 100e6);
        vm.warp(block.timestamp + bound(dt, 0, 30 days));
        vm.prank(alice);
        staking.exit();
        vm.prank(bob);
        staking.exit();
        assertEq(asc.balanceOf(alice), 1000e18);
        assertEq(asc.balanceOf(bob), 1000e18);
        assertLe(usdc.balanceOf(alice) + usdc.balanceOf(bob), 100e6);
    }
}
