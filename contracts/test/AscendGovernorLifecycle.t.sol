// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";
import {Governor} from "@openzeppelin/contracts/governance/Governor.sol";
import {AscendGovernor} from "../src/governance/AscendGovernor.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {RedeployGovernor} from "../script/RedeployGovernor.s.sol";

/// @notice Full governance lifecycle with the Dec 23 wiring: a NEW governor whose allowlist points
///         at the CURRENT DEX/Staking, a timelock on which the governor is PROPOSER + CANCELLER,
///         executor open, and the pre-handoff admin (deployer) still holding DEFAULT_ADMIN.
///         Mirrors the Amoy testnet e2e: acceptOwnership of the DEX by the timelock, then a
///         no-op maxOracleDeviation change (300 -> 300).
contract AscendGovernorLifecycleTest is Test {
    AscendToken asc;
    TimelockController timelock;
    AscendGovernor gov;
    AscendStaking staking;
    AscendDEX dex;
    AscendDEX oldDex;

    address deployer = makeAddr("deployer");
    address bigHolder = makeAddr("bigHolder"); // 500k ASC, delegates to self
    address smallHolder = makeAddr("smallHolder"); // 20k ASC (above threshold, below quorum alone)
    address tinyHolder = makeAddr("tinyHolder"); // 5k ASC (below 10k threshold)
    address stranger = makeAddr("stranger");

    uint48 constant V_DELAY = 60;
    uint32 constant V_PERIOD = 120;
    uint256 constant TL_DELAY = 180;

    function setUp() public {
        vm.warp(1_700_000_000);
        asc = new AscendToken(deployer, deployer, 10_000_000e18);
        vm.startPrank(deployer);
        asc.transfer(bigHolder, 500_000e18);
        asc.transfer(smallHolder, 20_000e18);
        asc.transfer(tinyHolder, 5_000e18);

        // pre-handoff timelock, exactly as Deploy.s.sol: deployer proposer, open executor, deployer admin
        address[] memory proposers = new address[](1);
        proposers[0] = deployer;
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        timelock = new TimelockController(TL_DELAY, proposers, executors, deployer);

        staking = new AscendStaking(asc, deployer);
        oldDex = new AscendDEX(IAscendStaking(address(staking)), address(timelock), deployer);
        dex = new AscendDEX(IAscendStaking(address(staking)), address(timelock), deployer); // "redeployed" DEX

        (address[] memory t, bytes4[] memory s) = _allowlist();
        gov = new AscendGovernor(asc, timelock, t, s, V_DELAY, V_PERIOD);
        timelock.grantRole(timelock.PROPOSER_ROLE(), address(gov));
        timelock.grantRole(timelock.CANCELLER_ROLE(), address(gov));
        vm.stopPrank();

        vm.prank(bigHolder);
        asc.delegate(bigHolder);
        vm.prank(smallHolder);
        asc.delegate(smallHolder);
        vm.prank(tinyHolder);
        asc.delegate(tinyHolder);
        vm.prank(deployer);
        asc.delegate(deployer);
        vm.warp(block.timestamp + 1);
    }

    function _allowlist() internal returns (address[] memory t, bytes4[] memory s) {
        helper = new RedeployGovernor();
        return helper.allowlist(address(dex), address(staking), makeAddr("pool"));
    }

    RedeployGovernor helper;

    // ---------------------------------------------------------------- helpers
    function _one(address target, bytes memory data)
        internal
        pure
        returns (address[] memory t, uint256[] memory v, bytes[] memory c)
    {
        t = new address[](1);
        v = new uint256[](1);
        c = new bytes[](1);
        t[0] = target;
        c[0] = data;
    }

    function _pass(address proposer, address[] memory t, uint256[] memory v, bytes[] memory c, string memory d)
        internal
        returns (uint256 id)
    {
        vm.prank(proposer);
        id = gov.propose(t, v, c, d);
        vm.warp(block.timestamp + gov.votingDelay() + 1);
        vm.prank(bigHolder);
        gov.castVote(id, 1);
        vm.warp(block.timestamp + gov.votingPeriod() + 1);
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Succeeded));
        gov.queue(t, v, c, keccak256(bytes(d)));
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Queued));
    }

    // ---------------------------------------------------------------- wiring
    function test_Wiring_RolesAndParams() public view {
        assertEq(gov.timelock(), address(timelock));
        assertEq(address(gov.token()), address(asc));
        assertTrue(timelock.hasRole(timelock.PROPOSER_ROLE(), address(gov)));
        assertTrue(timelock.hasRole(timelock.CANCELLER_ROLE(), address(gov)));
        assertTrue(timelock.hasRole(timelock.EXECUTOR_ROLE(), address(0)));
        assertTrue(timelock.hasRole(timelock.DEFAULT_ADMIN_ROLE(), deployer));
        assertFalse(timelock.hasRole(timelock.DEFAULT_ADMIN_ROLE(), address(gov)));
        assertEq(gov.votingDelay(), V_DELAY);
        assertEq(gov.votingPeriod(), V_PERIOD);
        assertEq(gov.proposalThreshold(), 10_000e18);
        assertEq(gov.quorumNumerator(), 4);
        assertEq(timelock.getMinDelay(), TL_DELAY);
        // allowlist: new DEX/Staking yes, old DEX no
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.setMaxOracleDeviation.selector));
        assertTrue(gov.isAllowedCall(address(staking), AscendStaking.addRewardToken.selector));
        assertFalse(gov.isAllowedCall(address(oldDex), AscendDEX.setMaxOracleDeviation.selector));
    }

    /// @dev DEX v2 (2026-12-28): the redeployed governor must allow the new per-pool fee and treasury
    ///      setters on the current DEX, and nothing on the superseded DEX.
    function test_Wiring_DexV2Allowlist() public view {
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.setFeeParams.selector));
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.setPoolConfig.selector));
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.clearPoolConfig.selector));
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.setTreasury.selector));
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.setTiers.selector));
        assertTrue(gov.isAllowedCall(address(dex), AscendDEX.setPriceFeed.selector));
        assertTrue(gov.isAllowedCall(address(dex), bytes4(keccak256("acceptOwnership()"))));
        assertFalse(gov.isAllowedCall(address(oldDex), AscendDEX.setPoolConfig.selector));
        assertFalse(gov.isAllowedCall(address(oldDex), AscendDEX.setTreasury.selector));
        assertFalse(gov.isAllowedCall(address(dex), AscendDEX.swapExactIn.selector));
    }

    function test_DefaultVotingParams_WhenZeroPassed() public {
        (address[] memory t, bytes4[] memory s) = _allowlist();
        AscendGovernor g = new AscendGovernor(asc, timelock, t, s, 0, 0);
        assertEq(g.votingDelay(), 1 days);
        assertEq(g.votingPeriod(), 5 days);
    }

    // ---------------------------------------------------------------- lifecycle (Amoy e2e mirror)
    function test_FullLifecycle_AcceptOwnership_ThenNoOpDeviationChange() public {
        // deployer offers DEX ownership to the timelock (2-step)
        vm.prank(deployer);
        dex.transferOwnership(address(timelock));
        assertEq(dex.pendingOwner(), address(timelock));

        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.acceptOwnership, ()));
        uint256 id = _pass(deployer, t, v, c, "DEX accepts timelock ownership");
        vm.warp(block.timestamp + TL_DELAY + 1);
        gov.execute(t, v, c, keccak256(bytes("DEX accepts timelock ownership")));
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Executed));
        assertEq(dex.owner(), address(timelock));

        // no-op technical param change: maxOracleDeviationBps 300 -> 300
        assertEq(dex.maxOracleDeviationBps(), 300);
        (t, v, c) = _one(address(dex), abi.encodeCall(dex.setMaxOracleDeviation, (300)));
        id = _pass(smallHolder, t, v, c, "Keep oracle deviation guard at 300 bps");
        // cannot execute before the timelock delay
        vm.expectRevert();
        gov.execute(t, v, c, keccak256(bytes("Keep oracle deviation guard at 300 bps")));
        vm.warp(block.timestamp + TL_DELAY + 1);
        vm.prank(stranger); // executor is open
        gov.execute(t, v, c, keccak256(bytes("Keep oracle deviation guard at 300 bps")));
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Executed));
        assertEq(dex.maxOracleDeviationBps(), 300);
    }

    function test_ExecuteReverts_WhenTimelockDoesNotOwnTarget() public {
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.setMaxOracleDeviation, (300)));
        _pass(bigHolder, t, v, c, "no-op while deployer owns DEX");
        vm.warp(block.timestamp + TL_DELAY + 1);
        vm.expectRevert();
        gov.execute(t, v, c, keccak256(bytes("no-op while deployer owns DEX")));
    }

    function test_Cancel_PendingByProposer_AndQueuedByTimelockCanceller() public {
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.setMaxOracleDeviation, (300)));
        vm.prank(bigHolder);
        uint256 id = gov.propose(t, v, c, "cancel me");
        vm.prank(bigHolder);
        gov.cancel(t, v, c, keccak256(bytes("cancel me")));
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Canceled));

        // once queued, only a timelock CANCELLER (pre-handoff: the deployer) can cancel the operation
        id = _pass(bigHolder, t, v, c, "cancel queued");
        bytes32 salt = bytes32(bytes20(address(gov))) ^ keccak256(bytes("cancel queued"));
        bytes32 opId = timelock.hashOperationBatch(t, v, c, bytes32(0), salt);
        assertTrue(timelock.isOperationPending(opId));
        vm.prank(stranger);
        vm.expectRevert();
        timelock.cancel(opId);
        vm.prank(deployer);
        timelock.cancel(opId);
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Canceled));
    }

    // ---------------------------------------------------------------- failures
    function test_Defeated_WhenQuorumNotMet() public {
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.setMaxOracleDeviation, (300)));
        vm.prank(smallHolder); // 20k >= 10k threshold
        uint256 id = gov.propose(t, v, c, "low turnout");
        vm.warp(block.timestamp + gov.votingDelay() + 1);
        vm.prank(smallHolder);
        gov.castVote(id, 1); // 20k For < 4% of 10M = 400k
        vm.warp(block.timestamp + gov.votingPeriod() + 1);
        assertEq(gov.quorum(gov.proposalSnapshot(id)), 400_000e18);
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Defeated));
        vm.expectRevert();
        gov.queue(t, v, c, keccak256(bytes("low turnout")));
    }

    function test_Defeated_WhenMajorityVotesAgainst() public {
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.setMaxOracleDeviation, (300)));
        vm.prank(bigHolder);
        uint256 id = gov.propose(t, v, c, "voted down");
        vm.warp(block.timestamp + gov.votingDelay() + 1);
        vm.prank(bigHolder);
        gov.castVote(id, 0);
        vm.warp(block.timestamp + gov.votingPeriod() + 1);
        assertEq(uint256(gov.state(id)), uint256(IGovernor.ProposalState.Defeated));
    }

    function test_RevertWhen_ProposerBelowThreshold() public {
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.setMaxOracleDeviation, (300)));
        vm.prank(tinyHolder); // 5k < 10k
        vm.expectRevert(
            abi.encodeWithSelector(IGovernor.GovernorInsufficientProposerVotes.selector, tinyHolder, 5_000e18, 10_000e18)
        );
        gov.propose(t, v, c, "too small");
    }

    function test_RevertWhen_TargetNotAllowlisted_OldDex() public {
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(oldDex), abi.encodeCall(oldDex.setMaxOracleDeviation, (300)));
        vm.prank(bigHolder);
        vm.expectRevert(
            abi.encodeWithSelector(
                AscendGovernor.CallNotAllowed.selector, address(oldDex), AscendDEX.setMaxOracleDeviation.selector
            )
        );
        gov.propose(t, v, c, "old dex");
    }

    function test_RevertWhen_AllowlistedTarget_ButSelectorNotAllowed() public {
        // transferOwnership on the DEX is not allowlisted (only acceptOwnership is)
        (address[] memory t, uint256[] memory v, bytes[] memory c) =
            _one(address(dex), abi.encodeCall(dex.transferOwnership, (stranger)));
        vm.prank(bigHolder);
        vm.expectRevert(
            abi.encodeWithSelector(
                AscendGovernor.CallNotAllowed.selector, address(dex), dex.transferOwnership.selector
            )
        );
        gov.propose(t, v, c, "steal ownership");
    }

    function test_RevertWhen_QueueByNonGovernorPath_StrangerCannotScheduleOnTimelock() public {
        vm.prank(stranger);
        vm.expectRevert();
        timelock.schedule(
            address(dex), 0, abi.encodeCall(dex.setMaxOracleDeviation, (300)), bytes32(0), bytes32(0), TL_DELAY
        );
    }
}
