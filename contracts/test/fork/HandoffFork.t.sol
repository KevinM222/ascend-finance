// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test, console2} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {NetworkConfig} from "../../script/NetworkConfig.sol";
import {
    HandoffAddrs,
    HandoffOps,
    HandoffBatch,
    IOwnable2Step,
    IAscendTokenAdmin,
    IMessengerAdmin,
    ISafeProxyFactory,
    ISafeSetup,
    ITokenAdminRegistryAdmin
} from "../../script/Handoff.s.sol";
import {AscendDEX} from "../../src/dex/AscendDEX.sol";

interface ISafeFull {
    function nonce() external view returns (uint256);
    function getThreshold() external view returns (uint256);
    function getOwners() external view returns (address[] memory);
    function getTransactionHash(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address refundReceiver,
        uint256 _nonce
    ) external view returns (bytes32);
    function execTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes memory signatures
    ) external payable returns (bool success);
}

/// @notice Full ownership-handoff REHEARSAL against the LIVE testnet deployments, on forks only
///         (nothing is broadcast; the deployer is impersonated with `vm.prank`).
///         It uses the exact HandoffOps code the broadcast scripts use, deploys a throw-away 2-of-3
///         Safe through the canonical factory with placeholder signers, and proves the end state.
///   BASE_SEPOLIA_RPC_URL=… POLYGON_AMOY_RPC_URL=… forge test --match-path 'test/fork/HandoffFork.t.sol' -vv
contract HandoffForkTest is Test {
    address constant SAFE_PROXY_FACTORY = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address constant SAFE_L2_SINGLETON = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address constant FALLBACK_HANDLER = 0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99;

    uint256 baseFork;
    uint256 amoyFork;
    bool enabled;

    function setUp() public {
        string memory b = vm.envOr("BASE_SEPOLIA_RPC_URL", string(""));
        string memory a = vm.envOr("POLYGON_AMOY_RPC_URL", string(""));
        if (bytes(b).length == 0 || bytes(a).length == 0) return;
        enabled = true;
        baseFork = vm.createFork(b);
        amoyFork = vm.createFork(a);
    }

    function test_Fork_Handoff_Rehearsal_BaseSepolia() public {
        if (!enabled) return vm.skip(true);
        vm.selectFork(baseFork);
        _rehearse();
    }

    function test_Fork_Handoff_Rehearsal_PolygonAmoy() public {
        if (!enabled) return vm.skip(true);
        vm.selectFork(amoyFork);
        _rehearse();
    }

    // ------------------------------------------------------------------ helpers

    function _json(string memory key) internal view returns (address) {
        string memory j = vm.readFile(string.concat("../deployments/", vm.toString(block.chainid), ".json"));
        return vm.parseJsonAddress(j, string.concat(".", key));
    }

    function _deploySafe(address[] memory owners, uint256 threshold) internal returns (address safe) {
        require(SAFE_PROXY_FACTORY.code.length > 0 && SAFE_L2_SINGLETON.code.length > 0, "canonical Safe missing");
        bytes memory init = abi.encodeCall(
            ISafeSetup.setup, (owners, threshold, address(0), "", FALLBACK_HANDLER, address(0), 0, payable(address(0)))
        );
        safe = ISafeProxyFactory(SAFE_PROXY_FACTORY).createProxyWithNonce(SAFE_L2_SINGLETON, init, 0);
    }

    function _safeHash(address safe, address to, bytes memory data) internal view returns (bytes32) {
        uint256 n = ISafeFull(safe).nonce();
        return ISafeFull(safe).getTransactionHash(to, 0, data, 0, 0, 0, 0, address(0), address(0), n);
    }

    function _signatures(bytes32 h, uint256[] memory keys) internal pure returns (bytes memory sigs) {
        // Safe requires signatures ordered by ascending signer address.
        for (uint256 i; i < keys.length; ++i) {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(keys[i], h);
            sigs = bytes.concat(sigs, r, s, bytes1(v));
        }
    }

    function _safeExecExpectRevert(address safe, address to, bytes memory data, uint256[] memory keys) internal {
        bytes memory sigs = _signatures(_safeHash(safe, to, data), keys);
        vm.expectRevert();
        ISafeFull(safe).execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sigs);
    }

    function _safeExec(address safe, address to, bytes memory data, uint256[] memory keys) internal returns (bool) {
        bytes memory sigs = _signatures(_safeHash(safe, to, data), keys);
        return ISafeFull(safe).execTransaction(to, 0, data, 0, 0, 0, 0, address(0), payable(address(0)), sigs);
    }

    function _rehearse() internal {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid);
        address deployer = _json("deployer");

        // ---- 3 placeholder signers, sorted ascending (Safe signature ordering), threshold 2
        uint256[3] memory ks = [uint256(0xA11CE), uint256(0xB0B), uint256(0xCA401)];
        address[] memory owners = new address[](3);
        for (uint256 i; i < 3; ++i) {
            owners[i] = vm.addr(ks[i]);
        }
        for (uint256 i; i < 3; ++i) {
            for (uint256 j = i + 1; j < 3; ++j) {
                if (owners[j] < owners[i]) {
                    (owners[i], owners[j]) = (owners[j], owners[i]);
                    (ks[i], ks[j]) = (ks[j], ks[i]);
                }
            }
        }
        address safe = _deploySafe(owners, 2);
        assertEq(ISafeFull(safe).getThreshold(), 2);
        assertEq(ISafeFull(safe).getOwners().length, 3);

        HandoffAddrs memory a = HandoffAddrs({
            asc: _json("ASC"),
            dex: _json("DEX"),
            staking: _json("Staking"),
            pool: _json("TokenPool"),
            messenger: _json("Messenger"),
            timelock: TimelockController(payable(_json("Timelock"))),
            governor: _json("Governor"),
            safe: safe,
            registry: c.tokenAdminRegistry
        });
        TimelockController tl = a.timelock;
        uint256 delay = tl.getMinDelay();
        assertEq(delay, 2 days);

        // ---- precondition: the deployer holds every role today
        assertEq(IOwnable2Step(a.asc).owner(), deployer);
        assertEq(IOwnable2Step(a.pool).owner(), deployer);
        assertEq(IAscendTokenAdmin(a.asc).getCCIPAdmin(), deployer);
        (address adminBefore,,) = ITokenAdminRegistryAdmin(a.registry).getTokenConfig(a.asc);
        assertEq(adminBefore, deployer);

        // ---- step 2: HandoffStart (as deployer)
        vm.startPrank(deployer);
        HandoffOps.start(a, true);
        vm.stopPrank();
        assertTrue(IAscendTokenAdmin(a.asc).mintersLocked());
        assertTrue(IMessengerAdmin(a.messenger).peersLocked());
        assertEq(IOwnable2Step(a.asc).owner(), deployer, "ownership is 2-step: still deployer until accepted");
        assertEq(IOwnable2Step(a.asc).pendingOwner(), address(tl));
        assertEq(IAscendTokenAdmin(a.asc).getCCIPAdmin(), address(tl));

        // ---- the batch cannot run before the delay
        (address[] memory t, uint256[] memory v, bytes[] memory p) = HandoffOps.batch(a);
        vm.expectRevert();
        tl.executeBatch(t, v, p, bytes32(0), HandoffBatch.SALT);

        // ---- step 3/4: wait, then HandoffFinish (executor is open, but deployer also renounces)
        vm.warp(block.timestamp + delay + 1);
        vm.startPrank(deployer);
        HandoffOps.finish(a, deployer);
        vm.stopPrank();
        HandoffOps.verify(a, deployer, true);

        _deployerIsPowerless(a, deployer, delay);
        _safeDrivesTimelock(a, safe, ks, delay);

        console2.log("rehearsal OK on chain", block.chainid);
        console2.log("  safe (placeholder signers)", safe);
    }

    function _deployerIsPowerless(HandoffAddrs memory a, address deployer, uint256 delay) internal {
        TimelockController tl = a.timelock;
        vm.startPrank(deployer);
        vm.expectRevert();
        AscendDEX(a.dex).setFeeParams(2_500, 1_000);
        vm.expectRevert();
        IAscendTokenAdmin(a.asc).setCCIPAdmin(deployer);
        vm.expectRevert();
        tl.schedule(a.dex, 0, abi.encodeCall(AscendDEX.setFeeParams, (2_500, 1_000)), bytes32(0), bytes32("x"), delay);
        bytes32 proposerRole = tl.PROPOSER_ROLE();
        vm.expectRevert();
        tl.grantRole(proposerRole, deployer);
        vm.stopPrank();

    }

    function _safeDrivesTimelock(HandoffAddrs memory a, address safe, uint256[3] memory ks, uint256 delay) internal {
        TimelockController tl = a.timelock;
        // ---- the Safe (2-of-3) drives a parameter change through the timelock
        bytes memory change = abi.encodeCall(AscendDEX.setFeeParams, (2_500, 1_000));
        bytes memory schedule = abi.encodeCall(tl.schedule, (a.dex, 0, change, bytes32(0), bytes32("rehearsal"), delay));

        uint256[] memory one = new uint256[](1);
        one[0] = ks[0];
        _safeExecExpectRevert(safe, address(tl), schedule, one); // 1 signature < threshold 2 (GS020)

        uint256[] memory two = new uint256[](2);
        two[0] = ks[0];
        two[1] = ks[1];
        assertTrue(_safeExec(safe, address(tl), schedule, two));
        bytes32 id = tl.hashOperation(a.dex, 0, change, bytes32(0), bytes32("rehearsal"));
        assertTrue(tl.isOperationPending(id));

        vm.expectRevert(); // too early
        tl.execute(a.dex, 0, change, bytes32(0), bytes32("rehearsal"));
        vm.warp(block.timestamp + delay + 1);
        tl.execute(a.dex, 0, change, bytes32(0), bytes32("rehearsal")); // anyone can execute
        assertEq(AscendDEX(a.dex).defaultFeePips(), 2_500);
        assertEq(AscendDEX(a.dex).protocolShareBps(), 1_000);

        // ---- the Safe can also cancel a bad proposal
        bytes memory bad = abi.encodeCall(AscendDEX.setFeeParams, (10_000, 5_000));
        bytes memory scheduleBad = abi.encodeCall(tl.schedule, (a.dex, 0, bad, bytes32(0), bytes32("bad"), delay));
        assertTrue(_safeExec(safe, address(tl), scheduleBad, two));
        bytes32 badId = tl.hashOperation(a.dex, 0, bad, bytes32(0), bytes32("bad"));
        assertTrue(tl.isOperationPending(badId));
        bytes memory cancel = abi.encodeCall(tl.cancel, (badId));
        assertTrue(_safeExec(safe, address(tl), cancel, two));
        assertFalse(tl.isOperationPending(badId));

    }
}
