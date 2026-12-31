// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {TokenPool} from "@chainlink/contracts-ccip/contracts/pools/TokenPool.sol";
import {RateLimiter} from "@chainlink/contracts-ccip/contracts/libraries/RateLimiter.sol";
import {NetworkConfig} from "../../script/NetworkConfig.sol";
import {AscendToken} from "../../src/token/AscendToken.sol";
import {AscendMessenger} from "../../src/ccip/AscendMessenger.sol";
import {AscendDEX} from "../../src/dex/AscendDEX.sol";
import {AscendStaking} from "../../src/staking/AscendStaking.sol";

interface IRegistryView {
    function getPool(address token) external view returns (address);
}

/// @notice READ-ONLY verification of the LIVE testnet configuration (CCIP lane, rate limits, peers, supply
///         conservation, oracle wiring). Complements the unit tests: these assert what is actually deployed.
///   BASE_SEPOLIA_RPC_URL=… POLYGON_AMOY_RPC_URL=… forge test --match-path 'test/fork/LiveConfigFork.t.sol' -vv
contract LiveConfigForkTest is Test {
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

    function _addr(uint256 chainId, string memory key) internal view returns (address) {
        string memory j = vm.readFile(string.concat("../deployments/", vm.toString(chainId), ".json"));
        return vm.parseJsonAddress(j, string.concat(".", key));
    }

    function _checkChain(uint256 chainId, uint256 remoteId) internal view returns (uint256 supply) {
        NetworkConfig.Config memory c = NetworkConfig.get(chainId);
        AscendToken asc = AscendToken(_addr(chainId, "ASC"));
        TokenPool pool = TokenPool(_addr(chainId, "TokenPool"));
        AscendMessenger msgr = AscendMessenger(payable(_addr(chainId, "Messenger")));
        address remotePool = _addr(remoteId, "TokenPool");
        address remoteAsc = _addr(remoteId, "ASC");

        // --- registry + pool wiring
        assertEq(IRegistryView(c.tokenAdminRegistry).getPool(address(asc)), address(pool), "registry pool");
        assertEq(address(pool.getToken()), address(asc), "pool token");
        {
            (address poolRouter, address rla, address fa) = pool.getDynamicConfig();
            assertEq(poolRouter, c.ccipRouter, "pool router");
            assertEq(rla, address(0), "no rate-limit admin");
            assertEq(fa, address(0), "no fee admin");
        }
        assertEq(pool.getRmnProxy(), c.rmnProxy, "pool rmn");
        assertEq(address(pool.getAdvancedPoolHooks()), address(0), "no pool hooks");
        assertTrue(asc.isMinter(address(pool)), "pool is minter");

        // --- lane to the other chain
        assertTrue(pool.isSupportedChain(c.remoteChainSelector), "lane supported");
        bytes[] memory rp = pool.getRemotePools(c.remoteChainSelector);
        assertEq(rp.length, 1, "exactly one remote pool");
        assertEq(abi.decode(rp[0], (address)), remotePool, "remote pool");
        assertEq(abi.decode(pool.getRemoteToken(c.remoteChainSelector), (address)), remoteAsc, "remote token");

        // --- rate limits enabled both ways and bounded (<=100k bucket, <=~100k/day refill)
        (RateLimiter.TokenBucket memory o, RateLimiter.TokenBucket memory i) =
            pool.getCurrentRateLimiterState(c.remoteChainSelector, false);
        assertTrue(o.isEnabled && i.isEnabled, "rate limits enabled");
        assertLe(o.capacity, 100_000e18);
        assertLe(i.capacity, 100_000e18);
        assertLe(o.rate, 1_157_407_407_407_407_407);
        assertLe(i.rate, 1_157_407_407_407_407_407);
        assertGt(o.capacity, 0);
        assertGt(o.rate, 0);

        // --- messenger peers mirror each other
        assertEq(msgr.peers(c.remoteChainSelector), _addr(remoteId, "Messenger"), "messenger peer");

        // --- DEX / staking sanity
        AscendDEX dex = AscendDEX(_addr(chainId, "DEX"));
        assertLe(dex.defaultFeePips(), dex.MAX_FEE_PIPS());
        assertLe(dex.protocolShareBps(), dex.MAX_PROTOCOL_SHARE_BPS());
        assertEq(address(dex.staking()), _addr(chainId, "Staking"), "dex staking");
        assertEq(address(dex.priceFeeds(c.usdc)), _addr(chainId, "UsdcUsdOracle"), "usdc feed");
        assertEq(address(dex.priceFeeds(c.wrappedNative)), _addr(chainId, "NativeUsdOracle"), "native feed");
        assertEq(address(AscendStaking(_addr(chainId, "Staking")).stakingToken()), address(asc), "staking token");

        supply = asc.totalSupply();
    }

    /// @dev Burn & mint conserves supply: Base supply + Amoy supply == the single initial mint.
    function test_Fork_Live_LaneConfigAndSupplyConservation() public {
        if (!enabled) return vm.skip(true);
        vm.selectFork(baseFork);
        uint256 sBase = _checkChain(84532, 80002);
        vm.selectFork(amoyFork);
        uint256 sAmoy = _checkChain(80002, 84532);
        assertEq(sBase + sAmoy, 10_000_000e18, "total ASC across chains == initial mint");
    }
}
