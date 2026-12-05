// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {CCIPLocalSimulator} from "@chainlink/local/src/ccip/CCIPLocalSimulator.sol";
import {IRouterClient} from "@chainlink/contracts-ccip/contracts/interfaces/IRouterClient.sol";
import {MockCCIPRouter} from "@chainlink/contracts-ccip/contracts/test/mocks/MockRouter.sol";
import {Client} from "@chainlink/contracts-ccip/contracts/libraries/Client.sol";
import {AscendVault} from "../src/vault/AscendVault.sol";
import {IAaveV3Pool} from "../src/interfaces/IAaveV3Pool.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AscendMessenger} from "../src/ccip/AscendMessenger.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

/// @dev CCIPLocalSimulator uses one router + one chain selector, so "Base" and "Polygon" are two
///      messenger/vault pairs on the same simulated chain. Peer checks still exercise the logic.
contract AscendMessengerTest is Test {
    CCIPLocalSimulator sim;
    MockCCIPRouter router;
    uint64 selector;

    MockUSDC usdc;
    AscendVault vaultA;
    AscendVault vaultB;
    AscendMessenger msgA; // "Base"
    AscendMessenger msgB; // "Polygon"

    address admin = makeAddr("admin");
    address alice = makeAddr("alice");

    function setUp() public {
        vm.warp(1_700_000_000);
        sim = new CCIPLocalSimulator();
        (uint64 sel, IRouterClient src,,,,,) = sim.configuration();
        selector = sel;
        router = MockCCIPRouter(address(src));

        usdc = new MockUSDC();
        vaultA = new AscendVault(
            usdc, "A", "A", PriceFeedConsumer(address(0)), 0, IAaveV3Pool(address(0)), IERC20(address(0))
        );
        vaultB = new AscendVault(
            usdc, "B", "B", PriceFeedConsumer(address(0)), 0, IAaveV3Pool(address(0)), IERC20(address(0))
        );
        msgA = new AscendMessenger(address(router), vaultA, selector, admin);
        msgB = new AscendMessenger(address(router), vaultB, selector, admin);
        vm.startPrank(admin);
        msgA.setPeer(selector, address(msgB));
        msgB.setPeer(selector, address(msgA));
        vm.stopPrank();

        usdc.mint(alice, 1000e6);
        vm.deal(alice, 10 ether);
        vm.startPrank(alice);
        usdc.approve(address(vaultA), type(uint256).max);
        vaultA.deposit(400e6, alice);
        vm.stopPrank();
    }

    function test_SyncPositionMirrorsToPeer() public {
        vm.prank(alice);
        bytes32 id = msgA.syncPosition(selector);
        (uint256 shares, uint256 assets, uint64 ts, bytes32 mid) = msgB.remotePositions(alice, selector);
        assertEq(shares, vaultA.balanceOf(alice));
        assertEq(assets, vaultA.convertToAssets(shares));
        assertEq(ts, block.timestamp);
        assertEq(mid, id);
        // no funds moved
        assertEq(usdc.balanceOf(address(msgA)), 0);
        assertEq(usdc.balanceOf(address(msgB)), 0);
        assertEq(address(msgA).balance, 0);
    }

    function test_FeeChargedAndExcessRefunded() public {
        router.setFee(0.01 ether);
        assertEq(msgA.quoteSync(selector, alice), 0.01 ether);
        uint256 before = alice.balance;
        vm.prank(alice);
        msgA.syncPosition{value: 1 ether}(selector);
        assertEq(before - alice.balance, 0.01 ether);
        assertEq(address(msgA).balance, 0);
    }

    function test_RevertWhen_InsufficientFee() public {
        router.setFee(0.01 ether);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(AscendMessenger.InsufficientFee.selector, 0.01 ether, 0.001 ether));
        msgA.syncPosition{value: 0.001 ether}(selector);
    }

    function test_RevertWhen_PeerNotSet() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(AscendMessenger.PeerNotSet.selector, uint64(1)));
        msgA.syncPosition(1);
    }

    function test_RevertWhen_UntrustedSender() public {
        // An attacker messenger that msgB doesn't trust tries to spoof a position.
        AscendMessenger rogue = new AscendMessenger(address(router), vaultA, selector, address(this));
        rogue.setPeer(selector, address(msgB));
        vm.prank(alice);
        vm.expectRevert(); // router bubbles ReceiverError(UntrustedSender)
        rogue.syncPosition(selector);
    }

    function test_RevertWhen_NotRouter() public {
        Client.Any2EVMMessage memory m;
        vm.expectRevert();
        msgB.ccipReceive(m);
    }

    function test_RevertWhen_TokensAttached() public {
        Client.EVMTokenAmount[] memory toks = new Client.EVMTokenAmount[](1);
        toks[0] = Client.EVMTokenAmount({token: address(usdc), amount: 1});
        Client.Any2EVMMessage memory m = Client.Any2EVMMessage({
            messageId: bytes32("x"),
            sourceChainSelector: selector,
            sender: abi.encode(address(msgA)),
            data: abi.encode(uint8(1), alice, uint256(1), uint256(1), uint64(block.timestamp)),
            destTokenAmounts: toks
        });
        vm.prank(address(router));
        vm.expectRevert(AscendMessenger.TokensNotAccepted.selector);
        msgB.ccipReceive(m);
    }

    function test_StaleSnapshotIgnored() public {
        vm.prank(alice);
        msgA.syncPosition(selector);
        (,, uint64 tsNew,) = msgB.remotePositions(alice, selector);

        Client.Any2EVMMessage memory m = Client.Any2EVMMessage({
            messageId: bytes32("old"),
            sourceChainSelector: selector,
            sender: abi.encode(address(msgA)),
            data: abi.encode(uint8(1), alice, uint256(999), uint256(999), tsNew - 1),
            destTokenAmounts: new Client.EVMTokenAmount[](0)
        });
        vm.prank(address(router));
        msgB.ccipReceive(m);
        (uint256 shares,, uint64 ts,) = msgB.remotePositions(alice, selector);
        assertEq(ts, tsNew);
        assertEq(shares, vaultA.balanceOf(alice));
    }

    function test_RevertWhen_BadPayloadVersion() public {
        Client.Any2EVMMessage memory m = Client.Any2EVMMessage({
            messageId: bytes32("v"),
            sourceChainSelector: selector,
            sender: abi.encode(address(msgA)),
            data: abi.encode(uint8(2), alice, uint256(1), uint256(1), uint64(block.timestamp)),
            destTokenAmounts: new Client.EVMTokenAmount[](0)
        });
        vm.prank(address(router));
        vm.expectRevert(abi.encodeWithSelector(AscendMessenger.UnsupportedPayloadVersion.selector, uint8(2)));
        msgB.ccipReceive(m);
    }

    function test_OnlyOwnerSetsPeers_AndLockIsPermanent() public {
        vm.prank(alice);
        vm.expectRevert();
        msgA.setPeer(selector, alice);

        vm.startPrank(admin);
        msgA.lockPeers();
        vm.expectRevert(AscendMessenger.PeersAreLocked.selector);
        msgA.setPeer(selector, alice);
        vm.stopPrank();
    }

    function test_RejectsDirectNativeTransfers() public {
        vm.prank(alice);
        (bool ok,) = address(msgA).call{value: 1 ether}("");
        assertFalse(ok);
    }

    function test_SupportsCcipReceiverInterface() public view {
        assertTrue(msgA.supportsInterface(0x85572ffb)); // IAny2EVMMessageReceiver
    }
}
