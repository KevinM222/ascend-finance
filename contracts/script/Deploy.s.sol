// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {BurnMintTokenPool} from "@chainlink/contracts-ccip/contracts/pools/BurnMintTokenPool.sol";
import {TokenPool} from "@chainlink/contracts-ccip/contracts/pools/TokenPool.sol";
import {RateLimiter} from "@chainlink/contracts-ccip/contracts/libraries/RateLimiter.sol";
import {IBurnMintERC20} from "@chainlink/contracts-ccip/contracts/interfaces/IBurnMintERC20.sol";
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
    function getTokenConfig(address token)
        external
        view
        returns (address administrator, address pendingAdministrator, address tokenPool);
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
        vm.writeJson(
            json,
            string.concat(
                vm.envOr("DEPLOYMENTS_DIR", string("../deployments")), "/", vm.toString(block.chainid), ".json"
            )
        );
    }

    // ------------------------------------------------------------------ resume support
    /// @dev With DEPLOY_RESUME=true, addresses recorded in ../deployments/<chainId>.json are reused
    ///      when code exists at them; every configuration call below is skipped if already applied.
    ///      A deploy that ran out of gas half-way can therefore simply be re-run.
    string internal _prev;
    bool internal _resume;

    function _loadPrev() internal {
        _resume = vm.envOr("DEPLOY_RESUME", false);
        if (!_resume) return;
        string memory path = string.concat(
            vm.envOr("DEPLOYMENTS_DIR", string("../deployments")), "/", vm.toString(block.chainid), ".json"
        );
        try vm.readFile(path) returns (string memory j) {
            _prev = j;
        } catch {
            _resume = false;
        }
    }

    /// @return a previously deployed address for `key`, or address(0) if absent / no code.
    function _have(string memory key) internal view returns (address a) {
        if (!_resume || bytes(_prev).length == 0) return address(0);
        string memory k = string.concat(".", key);
        if (!vm.keyExistsJson(_prev, k)) return address(0);
        a = vm.parseJsonAddress(_prev, k);
        if (a.code.length == 0) return address(0);
        console2.log("resume: reusing", key, a);
    }

    function _deploy(NetworkConfig.Config memory c, address deployer) internal returns (Deployed memory d) {
        _loadPrev();
        _deployToken(c, deployer, d);
        _deployOracles(c, d);
        _deployTimelock(deployer, d);
        _deployStakingDex(c, deployer, d);
        _deployVault(c, deployer, d);
        address g = _have("Governor");
        if (g != address(0)) {
            d.governor = AscendGovernor(payable(g));
        } else {
            (address[] memory targets, bytes4[] memory sels) = _allowlist(d);
            d.governor = new AscendGovernor(d.asc, d.timelock, targets, sels, 0, 0);
        }
    }

    function _deployToken(NetworkConfig.Config memory c, address deployer, Deployed memory d) internal {
        uint256 supply = c.isHomeChain ? vm.envOr("ASC_INITIAL_SUPPLY", uint256(10_000_000e18)) : 0;
        address a = _have("ASC");
        d.asc = a != address(0) ? AscendToken(a) : new AscendToken(deployer, deployer, supply);
        a = _have("TokenPool");
        d.pool = a != address(0)
            ? BurnMintTokenPool(a)
            : new BurnMintTokenPool(IBurnMintERC20(address(d.asc)), 18, address(0), c.rmnProxy, c.ccipRouter);
        if (!d.asc.isMinter(address(d.pool))) d.asc.setMinter(address(d.pool), true);
        ITokenAdminRegistry reg = ITokenAdminRegistry(c.tokenAdminRegistry);
        (address admin, address pending,) = reg.getTokenConfig(address(d.asc));
        if (admin == address(0) && pending == address(0)) {
            IRegistryModuleOwnerCustom(c.registryModuleOwnerCustom).registerAdminViaGetCCIPAdmin(address(d.asc));
            pending = deployer;
        }
        if (admin == address(0) && pending == deployer) reg.acceptAdminRole(address(d.asc));
        if (reg.getPool(address(d.asc)) != address(d.pool)) reg.setPool(address(d.asc), address(d.pool));
    }

    /// @dev Chains with no Chainlink feeds (Robinhood Chain Testnet): no oracle guard, no vault, no messenger.
    function _noFeeds(NetworkConfig.Config memory c) internal pure returns (bool) {
        return c.usdcUsdFeed == address(0);
    }

    function _deployOracles(NetworkConfig.Config memory c, Deployed memory d) internal {
        if (_noFeeds(c)) return;
        address a = _have("UsdcUsdOracle");
        d.usdcFeed = a != address(0)
            ? PriceFeedConsumer(a)
            : new PriceFeedConsumer(c.usdcUsdFeed, c.usdcUsdMaxAge, c.sequencerUptimeFeed, 1 hours);
        a = _have("NativeUsdOracle");
        d.nativeFeed = a != address(0) ? IPriceOracle(a) : _nativeFeed(c);
    }

    function _deployTimelock(address deployer, Deployed memory d) internal {
        address a = _have("Timelock");
        if (a != address(0)) {
            d.timelock = TimelockController(payable(a));
            return;
        }
        // deployer is temporary proposer/admin until script/Handoff.s.sol
        address[] memory proposers = new address[](1);
        proposers[0] = deployer;
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        d.timelock = new TimelockController(vm.envOr("TIMELOCK_DELAY", uint256(2 days)), proposers, executors, deployer);
    }

    function _deployStakingDex(NetworkConfig.Config memory c, address deployer, Deployed memory d) internal {
        address a = _have("Staking");
        d.staking = a != address(0) ? AscendStaking(a) : new AscendStaking(IERC20(address(d.asc)), deployer);
        a = _have("DEX");
        d.dex = a != address(0) ? AscendDEX(a) : new AscendDEX(IAscendStaking(address(d.staking)), address(d.timelock), deployer);
        if (!_noFeeds(c)) {
            if (address(d.dex.priceFeeds(c.usdc)) != address(d.usdcFeed)) d.dex.setPriceFeed(c.usdc, d.usdcFeed);
            // WETH: ETH/USD. WPOL: POL/USD derived from LINK/USD and LINK/POL — DECISIONS D-13.
            if (address(d.dex.priceFeeds(c.wrappedNative)) != address(d.nativeFeed)) {
                d.dex.setPriceFeed(c.wrappedNative, d.nativeFeed);
            }
        }
        if (d.dex.tiers().length == 0) {
            AscendDEX.Tier[] memory tiers = new AscendDEX.Tier[](3);
            tiers[0] = AscendDEX.Tier({minStake: 1_000e18, discountBps: 1_000});
            tiers[1] = AscendDEX.Tier({minStake: 10_000e18, discountBps: 2_500});
            tiers[2] = AscendDEX.Tier({minStake: 100_000e18, discountBps: 5_000});
            d.dex.setTiers(tiers);
        }
        address[3] memory rt = [c.usdc, c.wrappedNative, address(d.asc)];
        for (uint256 i; i < 3; i++) {
            if (rt[i] == address(0)) continue; // no USDC on feed-less chains
            if (!d.staking.isRewardToken(rt[i])) d.staking.addRewardToken(rt[i]);
        }
    }

    function _deployVault(NetworkConfig.Config memory c, address deployer, Deployed memory d) internal {
        if (_noFeeds(c)) return; // vault needs a USDC asset + USD feed; messenger needs the vault
        address v = _have("Vault");
        if (v != address(0)) {
            d.vault = AscendVault(v);
            d.lendingPool = address(d.vault.aavePool());
            d.lendingAToken = address(d.vault.aToken());
        } else {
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
        }
        address m = _have("Messenger");
        d.messenger = m != address(0)
            ? AscendMessenger(payable(m))
            : new AscendMessenger(c.ccipRouter, d.vault, c.chainSelector, deployer);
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
        address prevPool = _have("LendingPool");
        if (prevPool != address(0)) {
            MockAaveV3Pool pm = MockAaveV3Pool(prevPool);
            address at = address(pm.aTokenOf(c.vaultAsset));
            if (at != address(0)) return (prevPool, at);
        }
        MockAaveV3Pool m = new MockAaveV3Pool();
        aToken = address(m.listReserve(c.vaultAsset));
        pool = address(m);
    }

    function _allowlist(Deployed memory d) internal pure returns (address[] memory t, bytes4[] memory s) {
        t = new address[](12);
        s = new bytes4[](12);
        (t[0], s[0]) = (address(d.dex), AscendDEX.setFeeParams.selector);
        (t[1], s[1]) = (address(d.dex), AscendDEX.setPoolConfig.selector);
        (t[2], s[2]) = (address(d.dex), AscendDEX.clearPoolConfig.selector);
        (t[3], s[3]) = (address(d.dex), AscendDEX.setTreasury.selector);
        (t[4], s[4]) = (address(d.dex), AscendDEX.setTiers.selector);
        (t[5], s[5]) = (address(d.dex), AscendDEX.setPriceFeed.selector);
        (t[6], s[6]) = (address(d.dex), AscendDEX.setMaxOracleDeviation.selector);
        (t[7], s[7]) = (address(d.staking), AscendStaking.addRewardToken.selector);
        (t[8], s[8]) = (address(d.pool), TokenPool.setRateLimitConfig.selector);
        (t[9], s[9]) = (address(d.dex), bytes4(keccak256("acceptOwnership()")));
        (t[10], s[10]) = (address(d.staking), bytes4(keccak256("acceptOwnership()")));
        (t[11], s[11]) = (address(d.pool), bytes4(keccak256("acceptOwnership()")));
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

/// @notice Step 2 (after the chains are deployed): link CCIP pools + messengers with rate limits.
///   For every remote chain in NetworkConfig.lanes(local) whose deployment file exists (or only
///   REMOTE_CHAIN_ID if set). Addresses come from ../deployments/<chainId>.json; env LOCAL_POOL,
///   LOCAL_MESSENGER override the local ones.
///   RL_CAPACITY / RL_RATE (ASC wei; default 100_000 ASC bucket, refills ~1.16 ASC/s ≈ 100k/day)
///   Idempotent: already-applied chain config / peer is skipped, so it is safe to re-run.
///   NEVER locks peers and never hands over ownership.
contract ConfigureRemote is Script {
    function _file(uint256 chainId) internal view returns (string memory) {
        return string.concat(vm.envOr("DEPLOYMENTS_DIR", string("../deployments")), "/", vm.toString(chainId), ".json");
    }

    function _opt(uint256 chainId, string memory key) internal view returns (address) {
        try vm.readFile(_file(chainId)) returns (string memory j) {
            string memory k = string.concat(".", key);
            if (!vm.keyExistsJson(j, k)) return address(0);
            return vm.parseJsonAddress(j, k);
        } catch {
            return address(0);
        }
    }

    function _local(uint256 chainId, string memory key, string memory envKey) internal view returns (address a) {
        a = vm.envOr(envKey, address(0));
        if (a == address(0)) a = _opt(chainId, key);
    }

    function run() external {
        uint256[] memory remotes = NetworkConfig.lanes(block.chainid);
        uint256 only = vm.envOr("REMOTE_CHAIN_ID", uint256(0));
        TokenPool localPool = TokenPool(_local(block.chainid, "TokenPool", "LOCAL_POOL"));
        AscendMessenger localMessenger = AscendMessenger(payable(_local(block.chainid, "Messenger", "LOCAL_MESSENGER")));

        uint128 cap = uint128(vm.envOr("RL_CAPACITY", uint256(100_000e18)));
        uint128 rate = uint128(vm.envOr("RL_RATE", uint256(1_157_407_407_407_407_407))); // 100k/day
        RateLimiter.Config memory rl = RateLimiter.Config({isEnabled: true, capacity: cap, rate: rate});

        vm.startBroadcast();
        for (uint256 i; i < remotes.length; i++) {
            uint256 rid = remotes[i];
            if (only != 0 && rid != only) continue;
            address remotePool = _opt(rid, "TokenPool");
            address remoteToken = _opt(rid, "ASC");
            if (remotePool == address(0) || remoteToken == address(0)) {
                console2.log("skip: no deployment file for chain", rid);
                continue;
            }
            uint64 sel = NetworkConfig.get(rid).chainSelector;
            if (!localPool.isSupportedChain(sel)) {
                bytes[] memory remotePools = new bytes[](1);
                remotePools[0] = abi.encode(remotePool);
                TokenPool.ChainUpdate[] memory u = new TokenPool.ChainUpdate[](1);
                u[0] = TokenPool.ChainUpdate({
                    remoteChainSelector: sel,
                    remotePoolAddresses: remotePools,
                    remoteTokenAddress: abi.encode(remoteToken),
                    outboundRateLimiterConfig: rl,
                    inboundRateLimiterConfig: rl
                });
                localPool.applyChainUpdates(new uint64[](0), u);
                console2.log("pool linked to chain", rid);
            } else {
                console2.log("pool already linked to chain", rid);
            }
            address remoteMessenger = _opt(rid, "Messenger");
            if (address(localMessenger) != address(0) && remoteMessenger != address(0)) {
                if (localMessenger.peers(sel) != remoteMessenger) localMessenger.setPeer(sel, remoteMessenger);
            }
        }
        vm.stopBroadcast();
    }
}

// Step 3 (ownership handoff to Safe + timelock + governor): see script/Handoff.s.sol
