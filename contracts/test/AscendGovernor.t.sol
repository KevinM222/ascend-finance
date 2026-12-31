// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";
import {AscendGovernor} from "../src/governance/AscendGovernor.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";

contract AscendGovernorTest is Test {
    AscendToken asc;
    TimelockController timelock;
    AscendGovernor gov;
    AscendDEX dex;
    address voter = makeAddr("voter");

    function setUp() public {
        vm.warp(1_700_000_000);
        asc = new AscendToken(address(this), voter, 1_000_000e18);
        timelock = new TimelockController(2 days, new address[](0), new address[](0), address(this));
        dex = new AscendDEX(IAscendStaking(address(0)), address(timelock), address(timelock));

        address[] memory targets = new address[](2);
        bytes4[] memory sels = new bytes4[](2);
        (targets[0], sels[0]) = (address(dex), AscendDEX.setFeeParams.selector);
        (targets[1], sels[1]) = (address(dex), AscendDEX.setTiers.selector);
        gov = new AscendGovernor(asc, timelock, targets, sels, 0, 0);

        timelock.grantRole(timelock.PROPOSER_ROLE(), address(gov));
        timelock.grantRole(timelock.CANCELLER_ROLE(), address(gov));
        timelock.grantRole(timelock.EXECUTOR_ROLE(), address(0)); // anyone executes after delay
        timelock.renounceRole(timelock.DEFAULT_ADMIN_ROLE(), address(this));

        vm.prank(voter);
        asc.delegate(voter);
        vm.warp(block.timestamp + 1);
    }

    function test_AllowedTechnicalProposal_FullLifecycle() public {
        address[] memory t = new address[](1);
        uint256[] memory v = new uint256[](1);
        bytes[] memory c = new bytes[](1);
        t[0] = address(dex);
        c[0] = abi.encodeCall(AscendDEX.setFeeParams, (2_500, 1_000));
        string memory desc = "Lower swap fee to 0.25%";

        vm.prank(voter);
        uint256 id = gov.propose(t, v, c, desc);
        vm.warp(block.timestamp + gov.votingDelay() + 1);
        vm.prank(voter);
        gov.castVote(id, 1);
        vm.warp(block.timestamp + gov.votingPeriod() + 1);
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Succeeded));
        gov.queue(t, v, c, keccak256(bytes(desc)));
        vm.warp(block.timestamp + 2 days + 1);
        gov.execute(t, v, c, keccak256(bytes(desc)));
        assertEq(dex.defaultFeePips(), 2_500);
        assertEq(dex.protocolShareBps(), 1_000);
    }

    function test_RevertWhen_ProposalOutsideAllowlist() public {
        address[] memory t = new address[](1);
        uint256[] memory v = new uint256[](1);
        bytes[] memory c = new bytes[](1);
        t[0] = address(asc);
        c[0] = abi.encodeCall(asc.transfer, (voter, 1));
        vm.prank(voter);
        vm.expectRevert(
            abi.encodeWithSelector(AscendGovernor.CallNotAllowed.selector, address(asc), asc.transfer.selector)
        );
        gov.propose(t, v, c, "drain");
    }

    function test_RevertWhen_ProposalSendsValue() public {
        address[] memory t = new address[](1);
        uint256[] memory v = new uint256[](1);
        bytes[] memory c = new bytes[](1);
        t[0] = address(dex);
        v[0] = 1;
        c[0] = abi.encodeCall(AscendDEX.setFeeParams, (2_500, 1_000));
        vm.prank(voter);
        vm.expectRevert(AscendGovernor.ValueNotAllowed.selector);
        gov.propose(t, v, c, "value");
    }

    function test_BoundsStillEnforcedThroughGovernance() public {
        vm.prank(address(timelock));
        vm.expectRevert(AscendDEX.ParamOutOfBounds.selector);
        dex.setFeeParams(50_000, 0);
    }
}
