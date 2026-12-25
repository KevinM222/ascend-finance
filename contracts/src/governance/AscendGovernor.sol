// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Governor} from "@openzeppelin/contracts/governance/Governor.sol";
import {GovernorSettings} from "@openzeppelin/contracts/governance/extensions/GovernorSettings.sol";
import {GovernorCountingSimple} from "@openzeppelin/contracts/governance/extensions/GovernorCountingSimple.sol";
import {GovernorVotes} from "@openzeppelin/contracts/governance/extensions/GovernorVotes.sol";
import {
    GovernorVotesQuorumFraction
} from "@openzeppelin/contracts/governance/extensions/GovernorVotesQuorumFraction.sol";
import {GovernorTimelockControl} from "@openzeppelin/contracts/governance/extensions/GovernorTimelockControl.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";

/// @title AscendGovernor — limited technical governance
/// @notice ASC holders (delegated votes, timestamp clock) vote on proposals that the
///         TimelockController executes after a delay. Proposals are RESTRICTED to an allowlist of
///         (target, function selector) pairs — bounded technical parameters only, e.g.
///         AscendDEX.setFeeParams / setTiers / setPriceFeed / setMaxOracleDeviation,
///         AscendStaking.addRewardToken, CCIP pool rate limits. Anything else reverts at propose().
///         None of the allowed functions can move user funds (enforced in the target contracts).
/// @dev The allowlist itself is immutable after construction: changing it means deploying a new
///      governor, which keeps the scope of governance auditable.
contract AscendGovernor is
    Governor,
    GovernorSettings,
    GovernorCountingSimple,
    GovernorVotes,
    GovernorVotesQuorumFraction,
    GovernorTimelockControl
{
    mapping(address => mapping(bytes4 => bool)) public isAllowedCall;

    error CallNotAllowed(address target, bytes4 selector);
    error ValueNotAllowed();
    error LengthMismatch();

    /// @param votingDelay_ voting delay in seconds. Pass 0 to use the mainnet default of 1 day.
    /// @param votingPeriod_ voting period in seconds. Pass 0 to use the mainnet default of 5 days.
    /// @notice Constructor with explicit voting delay / period (timestamp clock).
    /// @dev Mainnet values are 1-day delay and 5-day period (DECISIONS D-14a). Testnet-only short
    ///      values let a full proposal lifecycle be exercised in minutes. The proposal threshold
    ///      (10k ASC) and quorum (4%) are fixed.
    constructor(
        IVotes token_,
        TimelockController timelock_,
        address[] memory allowedTargets,
        bytes4[] memory allowedSelectors,
        uint48 votingDelay_,
        uint32 votingPeriod_
    )
        Governor("AscendGovernor")
        GovernorSettings(
            votingDelay_ == 0 ? 1 days : votingDelay_,
            votingPeriod_ == 0 ? 5 days : votingPeriod_,
            10_000e18
        ) // proposal threshold
        GovernorVotes(token_)
        GovernorVotesQuorumFraction(4)
        GovernorTimelockControl(timelock_)
    {
        if (allowedTargets.length != allowedSelectors.length) revert LengthMismatch();
        for (uint256 i; i < allowedTargets.length; ++i) {
            isAllowedCall[allowedTargets[i]][allowedSelectors[i]] = true;
        }
    }

    function propose(
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        string memory description
    ) public override returns (uint256) {
        for (uint256 i; i < targets.length; ++i) {
            if (values[i] != 0) revert ValueNotAllowed();
            bytes4 sel = calldatas[i].length >= 4 ? bytes4(calldatas[i]) : bytes4(0);
            if (!isAllowedCall[targets[i]][sel]) revert CallNotAllowed(targets[i], sel);
        }
        return super.propose(targets, values, calldatas, description);
    }

    // ---- required overrides
    function votingDelay() public view override(Governor, GovernorSettings) returns (uint256) {
        return super.votingDelay();
    }

    function votingPeriod() public view override(Governor, GovernorSettings) returns (uint256) {
        return super.votingPeriod();
    }

    function quorum(uint256 t) public view override(Governor, GovernorVotesQuorumFraction) returns (uint256) {
        return super.quorum(t);
    }

    function proposalThreshold() public view override(Governor, GovernorSettings) returns (uint256) {
        return super.proposalThreshold();
    }

    function state(uint256 id) public view override(Governor, GovernorTimelockControl) returns (ProposalState) {
        return super.state(id);
    }

    function proposalNeedsQueuing(uint256 id) public view override(Governor, GovernorTimelockControl) returns (bool) {
        return super.proposalNeedsQueuing(id);
    }

    function _queueOperations(uint256 id, address[] memory t, uint256[] memory v, bytes[] memory c, bytes32 d)
        internal
        override(Governor, GovernorTimelockControl)
        returns (uint48)
    {
        return super._queueOperations(id, t, v, c, d);
    }

    function _executeOperations(uint256 id, address[] memory t, uint256[] memory v, bytes[] memory c, bytes32 d)
        internal
        override(Governor, GovernorTimelockControl)
    {
        super._executeOperations(id, t, v, c, d);
    }

    function _cancel(address[] memory t, uint256[] memory v, bytes[] memory c, bytes32 d)
        internal
        override(Governor, GovernorTimelockControl)
        returns (uint256)
    {
        return super._cancel(t, v, c, d);
    }

    function _executor() internal view override(Governor, GovernorTimelockControl) returns (address) {
        return super._executor();
    }
}
