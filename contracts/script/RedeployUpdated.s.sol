// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";
import {IPriceOracle} from "../src/oracle/IPriceOracle.sol";
import {CrossRatePriceFeedConsumer} from "../src/oracle/CrossRatePriceFeedConsumer.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

/// @notice Redeploys the contracts updated in PR #14 (AscendStaking, AscendDEX, and
///         CrossRatePriceFeedConsumer on Polygon Amoy) on testnets, keeping the deployer as owner
///         and replicating all tiers, price feeds (including Base VaultAsset), and reward tokens.
contract RedeployUpdated is Script {
    function run() external returns (address newStaking, address newDex, address newNativeOracle) {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid); // reverts off-testnet
        string memory j = vm.readFile(string.concat("../deployments/", vm.toString(block.chainid), ".json"));
        address asc = vm.parseJsonAddress(j, ".ASC");
        address usdcOracle = vm.parseJsonAddress(j, ".UsdcUsdOracle");
        address oldNativeOracle = vm.parseJsonAddress(j, ".NativeUsdOracle");

        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();

        // 1. CrossRatePriceFeedConsumer (Amoy only; reuses existing validated PriceFeedConsumer legs)
        if (c.linkNativeFeed != address(0)) {
            CrossRatePriceFeedConsumer oldCr = CrossRatePriceFeedConsumer(oldNativeOracle);
            CrossRatePriceFeedConsumer cr = new CrossRatePriceFeedConsumer(
                oldCr.baseUsd(), oldCr.basePerToken(), "POL / USD (derived: LINK/USD / LINK/POL)"
            );
            newNativeOracle = address(cr);
        } else {
            newNativeOracle = oldNativeOracle;
        }

        // 2. AscendStaking (M-4, L-1, L-2)
        AscendStaking staking = new AscendStaking(IERC20(asc), deployer);
        newStaking = address(staking);

        // 3. AscendDEX (L-2, L-6; immutable staking -> new AscendStaking)
        address timelock = vm.parseJsonAddress(j, ".Timelock");
        AscendDEX dex = new AscendDEX(IAscendStaking(newStaking), timelock, deployer);
        newDex = address(dex);

        // 4. Configure DEX price feeds
        if (c.usdcUsdFeed != address(0)) {
            dex.setPriceFeed(c.usdc, IPriceOracle(usdcOracle));
            dex.setPriceFeed(c.wrappedNative, IPriceOracle(newNativeOracle));
            if (c.vaultAsset != address(0) && c.vaultAsset != c.usdc) {
                dex.setPriceFeed(c.vaultAsset, IPriceOracle(usdcOracle));
            }
        }

        // 5. Configure DEX fee-discount tiers
        AscendDEX.Tier[] memory tiers = new AscendDEX.Tier[](3);
        tiers[0] = AscendDEX.Tier({minStake: 1_000e18, discountBps: 1_000});
        tiers[1] = AscendDEX.Tier({minStake: 10_000e18, discountBps: 2_500});
        tiers[2] = AscendDEX.Tier({minStake: 100_000e18, discountBps: 5_000});
        dex.setTiers(tiers);

        // 6. Register staking reward tokens
        address[3] memory rt = [c.usdc, c.wrappedNative, asc];
        for (uint256 i; i < 3; i++) {
            if (rt[i] != address(0)) staking.addRewardToken(rt[i]);
        }

        vm.stopBroadcast();

        console2.log("CHAIN_ID", block.chainid);
        console2.log("NEW_STAKING", newStaking);
        console2.log("NEW_DEX", newDex);
        console2.log("NEW_NATIVE_ORACLE", newNativeOracle);
    }
}
