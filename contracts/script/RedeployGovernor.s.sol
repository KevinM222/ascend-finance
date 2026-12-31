// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {TokenPool} from "@chainlink/contracts-ccip/contracts/pools/TokenPool.sol";
import {AscendGovernor} from "../src/governance/AscendGovernor.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendDEX} from "../src/dex/AscendDEX.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

/// @notice Redeploy AscendGovernor so its immutable allowlist points at the CURRENT AscendDEX,
///         AscendStaking and CCIP TokenPool recorded in ../deployments/<chainId>.json.
///
///   Env:
///     NEW_TIMELOCK_DELAY  if > 0, deploy a fresh TimelockController with this min delay (seconds)
///                         and point the new governor at it. 0 (default) = reuse the recorded Timelock.
///     GOV_VOTING_DELAY    governor voting delay in seconds (0 = mainnet default 1 day)
///     GOV_VOTING_PERIOD   governor voting period in seconds (0 = mainnet default 5 days)
///
///   Wiring (pre-handoff pattern, docs/OWNERSHIP.md): the deployer stays timelock DEFAULT_ADMIN,
///   PROPOSER and CANCELLER; executor is open (address(0)). The governor is granted PROPOSER and
///   CANCELLER on its timelock. No ownership of any target contract is moved (that is the handoff,
///   which is on hold). Mainnet: 2-day timelock, 1-day voting delay, 5-day voting period (D-14a).
///
///   Testnet only: NetworkConfig.get() reverts on any chain that is not a supported testnet.
contract RedeployGovernor is Script {
    function run() external returns (AscendGovernor gov, TimelockController tl) {
        NetworkConfig.get(block.chainid); // reverts off-testnet
        string memory path = string.concat("../deployments/", vm.toString(block.chainid), ".json");
        string memory j = vm.readFile(path);
        address asc = vm.parseJsonAddress(j, ".ASC");
        address dex = vm.parseJsonAddress(j, ".DEX");
        address staking = vm.parseJsonAddress(j, ".Staking");
        address pool = vm.parseJsonAddress(j, ".TokenPool");
        tl = TimelockController(payable(vm.parseJsonAddress(j, ".Timelock")));

        (address[] memory t, bytes4[] memory s) = allowlist(dex, staking, pool);

        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        if (vm.envOr("NEW_TIMELOCK_DELAY", uint256(0)) > 0) {
            address[] memory proposers = new address[](1);
            proposers[0] = deployer;
            address[] memory executors = new address[](1);
            executors[0] = address(0); // open execution, as in Deploy.s.sol
            tl = new TimelockController(vm.envOr("NEW_TIMELOCK_DELAY", uint256(0)), proposers, executors, deployer);
        }
        gov = new AscendGovernor(IVotes(asc), tl, t, s, uint48(vm.envOr("GOV_VOTING_DELAY", uint256(0))),
            uint32(vm.envOr("GOV_VOTING_PERIOD", uint256(0))));
                if (!tl.hasRole(tl.PROPOSER_ROLE(), address(gov))) tl.grantRole(tl.PROPOSER_ROLE(), address(gov));
        if (!tl.hasRole(tl.CANCELLER_ROLE(), address(gov))) tl.grantRole(tl.CANCELLER_ROLE(), address(gov));
        vm.stopBroadcast();

        console2.log("CHAIN", block.chainid);
        console2.log("NEW_GOVERNOR", address(gov));
        console2.log("TIMELOCK", address(tl));
    }

    /// @dev Same 9 (target, selector) pairs as Deploy.s.sol _allowlist.
    function allowlist(address dex, address staking, address pool)
        public
        pure
        returns (address[] memory t, bytes4[] memory s)
    {
        t = new address[](12);
        s = new bytes4[](12);
        (t[0], s[0]) = (dex, AscendDEX.setFeeParams.selector);
        (t[1], s[1]) = (dex, AscendDEX.setPoolConfig.selector);
        (t[2], s[2]) = (dex, AscendDEX.clearPoolConfig.selector);
        (t[3], s[3]) = (dex, AscendDEX.setTreasury.selector);
        (t[4], s[4]) = (dex, AscendDEX.setTiers.selector);
        (t[5], s[5]) = (dex, AscendDEX.setPriceFeed.selector);
        (t[6], s[6]) = (dex, AscendDEX.setMaxOracleDeviation.selector);
        (t[7], s[7]) = (staking, AscendStaking.addRewardToken.selector);
        (t[8], s[8]) = (pool, TokenPool.setRateLimitConfig.selector);
        (t[9], s[9]) = (dex, bytes4(keccak256("acceptOwnership()")));
        (t[10], s[10]) = (staking, bytes4(keccak256("acceptOwnership()")));
        (t[11], s[11]) = (pool, bytes4(keccak256("acceptOwnership()")));
    }
}
