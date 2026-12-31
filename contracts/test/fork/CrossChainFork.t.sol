// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IRouterClient} from "@chainlink/contracts-ccip/contracts/interfaces/IRouterClient.sol";
import {Client} from "@chainlink/contracts-ccip/contracts/libraries/Client.sol";
import {Pool} from "@chainlink/contracts-ccip/contracts/libraries/Pool.sol";
import {TokenPool} from "@chainlink/contracts-ccip/contracts/pools/TokenPool.sol";
import {RateLimiter} from "@chainlink/contracts-ccip/contracts/libraries/RateLimiter.sol";
import {DeployAscend} from "../../script/Deploy.s.sol";
import {NetworkConfig} from "../../script/NetworkConfig.sol";
import {PriceFeedConsumer} from "../../src/oracle/PriceFeedConsumer.sol";

interface IRouterOffRamps {
    struct OffRamp {
        uint64 sourceChainSelector;
        address offRamp;
    }

    function getOffRamps() external view returns (OffRamp[] memory);
}

interface ITokenAdminRegistryView {
    function getPool(address token) external view returns (address);
}

/// @notice Fork tests against live testnet state (read-only; nothing is broadcast).
///         Skipped unless BASE_SEPOLIA_RPC_URL and POLYGON_AMOY_RPC_URL are set.
///   BASE_SEPOLIA_RPC_URL=https://sepolia.base.org POLYGON_AMOY_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com \
///   forge test --match-path 'test/fork/*'
contract CrossChainForkTest is Test {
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

    function _rl() internal pure returns (RateLimiter.Config memory) {
        return RateLimiter.Config({isEnabled: true, capacity: 100_000e18, rate: 1e18});
    }

    function _link(DeployAscend.Deployed memory local, uint64 remoteSel, address remotePool, address remoteToken)
        internal
    {
        bytes[] memory pools = new bytes[](1);
        pools[0] = abi.encode(remotePool);
        TokenPool.ChainUpdate[] memory u = new TokenPool.ChainUpdate[](1);
        u[0] = TokenPool.ChainUpdate(remoteSel, pools, abi.encode(remoteToken), _rl(), _rl());
        vm.prank(local.asc.owner());
        local.pool.applyChainUpdates(new uint64[](0), u);
    }

    /// @dev Live offRamp registered on the destination router for `sourceSel` (last = newest).
    function _offRampFor(address router, uint64 sourceSel) internal view returns (address o) {
        IRouterOffRamps.OffRamp[] memory all = IRouterOffRamps(router).getOffRamps();
        for (uint256 i; i < all.length; i++) {
            if (all[i].sourceChainSelector == sourceSel) o = all[i].offRamp;
        }
        require(o != address(0), "no offRamp");
    }

    function test_Fork_LiveFeedsHealthy() public {
        if (!enabled) return vm.skip(true);
        uint256[2] memory forks = [baseFork, amoyFork];
        for (uint256 i; i < 2; i++) {
            vm.selectFork(forks[i]);
            NetworkConfig.Config memory c = NetworkConfig.get(block.chainid);
            PriceFeedConsumer usdc = new PriceFeedConsumer(c.usdcUsdFeed, c.usdcUsdMaxAge, address(0), 0);
            (uint256 p,) = usdc.getPrice();
            assertApproxEqRel(p, 1e18, 0.05e18, "USDC/USD off peg?");
            PriceFeedConsumer eth = new PriceFeedConsumer(c.ethUsdFeed, c.ethUsdMaxAge, address(0), 0);
            (bool ok, uint256 pe,) = eth.tryGetPrice();
            if (ok) assertGt(pe, 100e18);
        }
    }

    /// Full ASC lane: deploy on both forks, register pools in the live TokenAdminRegistry, burn on
    /// Amoy through the LIVE router/onRamp, then mint on Base as the live offRamp would.
    function test_Fork_ASC_AmoyToBase_BurnMint() public {
        if (!enabled) return vm.skip(true);

        vm.selectFork(baseFork);
        DeployAscend.Deployed memory onBase = new DeployAscend().run();
        NetworkConfig.Config memory cb = NetworkConfig.get(block.chainid);
        assertEq(ITokenAdminRegistryView(cb.tokenAdminRegistry).getPool(address(onBase.asc)), address(onBase.pool));

        vm.selectFork(amoyFork);
        DeployAscend.Deployed memory onAmoy = new DeployAscend().run();
        NetworkConfig.Config memory ca = NetworkConfig.get(block.chainid);
        assertEq(ITokenAdminRegistryView(ca.tokenAdminRegistry).getPool(address(onAmoy.asc)), address(onAmoy.pool));
        _link(onAmoy, cb.chainSelector, address(onBase.pool), address(onBase.asc));

        address holder = onAmoy.asc.owner();
        address alice = makeAddr("alice");
        uint256 amount = 1_000e18;
        Client.EVMTokenAmount[] memory ta = new Client.EVMTokenAmount[](1);
        ta[0] = Client.EVMTokenAmount({token: address(onAmoy.asc), amount: amount});
        Client.EVM2AnyMessage memory m = Client.EVM2AnyMessage({
            receiver: abi.encode(alice),
            data: "",
            tokenAmounts: ta,
            feeToken: address(0), // pay in native POL
            extraArgs: Client._argsToBytes(Client.GenericExtraArgsV2({gasLimit: 0, allowOutOfOrderExecution: true}))
        });
        IRouterClient router = IRouterClient(ca.ccipRouter);
        uint256 fee = router.getFee(cb.chainSelector, m);
        vm.deal(holder, fee + 1 ether);
        uint256 supplyBefore = onAmoy.asc.totalSupply();
        vm.startPrank(holder);
        onAmoy.asc.approve(address(router), amount);
        router.ccipSend{value: fee}(cb.chainSelector, m);
        vm.stopPrank();
        assertEq(onAmoy.asc.totalSupply(), supplyBefore - amount, "burned on Amoy");

        // Destination side on Base
        vm.selectFork(baseFork);
        _link(onBase, ca.chainSelector, address(onAmoy.pool), address(onAmoy.asc));
        vm.prank(_offRampFor(cb.ccipRouter, ca.chainSelector));
        onBase.pool
            .releaseOrMint(
                Pool.ReleaseOrMintInV1({
                    originalSender: abi.encode(holder),
                    remoteChainSelector: ca.chainSelector,
                    receiver: alice,
                    sourceDenominatedAmount: amount,
                    localToken: address(onBase.asc),
                    sourcePoolAddress: abi.encode(address(onAmoy.pool)),
                    sourcePoolData: abi.encode(uint8(18)),
                    offchainTokenData: ""
                })
            );
        assertEq(onBase.asc.balanceOf(alice), amount, "minted on Base");
    }
}
