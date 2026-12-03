// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

interface IOwnable2Step {
    function owner() external view returns (address);
    function transferOwnership(address) external;
}

interface IAscendTokenAdmin {
    function lockMinters() external;
}

interface IMessengerAdmin {
    function lockPeers() external;
}

interface ITokenAdminRegistryAdmin {
    function transferAdminRole(address localToken, address newAdmin) external;
    function acceptAdminRole(address localToken) external;
    function getTokenConfig(address token)
        external
        view
        returns (address administrator, address pendingAdministrator, address tokenPool);
}

interface ISafeProxyFactory {
    function createProxyWithNonce(address singleton, bytes memory initializer, uint256 saltNonce)
        external
        returns (address);
}

interface ISafeSetup {
    function setup(
        address[] calldata owners,
        uint256 threshold,
        address to,
        bytes calldata data,
        address fallbackHandler,
        address paymentToken,
        uint256 payment,
        address payable paymentReceiver
    ) external;
}

/// @title Ownership handoff: deployer -> Safe multisig + TimelockController (+ governor)
/// @notice Target end state (required before any mainnet phase; scripted and rehearsed on testnet):
///   - TimelockController owns ASC, AscendDEX, AscendStaking, the CCIP token pool, the messenger,
///     and is the CCIP TokenAdminRegistry administrator for ASC.
///   - Proposers/cancellers on the timelock: the Safe (operational/emergency parameter changes,
///     still delayed) and the AscendGovernor (allowlisted technical parameters only).
///   - Executor: open (anyone can execute a matured operation).
///   - The deployer keeps NO role.
///   Nothing here can move user funds: none of these contracts has a function that does.
///
/// Sequence (each a separate `forge script` run, testnets only):
///   1. DeploySafe            — SAFE_OWNERS="0xA,0xB,0xC" SAFE_THRESHOLD=2
///   2. HandoffStart          — transfers ownerships (2-step), grants Safe+Governor roles, schedules
///                              the timelock's acceptOwnership batch
///   3. (wait TIMELOCK delay, 2 days)
///   4. HandoffFinish         — executes the batch, verifies, deployer renounces all timelock roles
/// Env for 2/4: ASC, DEX, STAKING, POOL, MESSENGER, TIMELOCK, GOVERNOR, SAFE; optional LOCK_MINTERS (default true).
library HandoffBatch {
    bytes32 internal constant SALT = keccak256("ascend.handoff.v1");

    function build(address asc, address dex, address staking, address pool, address messenger, address registry)
        internal
        pure
        returns (address[] memory targets, uint256[] memory values, bytes[] memory payloads)
    {
        targets = new address[](6);
        values = new uint256[](6);
        payloads = new bytes[](6);
        bytes memory accept = abi.encodeWithSignature("acceptOwnership()");
        (targets[0], payloads[0]) = (asc, accept);
        (targets[1], payloads[1]) = (dex, accept);
        (targets[2], payloads[2]) = (staking, accept);
        (targets[3], payloads[3]) = (pool, accept);
        (targets[4], payloads[4]) = (messenger, accept);
        (targets[5], payloads[5]) = (registry, abi.encodeCall(ITokenAdminRegistryAdmin.acceptAdminRole, (asc)));
    }
}

abstract contract HandoffBase is Script {
    struct Addrs {
        address asc;
        address dex;
        address staking;
        address pool;
        address messenger;
        TimelockController timelock;
        address governor;
        address safe;
        address registry;
    }

    function _addrs() internal view returns (Addrs memory a) {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid); // testnets only
        a.asc = vm.envAddress("ASC");
        a.dex = vm.envAddress("DEX");
        a.staking = vm.envAddress("STAKING");
        a.pool = vm.envAddress("POOL");
        a.messenger = vm.envAddress("MESSENGER");
        a.timelock = TimelockController(payable(vm.envAddress("TIMELOCK")));
        a.governor = vm.envAddress("GOVERNOR");
        a.safe = vm.envAddress("SAFE");
        a.registry = c.tokenAdminRegistry;
        require(a.safe.code.length > 0, "SAFE has no code");
    }

    function _batch(Addrs memory a) internal pure returns (address[] memory, uint256[] memory, bytes[] memory) {
        return HandoffBatch.build(a.asc, a.dex, a.staking, a.pool, a.messenger, a.registry);
    }
}

/// @notice Deploy a Safe v1.4.1 (canonical SafeL2 singleton + proxy factory, verified on both testnets).
contract DeploySafe is Script {
    address constant SAFE_PROXY_FACTORY = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address constant SAFE_L2_SINGLETON = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address constant FALLBACK_HANDLER = 0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99;

    function run() external returns (address safe) {
        NetworkConfig.get(block.chainid);
        address[] memory owners = vm.envAddress("SAFE_OWNERS", ",");
        uint256 threshold = vm.envUint("SAFE_THRESHOLD");
        require(threshold > 0 && threshold <= owners.length, "bad threshold");
        bytes memory init = abi.encodeCall(
            ISafeSetup.setup, (owners, threshold, address(0), "", FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        vm.startBroadcast();
        safe = ISafeProxyFactory(SAFE_PROXY_FACTORY)
            .createProxyWithNonce(SAFE_L2_SINGLETON, init, vm.envOr("SAFE_SALT", uint256(0)));
        vm.stopBroadcast();
        console2.log("Safe", safe);
    }
}

contract HandoffStart is HandoffBase {
    function run() external {
        Addrs memory a = _addrs();
        TimelockController tl = a.timelock;
        (address[] memory t, uint256[] memory v, bytes[] memory p) = _batch(a);
        vm.startBroadcast();
        if (vm.envOr("LOCK_MINTERS", true)) IAscendTokenAdmin(a.asc).lockMinters();
        IMessengerAdmin(a.messenger).lockPeers();
        IOwnable2Step(a.asc).transferOwnership(address(tl));
        IOwnable2Step(a.dex).transferOwnership(address(tl));
        IOwnable2Step(a.staking).transferOwnership(address(tl));
        IOwnable2Step(a.pool).transferOwnership(address(tl));
        IOwnable2Step(a.messenger).transferOwnership(address(tl));
        ITokenAdminRegistryAdmin(a.registry).transferAdminRole(a.asc, address(tl));
        tl.grantRole(tl.PROPOSER_ROLE(), a.safe);
        tl.grantRole(tl.CANCELLER_ROLE(), a.safe);
        tl.grantRole(tl.PROPOSER_ROLE(), a.governor);
        tl.grantRole(tl.CANCELLER_ROLE(), a.governor);
        tl.scheduleBatch(t, v, p, bytes32(0), HandoffBatch.SALT, tl.getMinDelay());
        vm.stopBroadcast();
        console2.log("Scheduled; executable after (unix)", block.timestamp + tl.getMinDelay());
    }
}

contract HandoffFinish is HandoffBase {
    function run() external {
        Addrs memory a = _addrs();
        TimelockController tl = a.timelock;
        (address[] memory t, uint256[] memory v, bytes[] memory p) = _batch(a);
        (, address deployer,) = vm.readCallers();
        vm.startBroadcast();
        tl.executeBatch(t, v, p, bytes32(0), HandoffBatch.SALT);
        tl.renounceRole(tl.PROPOSER_ROLE(), deployer);
        tl.renounceRole(tl.CANCELLER_ROLE(), deployer);
        tl.renounceRole(tl.DEFAULT_ADMIN_ROLE(), deployer);
        vm.stopBroadcast();
        _verify(a, deployer);
    }

    function _verify(Addrs memory a, address deployer) internal view {
        address tl = address(a.timelock);
        require(IOwnable2Step(a.asc).owner() == tl, "asc owner");
        require(IOwnable2Step(a.dex).owner() == tl, "dex owner");
        require(IOwnable2Step(a.staking).owner() == tl, "staking owner");
        require(IOwnable2Step(a.pool).owner() == tl, "pool owner");
        require(IOwnable2Step(a.messenger).owner() == tl, "messenger owner");
        (address admin,,) = ITokenAdminRegistryAdmin(a.registry).getTokenConfig(a.asc);
        require(admin == tl, "registry admin");
        require(!a.timelock.hasRole(a.timelock.DEFAULT_ADMIN_ROLE(), deployer), "deployer still admin");
        require(!a.timelock.hasRole(a.timelock.PROPOSER_ROLE(), deployer), "deployer still proposer");
        console2.log("Handoff complete: timelock", tl, "safe", a.safe);
    }
}
