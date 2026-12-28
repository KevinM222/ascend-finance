// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";

/// @notice Pre-mainnet step 1 (Dec 25, 2026): DEX + Staking ownership -> TimelockController.
///         AscendDEX and AscendStaking are Ownable2Step, so the handover is:
///           1. deployer transferOwnership(timelock)            -> timelock becomes pendingOwner
///           2. deployer (timelock PROPOSER) scheduleBatch(acceptOwnership x2, delay = 2 days)
///           3. after 2 days anyone (open executor) executeBatch -> timelock is owner
///           4. only then the deployer renounces PROPOSER, CANCELLER, DEFAULT_ADMIN (admin last)
///         The deployer must keep its proposer role until step 3, otherwise a cancelled or
///         failed acceptance could not be rescheduled.
contract OwnershipStep1Test is Test {
    AscendToken asc;
    TimelockController timelock;
    AscendStaking staking;
    AscendDEX dex;

    address deployer = makeAddr("deployer");
    address governor = makeAddr("governor");
    address anyone = makeAddr("anyone");
    uint256 constant DELAY = 2 days;
    bytes32 constant SALT = keccak256("ascend.step1.dex-staking.accept.v1");

    function setUp() public {
        vm.warp(1_700_000_000);
        asc = new AscendToken(deployer, deployer, 10_000_000e18);
        vm.startPrank(deployer);
        address[] memory proposers = new address[](1);
        proposers[0] = deployer;
        address[] memory executors = new address[](1);
        executors[0] = address(0); // open executor
        timelock = new TimelockController(DELAY, proposers, executors, deployer);
        timelock.grantRole(timelock.PROPOSER_ROLE(), governor);
        timelock.grantRole(timelock.CANCELLER_ROLE(), governor);
        staking = new AscendStaking(asc, deployer);
        dex = new AscendDEX(IAscendStaking(address(staking)), address(timelock), deployer);
        vm.stopPrank();
    }

    function _batch() internal view returns (address[] memory t, uint256[] memory v, bytes[] memory p) {
        t = new address[](2);
        v = new uint256[](2);
        p = new bytes[](2);
        (t[0], t[1]) = (address(dex), address(staking));
        p[0] = abi.encodeCall(Ownable2Step.acceptOwnership, ());
        p[1] = p[0];
    }

    function _start() internal returns (bytes32 id) {
        (address[] memory t, uint256[] memory v, bytes[] memory p) = _batch();
        vm.startPrank(deployer);
        dex.transferOwnership(address(timelock));
        staking.transferOwnership(address(timelock));
        timelock.scheduleBatch(t, v, p, bytes32(0), SALT, DELAY);
        vm.stopPrank();
        id = timelock.hashOperationBatch(t, v, p, bytes32(0), SALT);
    }

    function test_ContractsAreOwnable2Step() public {
        assertEq(dex.pendingOwner(), address(0));
        assertEq(staking.pendingOwner(), address(0));
        vm.prank(deployer);
        dex.transferOwnership(address(timelock));
        // 2-step: owner unchanged until the new owner accepts
        assertEq(dex.owner(), deployer);
        assertEq(dex.pendingOwner(), address(timelock));
    }

    function test_Step1_PendingThenAcceptedThenRenounce() public {
        bytes32 id = _start();
        assertEq(dex.owner(), deployer);
        assertEq(staking.owner(), deployer);
        assertEq(dex.pendingOwner(), address(timelock));
        assertEq(staking.pendingOwner(), address(timelock));
        assertTrue(timelock.isOperationPending(id));

        (address[] memory t, uint256[] memory v, bytes[] memory p) = _batch();
        // cannot execute before the delay
        vm.prank(anyone);
        vm.expectRevert();
        timelock.executeBatch(t, v, p, bytes32(0), SALT);

        vm.warp(block.timestamp + DELAY);
        assertTrue(timelock.isOperationReady(id));
        vm.prank(anyone); // executor is open
        timelock.executeBatch(t, v, p, bytes32(0), SALT);
        assertEq(dex.owner(), address(timelock));
        assertEq(staking.owner(), address(timelock));
        assertEq(dex.pendingOwner(), address(0));
        assertEq(staking.pendingOwner(), address(0));

        // deployer renounces, admin last
        vm.startPrank(deployer);
        timelock.renounceRole(timelock.PROPOSER_ROLE(), deployer);
        timelock.renounceRole(timelock.CANCELLER_ROLE(), deployer);
        timelock.renounceRole(timelock.DEFAULT_ADMIN_ROLE(), deployer);
        vm.stopPrank();
        assertFalse(timelock.hasRole(timelock.PROPOSER_ROLE(), deployer));
        assertFalse(timelock.hasRole(timelock.CANCELLER_ROLE(), deployer));
        assertFalse(timelock.hasRole(timelock.DEFAULT_ADMIN_ROLE(), deployer));
        assertTrue(timelock.hasRole(timelock.PROPOSER_ROLE(), governor));
        assertTrue(timelock.hasRole(timelock.CANCELLER_ROLE(), governor));
        assertTrue(timelock.hasRole(timelock.EXECUTOR_ROLE(), address(0)));
        assertEq(timelock.getMinDelay(), DELAY);

        // old owner can no longer change parameters
        vm.prank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        dex.setMaxOracleDeviation(300);
        vm.prank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        staking.addRewardToken(address(asc));
    }

    function test_DeployerCannotAcceptForTimelock() public {
        _start();
        vm.prank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        dex.acceptOwnership();
        vm.prank(anyone);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, anyone));
        staking.acceptOwnership();
    }

    function test_StrangerCannotScheduleAcceptance() public {
        vm.startPrank(deployer);
        dex.transferOwnership(address(timelock));
        staking.transferOwnership(address(timelock));
        vm.stopPrank();
        (address[] memory t, uint256[] memory v, bytes[] memory p) = _batch();
        vm.prank(anyone);
        vm.expectRevert();
        timelock.scheduleBatch(t, v, p, bytes32(0), SALT, DELAY);
    }

    /// @dev Why the deployer keeps PROPOSER until acceptance: if the scheduled batch is cancelled,
    ///      only a proposer can schedule it again.
    function test_CancelledAcceptanceCanBeRescheduledWhileDeployerIsProposer() public {
        bytes32 id = _start();
        vm.prank(deployer);
        timelock.cancel(id);
        (address[] memory t, uint256[] memory v, bytes[] memory p) = _batch();
        bytes32 salt2 = keccak256("retry");
        vm.prank(deployer);
        timelock.scheduleBatch(t, v, p, bytes32(0), salt2, DELAY);
        vm.warp(block.timestamp + DELAY);
        timelock.executeBatch(t, v, p, bytes32(0), salt2);
        assertEq(dex.owner(), address(timelock));
        assertEq(staking.owner(), address(timelock));
    }
}
