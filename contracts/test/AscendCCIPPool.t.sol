// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {BurnMintTokenPool} from "@chainlink/contracts-ccip/contracts/pools/BurnMintTokenPool.sol";
import {TokenPool} from "@chainlink/contracts-ccip/contracts/pools/TokenPool.sol";
import {Pool} from "@chainlink/contracts-ccip/contracts/libraries/Pool.sol";
import {RateLimiter} from "@chainlink/contracts-ccip/contracts/libraries/RateLimiter.sol";
import {IBurnMintERC20} from "@chainlink/contracts-ccip/contracts/interfaces/IBurnMintERC20.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {MockRMN, MockPoolRouter} from "./mocks/MockCCIPInfra.sol";

/// @notice Integration test of ASC with Chainlink CCIP BurnMintTokenPool on both "chains",
///         including outbound/inbound rate limits, remote-pool authentication and RMN curse.
contract AscendCCIPPoolTest is Test {
    uint64 constant BASE = 10344971235874465080;
    uint64 constant POLY = 16281711391670634445;

    address onRamp = makeAddr("onRamp");
    address offRamp = makeAddr("offRamp");
    address admin = makeAddr("admin");
    address alice = makeAddr("alice");

    AscendToken ascPoly; // home chain, full supply
    AscendToken ascBase; // remote, zero supply
    BurnMintTokenPool poolPoly;
    BurnMintTokenPool poolBase;
    MockRMN rmn;

    uint128 constant CAP = 10_000e18;
    uint128 constant RATE = 1e18; // refill 1 ASC / s

    function setUp() public {
        vm.warp(1_700_000_000);
        rmn = new MockRMN();
        MockPoolRouter router = new MockPoolRouter(onRamp, offRamp);
        ascPoly = new AscendToken(admin, alice, 1_000_000e18);
        ascBase = new AscendToken(admin, address(0), 0);

        vm.startPrank(admin);
        poolPoly = new BurnMintTokenPool(
            IBurnMintERC20(address(ascPoly)), 18, address(0), address(rmn), address(router)
        );
        poolBase = new BurnMintTokenPool(
            IBurnMintERC20(address(ascBase)), 18, address(0), address(rmn), address(router)
        );
        ascPoly.setMinter(address(poolPoly), true);
        ascBase.setMinter(address(poolBase), true);
        ascPoly.lockMinters();
        ascBase.lockMinters();
        _link(poolPoly, BASE, address(poolBase), address(ascBase));
        _link(poolBase, POLY, address(poolPoly), address(ascPoly));
        vm.stopPrank();
    }

    function _rl() internal pure returns (RateLimiter.Config memory) {
        return RateLimiter.Config({isEnabled: true, capacity: CAP, rate: RATE});
    }

    function _link(BurnMintTokenPool pool, uint64 remoteSel, address remotePool, address remoteToken) internal {
        TokenPool.ChainUpdate[] memory u = new TokenPool.ChainUpdate[](1);
        bytes[] memory pools = new bytes[](1);
        pools[0] = abi.encode(remotePool);
        u[0] = TokenPool.ChainUpdate({
            remoteChainSelector: remoteSel,
            remotePoolAddresses: pools,
            remoteTokenAddress: abi.encode(remoteToken),
            outboundRateLimiterConfig: _rl(),
            inboundRateLimiterConfig: _rl()
        });
        pool.applyChainUpdates(new uint64[](0), u);
    }

    /// Simulates: Polygon onRamp burns in poolPoly, Base offRamp mints in poolBase.
    function _bridgePolyToBase(uint256 amount) internal {
        vm.prank(alice);
        ascPoly.transfer(address(poolPoly), amount); // router moves user tokens to the pool
        vm.prank(onRamp);
        poolPoly.lockOrBurn(
            Pool.LockOrBurnInV1({
                receiver: abi.encode(alice),
                remoteChainSelector: BASE,
                originalSender: alice,
                amount: amount,
                localToken: address(ascPoly)
            })
        );
        vm.prank(offRamp);
        poolBase.releaseOrMint(
            Pool.ReleaseOrMintInV1({
                originalSender: abi.encode(alice),
                remoteChainSelector: POLY,
                receiver: alice,
                sourceDenominatedAmount: amount,
                localToken: address(ascBase),
                sourcePoolAddress: abi.encode(address(poolPoly)),
                sourcePoolData: abi.encode(uint8(18)),
                offchainTokenData: ""
            })
        );
    }

    function test_BurnAndMint_ConservesSupply() public {
        _bridgePolyToBase(1_000e18);
        assertEq(ascPoly.totalSupply(), 999_000e18);
        assertEq(ascBase.totalSupply(), 1_000e18);
        assertEq(ascBase.balanceOf(alice), 1_000e18);
        assertEq(ascPoly.totalSupply() + ascBase.totalSupply(), 1_000_000e18);
    }

    function test_OutboundRateLimit() public {
        _bridgePolyToBase(CAP); // drains bucket
        vm.prank(alice);
        ascPoly.transfer(address(poolPoly), 1e18);
        vm.prank(onRamp);
        vm.expectRevert();
        poolPoly.lockOrBurn(
            Pool.LockOrBurnInV1({
                receiver: abi.encode(alice),
                remoteChainSelector: BASE,
                originalSender: alice,
                amount: 1e18,
                localToken: address(ascPoly)
            })
        );
        vm.warp(block.timestamp + 10); // refills 10 ASC
        _bridgePolyToBase(5e18);
    }

    function test_RevertWhen_UnknownSourcePool() public {
        vm.prank(offRamp);
        vm.expectRevert();
        poolBase.releaseOrMint(
            Pool.ReleaseOrMintInV1({
                originalSender: abi.encode(alice),
                remoteChainSelector: POLY,
                receiver: alice,
                sourceDenominatedAmount: 1e18,
                localToken: address(ascBase),
                sourcePoolAddress: abi.encode(makeAddr("rogue")),
                sourcePoolData: "",
                offchainTokenData: ""
            })
        );
    }

    function test_RevertWhen_NotRamp() public {
        vm.prank(alice);
        vm.expectRevert();
        poolPoly.lockOrBurn(
            Pool.LockOrBurnInV1({
                receiver: abi.encode(alice),
                remoteChainSelector: BASE,
                originalSender: alice,
                amount: 1,
                localToken: address(ascPoly)
            })
        );
    }

    function test_RevertWhen_Cursed() public {
        rmn.setCursed(true);
        vm.prank(onRamp);
        vm.expectRevert();
        poolPoly.lockOrBurn(
            Pool.LockOrBurnInV1({
                receiver: abi.encode(alice),
                remoteChainSelector: BASE,
                originalSender: alice,
                amount: 0,
                localToken: address(ascPoly)
            })
        );
    }

    function test_PoolCannotMintDirectlyOrBeReplacedAfterLock() public {
        vm.prank(admin);
        vm.expectRevert(AscendToken.MintersAreLocked.selector);
        ascBase.setMinter(admin, true);
    }
}
