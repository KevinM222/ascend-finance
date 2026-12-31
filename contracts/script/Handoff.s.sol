// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

interface IOwnable2Step {
    function owner() external view returns (address);
    function pendingOwner() external view returns (address);
    function transferOwnership(address) external;
}

interface IAscendTokenAdmin {
    function lockMinters() external;
    function mintersLocked() external view returns (bool);
    function isMinter(address) external view returns (bool);
    function getCCIPAdmin() external view returns (address);
    function setCCIPAdmin(address newAdmin) external;
}

interface IMessengerAdmin {
    function lockPeers() external;
    function peersLocked() external view returns (bool);
}

interface IPoolAdmin {
    function getDynamicConfig() external view returns (address router, address rateLimitAdmin, address feeAdmin);
    function setDynamicConfig(address router, address rateLimitAdmin, address feeAdmin) external;
}

interface IGovernorTimelock {
    function timelock() external view returns (address);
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

interface ISafeView {
    function getOwners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
}

struct HandoffAddrs {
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

/// @title Ownership handoff: deployer -> Safe multisig + TimelockController (+ governor)
/// @notice Target end state (required before any mainnet phase; scripted and rehearsed on testnet forks):
///   - TimelockController owns ASC, AscendDEX, AscendStaking, the CCIP token pool, the messenger,
///     is ASC's CCIP admin, and is the CCIP TokenAdminRegistry administrator for ASC.
///   - Proposers/cancellers on the timelock: the Safe (operational/emergency parameter changes,
///     still delayed) and the AscendGovernor (allowlisted technical parameters only).
///   - Executor: open (anyone can execute a matured operation).
///   - The deployer keeps NO role (and no pool rate-limit-admin).
///   Nothing here can move user funds: none of these contracts has a function that does.
///
/// Sequence (each a separate `forge script` run; testnets only; NOTHING is broadcast without --broadcast):
///   0. HandoffPreview        — READ-ONLY: prints every admin role, who holds it now, who holds it after.
///   1. DeploySafe            — SAFE_OWNERS="0xA,0xB,0xC" SAFE_THRESHOLD=2
///   2. HandoffStart          — SAFE=0x… ; transfers ownerships (2-step), CCIP admin, grants Safe+Governor
///                              roles, locks minters/peers, schedules the timelock acceptance batch
///   3. (wait TIMELOCK delay, 2 days)
///   4. HandoffFinish         — executes the batch, deployer renounces all timelock roles, verifies the end state
/// Addresses default to ../deployments/<chainId>.json; env ASC, DEX, STAKING, POOL, MESSENGER, TIMELOCK,
/// GOVERNOR override them. SAFE is required for 2/4 (and optional for the preview). LOCK_MINTERS (default true).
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

/// @dev The handoff logic, shared verbatim by the broadcast scripts and the fork rehearsal test
///      (the test runs these under `vm.startPrank(deployer)`).
library HandoffOps {
    function batch(HandoffAddrs memory a) internal pure returns (address[] memory, uint256[] memory, bytes[] memory) {
        return HandoffBatch.build(a.asc, a.dex, a.staking, a.pool, a.messenger, a.registry);
    }

    /// @dev Must be called by the deployer (current owner of everything + timelock admin/proposer).
    function start(HandoffAddrs memory a, bool lockMinters) internal {
        TimelockController tl = a.timelock;
        (address[] memory t, uint256[] memory v, bytes[] memory p) = batch(a);
        if (lockMinters) IAscendTokenAdmin(a.asc).lockMinters();
        IMessengerAdmin(a.messenger).lockPeers();
        // CCIP admin pointer lives in ASC and is only settable by the owner: move it BEFORE ownership leaves.
        IAscendTokenAdmin(a.asc).setCCIPAdmin(address(tl));
        // Deployer-held pool rate-limit or fee admins would survive the ownership transfer: clear both.
        (address poolRouter, address rla, address fa) = IPoolAdmin(a.pool).getDynamicConfig();
        if (rla != address(0) || fa != address(0)) IPoolAdmin(a.pool).setDynamicConfig(poolRouter, address(0), address(0));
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
    }

    /// @dev Must be called by the deployer after the timelock delay.
    function finish(HandoffAddrs memory a, address deployer) internal {
        TimelockController tl = a.timelock;
        (address[] memory t, uint256[] memory v, bytes[] memory p) = batch(a);
        tl.executeBatch(t, v, p, bytes32(0), HandoffBatch.SALT);
        tl.renounceRole(tl.PROPOSER_ROLE(), deployer);
        tl.renounceRole(tl.CANCELLER_ROLE(), deployer);
        tl.renounceRole(tl.DEFAULT_ADMIN_ROLE(), deployer);
    }

    /// @dev Reverts with a short reason on the first violated end-state condition.
    function verify(HandoffAddrs memory a, address deployer, bool minersMustBeLocked) internal view {
        address tl = address(a.timelock);
        require(IOwnable2Step(a.asc).owner() == tl, "asc owner");
        require(IOwnable2Step(a.dex).owner() == tl, "dex owner");
        require(IOwnable2Step(a.staking).owner() == tl, "staking owner");
        require(IOwnable2Step(a.pool).owner() == tl, "pool owner");
        require(IOwnable2Step(a.messenger).owner() == tl, "messenger owner");
        require(IOwnable2Step(a.asc).pendingOwner() == address(0), "asc pending owner");
        require(IOwnable2Step(a.dex).pendingOwner() == address(0), "dex pending owner");
        require(IOwnable2Step(a.staking).pendingOwner() == address(0), "staking pending owner");
        require(IOwnable2Step(a.messenger).pendingOwner() == address(0), "messenger pending owner");
        (address admin, address pendingAdmin,) = ITokenAdminRegistryAdmin(a.registry).getTokenConfig(a.asc);
        require(admin == tl && pendingAdmin == address(0), "registry admin");
        require(IAscendTokenAdmin(a.asc).getCCIPAdmin() == tl, "ccip admin");
        if (minersMustBeLocked) require(IAscendTokenAdmin(a.asc).mintersLocked(), "minters not locked");
        require(IMessengerAdmin(a.messenger).peersLocked(), "peers not locked");
        (, address rla, address fa) = IPoolAdmin(a.pool).getDynamicConfig();
        require(rla == address(0) || rla == tl || rla == a.safe, "pool rate-limit admin");
        require(fa == address(0) || fa == tl || fa == a.safe, "pool fee admin");
        require(IGovernorTimelock(a.governor).timelock() == tl, "governor timelock");
        require(!a.timelock.hasRole(a.timelock.DEFAULT_ADMIN_ROLE(), deployer), "deployer still admin");
        require(!a.timelock.hasRole(a.timelock.PROPOSER_ROLE(), deployer), "deployer still proposer");
        require(!a.timelock.hasRole(a.timelock.CANCELLER_ROLE(), deployer), "deployer still canceller");
        require(a.timelock.hasRole(a.timelock.PROPOSER_ROLE(), a.safe), "safe not proposer");
        require(a.timelock.hasRole(a.timelock.CANCELLER_ROLE(), a.safe), "safe not canceller");
        require(a.timelock.hasRole(a.timelock.PROPOSER_ROLE(), a.governor), "governor not proposer");
        require(a.timelock.hasRole(a.timelock.CANCELLER_ROLE(), a.governor), "governor not canceller");
        require(a.timelock.hasRole(a.timelock.EXECUTOR_ROLE(), address(0)), "executor not open");
    }
}

abstract contract HandoffBase is Script {
    function _fromFile(string memory key, string memory envKey) internal view returns (address) {
        address e = vm.envOr(envKey, address(0));
        if (e != address(0)) return e;
        string memory j = vm.readFile(
            string.concat(vm.envOr("DEPLOYMENTS_DIR", string("../deployments")), "/", vm.toString(block.chainid), ".json")
        );
        return vm.parseJsonAddress(j, string.concat(".", key));
    }

    function _addrs(bool needSafe) internal view returns (HandoffAddrs memory a) {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid); // testnets only
        a.asc = _fromFile("ASC", "ASC");
        a.dex = _fromFile("DEX", "DEX");
        a.staking = _fromFile("Staking", "STAKING");
        a.pool = _fromFile("TokenPool", "POOL");
        a.messenger = _fromFile("Messenger", "MESSENGER");
        a.timelock = TimelockController(payable(_fromFile("Timelock", "TIMELOCK")));
        a.governor = _fromFile("Governor", "GOVERNOR");
        a.safe = vm.envOr("SAFE", address(0));
        a.registry = c.tokenAdminRegistry;
        if (needSafe) {
            require(a.safe != address(0), "set SAFE=<deployed safe address>");
            require(a.safe.code.length > 0, "SAFE has no code");
        }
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
        for (uint256 i; i < owners.length; ++i) {
            require(owners[i] != address(0), "zero owner");
            for (uint256 j = i + 1; j < owners.length; ++j) {
                require(owners[i] != owners[j], "duplicate owner");
            }
        }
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
        HandoffAddrs memory a = _addrs(true);
        vm.startBroadcast();
        HandoffOps.start(a, vm.envOr("LOCK_MINTERS", true));
        vm.stopBroadcast();
        console2.log("Scheduled; executable after (unix)", block.timestamp + a.timelock.getMinDelay());
    }
}

contract HandoffFinish is HandoffBase {
    function run() external {
        HandoffAddrs memory a = _addrs(true);
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers(); // the broadcasting account (read AFTER startBroadcast)
        HandoffOps.finish(a, deployer);
        vm.stopBroadcast();
        HandoffOps.verify(a, deployer, vm.envOr("LOCK_MINTERS", true));
        console2.log("Handoff complete: timelock", address(a.timelock), "safe", a.safe);
    }
}

/// @notice READ-ONLY report (never broadcasts): every owned/admin role on this chain, who holds it today,
///   who would hold it after HandoffStart+HandoffFinish, and what blocks the handoff.
///   forge script script/Handoff.s.sol:HandoffPreview --rpc-url base_sepolia
///   Optional env: SAFE (an already-deployed Safe to inspect), DEPLOYER (default: deployer in deployments JSON).
contract HandoffPreview is HandoffBase {
    function run() external view {
        HandoffAddrs memory a = _addrs(false);
        address tl = address(a.timelock);
        address deployer = vm.envOr("DEPLOYER", _fromFile("deployer", "DEPLOYER_FROM_FILE"));
        console2.log("=== Handoff preview (read-only) chain", block.chainid);
        console2.log("deployer (current admin)", deployer);
        console2.log("timelock (target owner) ", tl);
        console2.log("timelock min delay (s)  ", a.timelock.getMinDelay());
        console2.log("governor                ", a.governor);
        console2.log("safe                    ", a.safe);
        console2.log("--- owner / admin roles (current -> after handoff)");
        _own("AscendToken.owner            ", a.asc, tl);
        _own("AscendDEX.owner              ", a.dex, tl);
        _own("AscendStaking.owner          ", a.staking, tl);
        _own("BurnMintTokenPool.owner      ", a.pool, tl);
        _own("AscendMessenger.owner        ", a.messenger, tl);
        (address admin, address pending, address pool) = ITokenAdminRegistryAdmin(a.registry).getTokenConfig(a.asc);
        console2.log("Registry.administrator(ASC)", admin, "-> timelock");
        console2.log("Registry.pendingAdmin(ASC) ", pending);
        console2.log("Registry.tokenPool(ASC)    ", pool);
        console2.log("AscendToken.ccipAdmin      ", IAscendTokenAdmin(a.asc).getCCIPAdmin(), "-> timelock");
        (, address curRla, address curFa) = IPoolAdmin(a.pool).getDynamicConfig();
        console2.log("Pool.rateLimitAdmin        ", curRla, "-> cleared (address(0))");
        console2.log("Pool.feeAdmin              ", curFa, "-> cleared (address(0))");
        console2.log("AscendToken.isMinter(pool) ", IAscendTokenAdmin(a.asc).isMinter(a.pool));
        console2.log("AscendToken.mintersLocked  ", IAscendTokenAdmin(a.asc).mintersLocked(), "-> true (irreversible)");
        console2.log("Messenger.peersLocked      ", IMessengerAdmin(a.messenger).peersLocked(), "-> true (irreversible)");
        console2.log("--- timelock roles (current -> after)");
        console2.log("deployer DEFAULT_ADMIN     ", a.timelock.hasRole(a.timelock.DEFAULT_ADMIN_ROLE(), deployer), "-> false");
        console2.log("deployer PROPOSER          ", a.timelock.hasRole(a.timelock.PROPOSER_ROLE(), deployer), "-> false");
        console2.log("deployer CANCELLER         ", a.timelock.hasRole(a.timelock.CANCELLER_ROLE(), deployer), "-> false");
        console2.log("timelock DEFAULT_ADMIN(self)", a.timelock.hasRole(a.timelock.DEFAULT_ADMIN_ROLE(), tl), "(stays true)");
        console2.log("executor open (address(0)) ", a.timelock.hasRole(a.timelock.EXECUTOR_ROLE(), address(0)), "(stays true)");
        console2.log("Governor.timelock          ", IGovernorTimelock(a.governor).timelock());
        console2.log("--- granted by HandoffStart: PROPOSER + CANCELLER to the Safe and to the Governor");
        console2.log("--- no owner / role exists on: AscendVault, PriceFeedConsumer(s), CrossRatePriceFeedConsumer, AscendGovernor");
        if (a.safe.code.length > 0) {
            ISafeView s = ISafeView(a.safe);
            console2.log("Safe threshold", s.getThreshold());
            address[] memory owners = s.getOwners();
            for (uint256 i; i < owners.length; ++i) {
                console2.log("Safe owner", owners[i]);
            }
        } else {
            console2.log("NEEDED: a deployed Safe (DeploySafe with SAFE_OWNERS=<a,b,c> SAFE_THRESHOLD=2). Other signer addresses not provided yet.");
        }
    }

    function _own(string memory label, address c, address tl) internal view {
        address o = IOwnable2Step(c).owner();
        address p;
        try IOwnable2Step(c).pendingOwner() returns (address pp) {
            p = pp;
        } catch {}
        console2.log(label, o, o == tl ? "(already timelock)" : "-> timelock");
        if (p != address(0)) console2.log("   pending owner", p);
    }
}
