// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AscendVault} from "../../src/vault/AscendVault.sol";
import {IAaveV3Pool} from "../../src/interfaces/IAaveV3Pool.sol";
import {IPriceOracle} from "../../src/oracle/IPriceOracle.sol";
import {PriceFeedConsumer} from "../../src/oracle/PriceFeedConsumer.sol";
import {CrossRatePriceFeedConsumer} from "../../src/oracle/CrossRatePriceFeedConsumer.sol";
import {NetworkConfig} from "../../script/NetworkConfig.sol";

interface IAaveFaucet {
    function mint(address token, address to, uint256 amount) external returns (uint256);
}

/// @notice Fork tests against LIVE testnet contracts (skipped without RPC env vars):
///   - AscendVault supplying Aave's test USDC to the real Aave v3 Pool on Base Sepolia
///   - Derived POL/USD from live Chainlink LINK/USD and LINK/POL feeds on Polygon Amoy
contract LiveIntegrationsForkTest is Test {
    address constant AAVE_FAUCET_BASE_SEPOLIA = 0xD9145b5F45Ad4519c7ACcD6E0A4A82e83bB8A6Dc;

    function test_Fork_Vault_RealAaveV3_BaseSepolia() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        NetworkConfig.Config memory c = NetworkConfig.get(84532);
        AscendVault v = new AscendVault(
            IERC20(c.vaultAsset), "v", "v", IPriceOracle(address(0)), 0, IAaveV3Pool(c.aavePool), IERC20(c.aaveAToken)
        );
        address alice = makeAddr("alice");
        IAaveFaucet(AAVE_FAUCET_BASE_SEPOLIA).mint(c.vaultAsset, alice, 500e6);
        vm.startPrank(alice);
        IERC20(c.vaultAsset).approve(address(v), type(uint256).max);
        v.deposit(500e6, alice);
        assertApproxEqAbs(v.suppliedAssets(), 500e6, 3); // Aave ray-math rounding
        vm.warp(block.timestamp + 30 days); // let the market accrue whatever it accrues
        uint256 out = v.redeem(v.balanceOf(alice), alice, alice);
        vm.stopPrank();
        assertGe(out + 3, 500e6);
        emit log_named_uint("redeemed after 30d (USDC units)", out);
    }

    function test_Fork_DerivedPolUsd_Amoy() public {
        string memory rpc = vm.envOr("POLYGON_AMOY_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        NetworkConfig.Config memory c = NetworkConfig.get(80002);
        CrossRatePriceFeedConsumer o = new CrossRatePriceFeedConsumer(
            new PriceFeedConsumer(c.linkUsdFeed, c.linkUsdMaxAge, address(0), 0),
            new PriceFeedConsumer(c.linkNativeFeed, c.linkNativeMaxAge, address(0), 0),
            "POL / USD"
        );
        (uint256 p,) = o.getPrice();
        emit log_named_decimal_uint("POL/USD", p, 18);
        assertGt(p, 0.001e18);
        assertLt(p, 100e18);
    }
}
