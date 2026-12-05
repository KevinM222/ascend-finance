// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NetworkConfig — TESTNETS ONLY
/// @notice Addresses verified on-chain / against Chainlink's directory on 2026-12-03:
///   - CCIP router, RMN, TokenAdminRegistry, RegistryModuleOwnerCustom, chain selectors:
///     https://docs.chain.link/ccip/directory/testnet  (API: docs.chain.link/api/ccip/v1/chains?environment=testnet)
///   - Data Feeds: https://docs.chain.link/data-feeds/price-feeds/addresses (reference-data-directory)
///   - USDC: Circle testnet USDC; WETH / WPOL: router.getWrappedNative()
/// Mainnet chain ids are intentionally absent — every script reverts there.
library NetworkConfig {
    uint256 internal constant BASE_SEPOLIA = 84532;
    uint256 internal constant POLYGON_AMOY = 80002;

    struct Config {
        string name;
        bool isHomeChain; // ASC initial supply is minted here
        uint64 chainSelector;
        uint64 remoteChainSelector;
        address ccipRouter;
        address rmnProxy;
        address tokenAdminRegistry;
        address registryModuleOwnerCustom;
        address link;
        address wrappedNative; // WETH on Base, WPOL on Polygon
        address usdc;
        address usdcUsdFeed;
        uint256 usdcUsdMaxAge; // heartbeat + buffer
        address ethUsdFeed;
        uint256 ethUsdMaxAge;
        address sequencerUptimeFeed; // none on these testnets
        // --- Vault lending market (Aave v3). aavePool == 0 => deploy a labelled MOCK market.
        address vaultAsset; // Base: Aave's test USDC (mintable from Aave's open faucet); Amoy: Circle USDC
        address aavePool;
        address aaveAToken;
        // --- Native-token USD price where no direct feed exists (Amoy): POL/USD = LINK/USD / LINK/POL
        address linkUsdFeed;
        uint256 linkUsdMaxAge;
        address linkNativeFeed;
        uint256 linkNativeMaxAge;
    }

    error UnsupportedChain(uint256 chainId);

    function get(uint256 chainId) internal pure returns (Config memory c) {
        if (chainId == BASE_SEPOLIA) {
            c = Config({
                name: "Base Sepolia",
                isHomeChain: false,
                chainSelector: 10344971235874465080,
                remoteChainSelector: 16281711391670634445,
                ccipRouter: 0xD3b06cEbF099CE7DA4AcCf578aaebFDBd6e88a93,
                rmnProxy: 0x99360767a4705f68CcCb9533195B761648d6d807,
                tokenAdminRegistry: 0x736D0bBb318c1B27Ff686cd19804094E66250e17,
                registryModuleOwnerCustom: 0x176ae8C6C11DD2c031B924CE1A0A43188035f3f6,
                link: 0xE4aB69C077896252FAFBD49EFD26B5D171A32410,
                wrappedNative: 0x4200000000000000000000000000000000000006,
                usdc: 0x036CbD53842c5426634e7929541eC2318f3dCF7e,
                usdcUsdFeed: 0xd30e2101a97dcbAeBCBC04F14C3f624E67A35165, // heartbeat 86400s
                usdcUsdMaxAge: 86_400 + 3_600,
                ethUsdFeed: 0x4aDC67696bA383F43DD60A9e78F2C97Fbbfc7cb1, // heartbeat 1200s
                ethUsdMaxAge: 1_200 + 600,
                sequencerUptimeFeed: address(0),
                // Aave v3 Base Sepolia (bgd-labs aave-address-book AaveV3BaseSepolia), verified on-chain
                vaultAsset: 0xba50Cd2A20f6DA35D788639E581bca8d0B5d4D5f,
                aavePool: 0x8bAB6d1b75f19e9eD9fCe8b9BD338844fF79aE27,
                aaveAToken: 0x10F1A9D11CDf50041f3f8cB7191CBE2f31750ACC,
                linkUsdFeed: address(0), // not needed: ETH/USD exists
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == POLYGON_AMOY) {
            c = Config({
                name: "Polygon Amoy",
                isHomeChain: true,
                chainSelector: 16281711391670634445,
                remoteChainSelector: 10344971235874465080,
                ccipRouter: 0x9C32fCB86BF0f4a1A8921a9Fe46de3198bb884B2,
                rmnProxy: 0x7c1e545A40750Ee8761282382D51E017BAC68CBB,
                tokenAdminRegistry: 0x1e73f6842d7afDD78957ac143d1f315404Dd9e5B,
                registryModuleOwnerCustom: 0xAF2356327c6BBd644A273271B6cA301B49787970,
                link: 0x0Fd9e8d3aF1aaee056EB9e802c3A762a667b1904,
                wrappedNative: 0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9,
                usdc: 0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582,
                usdcUsdFeed: 0x1b8739bB4CdF0089d07097A9Ae5Bd274b29C6F16, // heartbeat 3600s
                usdcUsdMaxAge: 3_600 + 600,
                ethUsdFeed: 0xF0d50568e3A7e8259E16663972b11910F89BD8e7, // heartbeat 120s
                ethUsdMaxAge: 120 + 300,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582,
                aavePool: address(0), // Aave v3 is not deployed on Amoy -> MOCK market
                aaveAToken: address(0),
                linkUsdFeed: 0xc2e2848e28B9fE430Ab44F55a8437a33802a219C, // LINK/USD, heartbeat 120s
                linkUsdMaxAge: 120 + 300,
                linkNativeFeed: 0x408D97c89c141e60872C0835e18Dd1E670CD8781, // "LINK/MATIC" (=LINK/POL), heartbeat 3600s
                linkNativeMaxAge: 3_600 + 600
            });
        } else {
            revert UnsupportedChain(chainId);
        }
    }
}
