// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {AscendStaking} from "../../src/staking/AscendStaking.sol";
import {AscendToken} from "../../src/token/AscendToken.sol";
import {MockERC20} from "../mocks/MockERC20.sol";

contract StakingHandler is Test {
    AscendStaking public staking;
    AscendToken public asc;
    MockERC20 public reward;
    address[] public actors;
    address public funder = makeAddr("funder");
    uint256 public ghostFunded;
    uint256 public ghostPaid;

    constructor(AscendStaking s, AscendToken a, MockERC20 r) {
        staking = s;
        asc = a;
        reward = r;
        for (uint256 i; i < 3; i++) {
            actors.push(makeAddr(string(abi.encodePacked("staker", i))));
        }
    }

    function _a(uint256 s) internal view returns (address) {
        return actors[s % actors.length];
    }

    function stake(uint256 who, uint256 amt) external {
        address a = _a(who);
        amt = bound(amt, 0, asc.balanceOf(a));
        if (amt == 0) return;
        vm.startPrank(a);
        asc.approve(address(staking), amt);
        staking.stake(amt);
        vm.stopPrank();
    }

    function withdraw(uint256 who, uint256 amt) external {
        address a = _a(who);
        amt = bound(amt, 0, staking.balanceOf(a));
        if (amt == 0) return;
        vm.prank(a);
        staking.withdraw(amt);
    }

    function claim(uint256 who) external {
        address a = _a(who);
        uint256 before = reward.balanceOf(a);
        vm.prank(a);
        staking.getReward();
        ghostPaid += reward.balanceOf(a) - before;
    }

    function fund(uint256 amt) external {
        amt = bound(amt, 1, 100_000e6);
        reward.mint(funder, amt);
        vm.startPrank(funder);
        reward.approve(address(staking), amt);
        try staking.notifyRewardAmount(address(reward), amt) {
            ghostFunded += amt;
        } catch {
            reward.approve(address(staking), 0);
        }
        vm.stopPrank();
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 0, 3 days));
    }

    function actorsLength() external view returns (uint256) {
        return actors.length;
    }
}

contract StakingInvariantTest is Test {
    AscendStaking staking;
    AscendToken asc;
    MockERC20 reward;
    StakingHandler h;
    address owner = makeAddr("owner");

    function setUp() public {
        vm.warp(1_700_000_000);
        asc = new AscendToken(owner, address(this), 3_000_000e18);
        reward = new MockERC20("USD Coin", "USDC", 6);
        staking = new AscendStaking(asc, owner);
        vm.prank(owner);
        staking.addRewardToken(address(reward));
        h = new StakingHandler(staking, asc, reward);
        for (uint256 i; i < 3; i++) {
            asc.transfer(h.actors(i), 1_000_000e18);
        }
        targetContract(address(h));
    }

    function invariant_SumOfStakesEqualsTotalStaked() public view {
        uint256 sum;
        for (uint256 i; i < h.actorsLength(); i++) {
            sum += staking.balanceOf(h.actors(i));
        }
        assertEq(sum, staking.totalStaked());
    }

    function invariant_StakedTokensFullyBacked() public view {
        assertEq(asc.balanceOf(address(staking)), staking.totalStaked());
    }

    function invariant_RewardsPaidNeverExceedFunded() public view {
        assertLe(h.ghostPaid(), h.ghostFunded());
    }

    function invariant_OwedPlusPaidNeverExceedsFunded() public view {
        uint256 owed;
        for (uint256 i; i < h.actorsLength(); i++) {
            owed += staking.earned(h.actors(i), address(reward));
        }
        assertLe(owed + h.ghostPaid(), h.ghostFunded() + 10); // rounding dust
        assertGe(reward.balanceOf(address(staking)) + 10, owed);
    }
}
