// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {BurnMintTokenPool} from "@chainlink/contracts-ccip/contracts/pools/BurnMintTokenPool.sol";
import {TokenPool} from "@chainlink/contracts-ccip/contracts/pools/TokenPool.sol";
import {RateLimiter} from "@chainlink/contracts-ccip/contracts/libraries/RateLimiter.sol";
import {IBurnMintERC20} from "@chainlink/contracts/src/v0.8/shared/token/ERC20/IBurnMintERC20.sol";
import {AscendToken} from "../src/token/AscendToken.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendDEX, IAscendStaking} from "../src/dex/AscendDEX.sol";
import {AscendVault} from "../src/vault/AscendVault.sol";
import {AscendMessenger} from "../src/ccip/AscendMessenger.sol";
import {AscendGovernor} from "../src/governance/AscendGovernor.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";
import {IPriceOracle} from "../src/oracle/IPriceOracle.sol";
import {CrossRatePriceFeedConsumer} from "../src/oracle/CrossRatePriceFeedConsumer.sol";
import {IAaveV3Pool} from "../src/interfaces/IAaveV3Pool.sol";
import {MockAaveV3Pool} from "../src/mocks/MockAaveV3Pool.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

interface IRegistryModuleOwnerCustom {
    function registerAdminViaGetCCIPAdmin(address token) external;
}

interface ITokenAdminRegistry {
    function acceptAdminRole(address localToken) external;
    function setPool(address localToken, address pool) external;
    function getPool(address token) external view returns (address);
}

/// @notice Step 1 (run once per chain): deploy the whole Ascend stack on Base Sepolia or Polygon Amoy.
///
///   DRY RUN (simulation only — nothing is sent, no key needed):
///     forge script script/Deploy.s.sol:DeployAscend --rpc-url polygon_amoy
///     forge script script/Deploy.s.sol:DeployAscend --rpc-url base_sepolia
///
///   BROADCAST — ONLY with Kevin's explicit approval, using an encrypted Foundry keystore
///   (`cast wallet import ascend-testnet --interactive`), never a raw private key:
///     forge script script/Deploy.s.sol:DeployAscend --rpc-url polygon_amoy --account ascend-testnet --broadcast
///
///   Env (optional): ASC_INITIAL_SUPPLY (home chain, default 10_000_000e18), VAULT_DEPOSIT_CAP
///   (USDC units, default 10_000e6), TIMELOCK_DELAY (default 2 days).
contract DeployAscend is Script {
    struct Deployed {
        AscendToken asc;
        BurnMintTokenPool pool;
        AscendStaking staking;
        AscendDEX dex;
        AscendVault vault;
        AscendMessenger messenger;
        TimelockController timelock;
        AscendGovernor governor;
        PriceFeedConsumer usdcFeed;
        IPriceOracle nativeFeed; // ETH/USD on Base; derived POL/USD on Amoy
        address lendingPool; // real Aave v3 Pool (Base) or MOCK market (Amoy)
        address lendingAToken;
    }

    function run() external returns (Deployed memory d) {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid); // reverts off-testnet
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        d = _deploy(c, deployer);
        vm.stopBroadcast();
        _log(c, d);
        if (vm.envOr("WRITE_DEPLOYMENTS", false)) _write(c, d, deployer);
    }

    /// @dev Writes ../deployments/<chainId>.json (public addresses only).
    function _write(NetworkConfig.Config memory c, Deployed memory d, address deployer) internal {
        string memory k = "d";
        vm.serializeString(k, "network", c.name);
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeString(k, "chainSelector", vm.toString(c.chainSelector));
        vm.serializeAddress(k, "deployer", deployer);
        vm.serializeAddress(k, "ASC", address(d.asc));
        vm.serializeAddress(k, "TokenPool", address(d.pool));
        vm.serializeAddress(k, "Staking", address(d.staking));
        vm.serializeAddress(k, "DEX", address(d.dex));
        vm.serializeAddress(k, "Vault", address(d.vault));
        vm.serializeAddress(k, "VaultAsset", c.vaultAsset);
        vm.serializeAddress(k, "LendingPool", d.lendingPool);
        vm.serializeAddress(k, "LendingAToken", d.lendingAToken);
        vm.serializeBool(k, "lendingIsMock", c.aavePool == address(0));
        vm.serializeAddress(k, "Messenger", address(d.messenger));
        vm.serializeAddress(k, "Timelock", address(d.timelock));
        vm.serializeAddress(k, "Governor", address(d.governor));
        vm.serializeAddress(k, "UsdcUsdOracle", address(d.usdcFeed));
        vm.serializeAddress(k, "NativeUsdOracle", address(d.nativeFeed));
        vm.serializeAddress(k, "USDC", c.usdc);
        vm.serializeAddress(k, "WrappedNative", c.wrappedNative);
        vm.serializeAddress(k, "CCIPRouter", c.ccipRouter);
        string memory json = vm.serializeUint(k, "deployedAtBlock", block.number);
        vm.writeJson(json, string.concat("../deployments/", vm.toString(block.chainid), ".json"));
    }

    function _deploy(NetworkConfig.Config memory c, address deployer) internal returns (Deployed memory d) {
        uint256 supply = c.isHomeChain ? vm.envOr("ASC_INITIAL_SUPPLY", uint256(10_000_000e18)) : 0;

        // --- ASC + CCIP BurnMint pool + TokenAdminRegistry registration
        d.asc = new AscendToken(deployer, deployer, supply);
        d.pool = new BurnMintTokenPool(IBurnMintERC20(address(d.asc)), 18, new address[](0), c.rmnProxy, c.ccipRouter);
        d.asc.setMinter(address(d.pool), true);
        IRegistryModuleOwnerCustom(c.registryModuleOwnerCustom).registerAdminViaGetCCIPAdmin(address(d.asc));
        ITokenAdminRegistry(c.tokenAdminRegistry).acceptAdminRole(address(d.asc));
        ITokenAdminRegistry(c.tokenAdminRegistry).setPool(address(d.asc), address(d.pool));

        // --- Oracles
        d.usdcFeed = new PriceFeedConsumer(c.usdcUsdFeed, c.usdcUsdMaxAge, c.sequencerUptimeFeed, 1 hours);
        d.nativeFeed = _nativeFeed(c);

        // --- Timelock (deployer is temporary proposer/admin until script/Handoff.s.sol)
        address[] memory proposers = new address[](1);
        proposers[0] = deployer;
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        d.timelock = new TimelockController(vm.envOr("TIMELOCK_DELAY", uint256(2 days)), proposers, executors, deployer);

        // --- Staking / DEX (deployer-owned during testnet bring-up; see DECISIONS.md D-07)
        d.staking = new AscendStaking(IERC20(address(d.asc)), deployer);
        d.dex = new AscendDEX(IAscendStaking(address(d.staking)), deployer);
        d.dex.setPriceFeed(c.usdc, d.usdcFeed);
        // WETH: ETH/USD. WPOL: POL/USD derived from LINK/USD and LINK/POL — DECISIONS D-13.
        d.dex.setPriceFeed(c.wrappedNative, d.nativeFeed);
        AscendDEX.Tier[] memory tiers = new AscendDEX.Tier[](3);
        tiers[0] = AscendDEX.Tier({minStake: 1_000e18, discountBps: 1_000});
        tiers[1] = AscendDEX.Tier({minStake: 10_000e18, discountBps: 2_500});
        tiers[2] = AscendDEX.Tier({minStake: 100_000e18, discountBps: 5_000});
        d.dex.setTiers(tiers);
        d.staking.addRewardToken(c.usdc);
        d.staking.addRewardToken(c.wrappedNative);
        d.staking.addRewardToken(address(d.asc));

        // --- Non-custodial USDC vault + CCIP position messenger
        (d.lendingPool, d.lendingAToken) = _lendingMarket(c);
        d.vault = new AscendVault(
            IERC20(c.vaultAsset),
            "Ascend USDC Vault",
            "ascUSDC",
            d.usdcFeed,
            vm.envOr("VAULT_DEPOSIT_CAP", uint256(10_000e6)),
            IAaveV3Pool(d.lendingPool),
            IERC20(d.lendingAToken)
        );
        d.messenger = new AscendMessenger(c.ccipRouter, d.vault, c.chainSelector, deployer);

        // --- Governor with technical-parameter allowlist
        (address[] memory targets, bytes4[] memory sels) = _allowlist(d);
        d.governor = new AscendGovernor(d.asc, d.timelock, targets, sels);
    }

    function _nativeFeed(NetworkConfig.Config memory c) internal returns (IPriceOracle) {
        if (c.linkNativeFeed == address(0)) {
            return new PriceFeedConsumer(c.ethUsdFeed, c.ethUsdMaxAge, c.sequencerUptimeFeed, 1 hours);
        }
        PriceFeedConsumer linkUsd = new PriceFeedConsumer(c.linkUsdFeed, c.linkUsdMaxAge, address(0), 0);
        PriceFeedConsumer linkPol = new PriceFeedConsumer(c.linkNativeFeed, c.linkNativeMaxAge, address(0), 0);
        return new CrossRatePriceFeedConsumer(linkUsd, linkPol, "POL / USD (derived: LINK/USD / LINK/POL)");
    }

    /// @dev Real Aave v3 where it exists; otherwise a clearly labelled MOCK market (testnet only).
    function _lendingMarket(NetworkConfig.Config memory c) internal returns (address pool, address aToken) {
        if (c.aavePool != address(0)) return (c.aavePool, c.aaveAToken);
        MockAaveV3Pool m = new MockAaveV3Pool();
        aToken = address(m.listReserve(c.vaultAsset));
        pool = address(m);
    }

    function _allowlist(Deployed memory d) internal pure returns (address[] memory t, bytes4[] memory s) {
        t = new address[](9);
        s = new bytes4[](9);
        (t[0], s[0]) = (address(d.dex), AscendDEX.setFeeParams.selector);
        (t[1], s[1]) = (address(d.dex), AscendDEX.setTiers.selector);
        (t[2], s[2]) = (address(d.dex), AscendDEX.setPriceFeed.selector);
        (t[3], s[3]) = (address(d.dex), AscendDEX.setMaxOracleDeviation.selector);
        (t[4], s[4]) = (address(d.staking), AscendStaking.addRewardToken.selector);
        (t[5], s[5]) = (address(d.pool), TokenPool.setChainRateLimiterConfig.selector);
        (t[6], s[6]) = (address(d.dex), bytes4(keccak256("acceptOwnership()")));
        (t[7], s[7]) = (address(d.staking), bytes4(keccak256("acceptOwnership()")));
        (t[8], s[8]) = (address(d.pool), bytes4(keccak256("acceptOwnership()")));
    }

    function _log(NetworkConfig.Config memory c, Deployed memory d) internal pure {
        console2.log("== Ascend deployed on", c.name);
        console2.log("AscendToken (ASC)    ", address(d.asc));
        console2.log("BurnMintTokenPool    ", address(d.pool));
        console2.log("AscendStaking        ", address(d.staking));
        console2.log("AscendDEX            ", address(d.dex));
        console2.log("AscendVault          ", address(d.vault));
        console2.log("AscendMessenger      ", address(d.messenger));
        console2.log("TimelockController   ", address(d.timelock));
        console2.log("AscendGovernor       ", address(d.governor));
        console2.log("USDC/USD consumer    ", address(d.usdcFeed));
        console2.log("Native/USD oracle    ", address(d.nativeFeed));
        console2.log("Lending pool         ", d.lendingPool);
        console2.log("Lending aToken       ", d.lendingAToken);
    }
}

/// @notice Step 2 (after BOTH chains are deployed): link CCIP pools + messengers with rate limits.
///   LOCAL_POOL, LOCAL_MESSENGER, REMOTE_POOL, REMOTE_TOKEN, REMOTE_MESSENGER (addresses)
///   RL_CAPACITY / RL_RATE (ASC wei; default 100_000 ASC bucket, refills ~1.16 ASC/s ≈ 100k/day)
///     forge script script/Deploy.s.sol:ConfigureRemote --rpc-url <chain> --account ascend-testnet --broadcast
contract ConfigureRemote is Script {
    function run() external {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid);
        uint128 cap = uint128(vm.envOr("RL_CAPACITY", uint256(100_000e18)));
        uint128 rate = uint128(vm.envOr("RL_RATE", uint256(1_157_407_407_407_407_407))); // 100k/day
        RateLimiter.Config memory rl = RateLimiter.Config({isEnabled: true, capacity: cap, rate: rate});

        bytes[] memory remotePools = new bytes[](1);
        remotePools[0] = abi.encode(vm.envAddress("REMOTE_POOL"));
        TokenPool.ChainUpdate[] memory u = new TokenPool.ChainUpdate[](1);
        u[0] = TokenPool.ChainUpdate({
            remoteChainSelector: c.remoteChainSelector,
            remotePoolAddresses: remotePools,
            remoteTokenAddress: abi.encode(vm.envAddress("REMOTE_TOKEN")),
            outboundRateLimiterConfig: rl,
            inboundRateLimiterConfig: rl
        });

        vm.startBroadcast();
        TokenPool(vm.envAddress("LOCAL_POOL")).applyChainUpdates(new uint64[](0), u);
        AscendMessenger(vm.envAddress("LOCAL_MESSENGER"))
            .setPeer(c.remoteChainSelector, vm.envAddress("REMOTE_MESSENGER"));
        vm.stopBroadcast();
    }
}

// Step 3 (ownership handoff to Safe + timelock + governor): see script/Handoff.s.sol
