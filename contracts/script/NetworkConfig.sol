// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NetworkConfig — TESTNETS ONLY
/// @notice Addresses verified on-chain / against Chainlink's directory on 2026-12-03:
///   - CCIP router, RMN, TokenAdminRegistry, RegistryModuleOwnerCustom, chain selectors:
///     https://docs.chain.link/ccip/directory/testnet  (API: docs.chain.link/api/ccip/v1/chains?environment=testnet)
///   - Data Feeds: https://docs.chain.link/data-feeds/price-feeds/addresses (reference-data-directory)
///   - USDC: Circle testnet USDC; WETH / WPOL: router.getWrappedNative()
/// Chain list (7): Base Sepolia, Polygon Amoy (original pair) + Ethereum Sepolia, Arbitrum Sepolia, OP Sepolia,
///   Linea Sepolia, Robinhood Chain Testnet. CCIP lanes verified against the directory API on 2026-12-06:
///   all pairs exist except Linea<->{Arbitrum Sepolia, Base Sepolia, Polygon Amoy, Robinhood} and
///   Robinhood<->{OP Sepolia, Linea}. See lanes().
/// Mainnet chain ids are intentionally absent — every script reverts there.
library NetworkConfig {
    uint256 internal constant BASE_SEPOLIA = 84532;
    uint256 internal constant POLYGON_AMOY = 80002;
    uint256 internal constant ETHEREUM_SEPOLIA = 11155111;
    uint256 internal constant ARBITRUM_SEPOLIA = 421614;
    uint256 internal constant OP_SEPOLIA = 11155420;
    uint256 internal constant LINEA_SEPOLIA = 59141;
    uint256 internal constant ROBINHOOD_TESTNET = 46630;
    uint256 internal constant UNICHAIN_SEPOLIA = 1301;
    uint256 internal constant INK_SEPOLIA = 763373;

    struct Config {
        string name;
        bool isHomeChain; // ASC initial supply is minted here
        uint64 chainSelector;
        uint64 remoteChainSelector; // DEFAULT remote only (used by single-lane helper scripts); see lanes()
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
        } else if (chainId == ETHEREUM_SEPOLIA) {
            c = Config({
                name: "Ethereum Sepolia",
                isHomeChain: false,
                chainSelector: 16015286601757825753,
                remoteChainSelector: 10344971235874465080, // default remote: Base Sepolia
                ccipRouter: 0x0BF3dE8c5D3e8A2B34D2BEeB17ABfCeBaf363A59,
                rmnProxy: 0xba3f6251de62dED61Ff98590cB2fDf6871FbB991,
                tokenAdminRegistry: 0x95F29FEE11c5C55d26cCcf1DB6772DE953B37B82,
                registryModuleOwnerCustom: 0xa3c796d480638d7476792230da1E2ADa86e031b0,
                link: 0x779877A7B0D9E8603169DdbD7836e478b4624789,
                wrappedNative: 0x097D90c9d3E0B50Ca60e1ae45F6A81010f9FB534,
                usdc: 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238,
                usdcUsdFeed: 0xA2F78ab2355fe2f984D808B5CeE7FD0A93D5270E, // heartbeat 86400s
                usdcUsdMaxAge: 86_400 + 3_600,
                ethUsdFeed: 0x694AA1769357215DE4FAC081bf1f309aDC325306, // heartbeat 3600s
                ethUsdMaxAge: 3_600 + 600,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238, // Circle USDC; MOCK lending market
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == ARBITRUM_SEPOLIA) {
            c = Config({
                name: "Arbitrum Sepolia",
                isHomeChain: false,
                chainSelector: 3478487238524512106,
                remoteChainSelector: 10344971235874465080,
                ccipRouter: 0x2a9C5afB0d0e4BAb2BCdaE109EC4b0c4Be15a165,
                rmnProxy: 0x9527E2d01A3064ef6b50c1Da1C0cC523803BCFF2,
                tokenAdminRegistry: 0x8126bE56454B628a88C17849B9ED99dd5a11Bd2f,
                registryModuleOwnerCustom: 0xaD417c0611dBD225471D31F056b8B6beC1CBC153,
                link: 0xb1D4538B4571d411F07960EF2838Ce337FE1E80E,
                wrappedNative: 0xE591bf0A0CF924A0674d7792db046B23CEbF5f34,
                usdc: 0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d,
                usdcUsdFeed: 0x0153002d20B96532C639313c2d54c3dA09109309, // heartbeat 86400s
                usdcUsdMaxAge: 86_400 + 3_600,
                ethUsdFeed: 0xd30e2101a97dcbAeBCBC04F14C3f624E67A35165, // heartbeat 120s
                ethUsdMaxAge: 120 + 300,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d,
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == OP_SEPOLIA) {
            c = Config({
                name: "OP Sepolia",
                isHomeChain: false,
                chainSelector: 5224473277236331295,
                remoteChainSelector: 10344971235874465080,
                ccipRouter: 0x114A20A10b43D4115e5aeef7345a1A71d2a60C57,
                rmnProxy: 0xb40A3109075965cc09E93719e33E748abf680dAe,
                tokenAdminRegistry: 0x1d702b1FA12F347f0921C722f9D9166F00DEB67A,
                registryModuleOwnerCustom: 0x6AfeDdaE519bA02985B4DD027b3f22298e1D828D,
                link: 0xE4aB69C077896252FAFBD49EFD26B5D171A32410,
                wrappedNative: 0x4200000000000000000000000000000000000006,
                usdc: 0x5fd84259d66Cd46123540766Be93DFE6D43130D7,
                usdcUsdFeed: 0x6e44e50E3cc14DD16e01C590DC1d7020cb36eD4C, // heartbeat 1200s
                usdcUsdMaxAge: 1_200 + 600,
                ethUsdFeed: 0x61Ec26aA57019C486B10502285c5A3D4A4750AD7, // heartbeat 1200s
                ethUsdMaxAge: 1_200 + 600,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0x5fd84259d66Cd46123540766Be93DFE6D43130D7,
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == LINEA_SEPOLIA) {
            c = Config({
                name: "Linea Sepolia",
                isHomeChain: false,
                chainSelector: 5719461335882077547,
                remoteChainSelector: 16015286601757825753, // default remote: Ethereum Sepolia (Linea has lanes only to Sepolia + OP Sepolia)
                ccipRouter: 0xB4431A6c63F72916151fEA2864DBB13b8ce80E8a,
                rmnProxy: 0xb550D73F428C08441E4d92d762CceE5F39b1c608,
                tokenAdminRegistry: 0x5B5179082056227721031C2ef1c45049864D0149,
                registryModuleOwnerCustom: 0xeabcDfdc6dA2c66144f150CbD1eDa54c842B67B3,
                link: address(0), // not used: fees are paid in native
                wrappedNative: 0x06565ed324Ee9fb4DB0FF80B7eDbE4Cb007555a3,
                usdc: 0xFEce4462D57bD51A6A552365A011b95f0E16d9B7,
                usdcUsdFeed: 0x0ddB6F6D80479aDF3708e7CDd70bEc7aF3efdfc0, // heartbeat 86400s
                usdcUsdMaxAge: 86_400 + 3_600,
                ethUsdFeed: 0x0B553921D3282250f0FB1D1EF2aA71365A7624bc, // heartbeat 86400s
                ethUsdMaxAge: 86_400 + 3_600,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0xFEce4462D57bD51A6A552365A011b95f0E16d9B7,
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == ROBINHOOD_TESTNET) {
            // CCIP-supported, but Chainlink publishes NO testnet data feeds for it (only mainnet), and there is
            // no Circle USDC. The deploy script therefore skips the vault + messenger and the DEX oracle guard
            // on this chain (see DeployAscend.noFeeds). Bridge ASC works through the token pool.
            c = Config({
                name: "Robinhood Chain Testnet",
                isHomeChain: false,
                chainSelector: 2032988798112970440,
                remoteChainSelector: 10344971235874465080,
                ccipRouter: 0x30D197C6F5bE050D5525dD94d01760FaCdB67e7C,
                rmnProxy: 0x934c1B8f6913070528CC24081E0b78d57D3A97A3,
                tokenAdminRegistry: 0xad4c7a1430D140Fc5121C0697B2f7Efc655c0070,
                registryModuleOwnerCustom: 0x00094197A82faDE614C214CFE27719dEDa898686,
                link: address(0),
                wrappedNative: 0x7943e237c7F95DA44E0301572D358911207852Fa,
                usdc: address(0),
                usdcUsdFeed: address(0),
                usdcUsdMaxAge: 0,
                ethUsdFeed: address(0),
                ethUsdMaxAge: 0,
                sequencerUptimeFeed: address(0),
                vaultAsset: address(0),
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == UNICHAIN_SEPOLIA) {
            c = Config({
                name: "Unichain Sepolia",
                isHomeChain: false,
                chainSelector: 14135854469784514356,
                remoteChainSelector: 16015286601757825753, // default remote: Ethereum Sepolia
                ccipRouter: 0x5b7D7CDf03871dc9Eb00830B027e70A75bd3DC95,
                rmnProxy: 0x6dFD89Ff6bDa2EA420Dfe6Cc57E7e1F9cf610925,
                tokenAdminRegistry: 0xf2d17820416B692c52515A828B8A26d2f22cafce,
                registryModuleOwnerCustom: 0x07d59512C970D0Df9D7d82AfC5996e822E000539,
                link: 0xda40816f278Cd049c137F6612822D181065EBfB4,
                wrappedNative: 0x4200000000000000000000000000000000000006,
                usdc: 0x31d0220469e10c4E71834a79b1f276d740d3768F,
                usdcUsdFeed: 0x25DdD2fEd0d51fe79d292Da47dd9f10AbdB4b3EC, // heartbeat 86400s
                usdcUsdMaxAge: 86_400 + 3_600,
                ethUsdFeed: 0xd9c93081210dFc33326B2af4C2c11848095E6a9a, // heartbeat 86400s
                ethUsdMaxAge: 86_400 + 3_600,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0x31d0220469e10c4E71834a79b1f276d740d3768F,
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else if (chainId == INK_SEPOLIA) {
            c = Config({
                name: "Ink Sepolia",
                isHomeChain: false,
                chainSelector: 9763904284804119144,
                remoteChainSelector: 16015286601757825753, // default remote: Ethereum Sepolia
                ccipRouter: 0x17fCda531D8E43B4e2a2A2492FBcd4507a1685A1,
                rmnProxy: 0x84017cfddD12D319E5bBf090e0de6d55B78160Cb,
                tokenAdminRegistry: 0x3A849a05a590FeaEf26c2d425241A2BF29307161,
                registryModuleOwnerCustom: 0xaB018890bBdDf9B80E21d1c335c5f6acdbE0f5D6,
                link: 0x3423C922911956b1Ccbc2b5d4f38216a6f4299b4,
                wrappedNative: 0x4200000000000000000000000000000000000006,
                usdc: 0xFabab97dCE620294D2B0b0e46C68964e326300Ac,
                usdcUsdFeed: 0x39c1FE328a3f60A35F1d72b23AA49CBa1e7a97e5, // heartbeat 86400s
                usdcUsdMaxAge: 86_400 + 3_600,
                ethUsdFeed: 0xc945377750Fc635fbB18c845857451CB71FF9bF7, // heartbeat 86400s
                ethUsdMaxAge: 86_400 + 3_600,
                sequencerUptimeFeed: address(0),
                vaultAsset: 0xFabab97dCE620294D2B0b0e46C68964e326300Ac,
                aavePool: address(0),
                aaveAToken: address(0),
                linkUsdFeed: address(0),
                linkUsdMaxAge: 0,
                linkNativeFeed: address(0),
                linkNativeMaxAge: 0
            });
        } else {
            revert UnsupportedChain(chainId);
        }
    }

    /// @notice Remote chains this chain has a CCIP lane to (both directions exist in the Chainlink directory).
    function lanes(uint256 chainId) internal pure returns (uint256[] memory r) {
        if (chainId == BASE_SEPOLIA) {
            r = new uint256[](7);
            r[0] = POLYGON_AMOY;
            r[1] = ETHEREUM_SEPOLIA;
            r[2] = ARBITRUM_SEPOLIA;
            r[3] = OP_SEPOLIA;
            r[4] = ROBINHOOD_TESTNET;
            r[5] = UNICHAIN_SEPOLIA;
            r[6] = INK_SEPOLIA;
        } else if (chainId == POLYGON_AMOY) {
            r = new uint256[](5);
            r[0] = BASE_SEPOLIA;
            r[1] = ETHEREUM_SEPOLIA;
            r[2] = ARBITRUM_SEPOLIA;
            r[3] = OP_SEPOLIA;
            r[4] = ROBINHOOD_TESTNET;
        } else if (chainId == ETHEREUM_SEPOLIA) {
            r = new uint256[](8);
            r[0] = BASE_SEPOLIA;
            r[1] = POLYGON_AMOY;
            r[2] = ARBITRUM_SEPOLIA;
            r[3] = OP_SEPOLIA;
            r[4] = LINEA_SEPOLIA;
            r[5] = ROBINHOOD_TESTNET;
            r[6] = UNICHAIN_SEPOLIA;
            r[7] = INK_SEPOLIA;
        } else if (chainId == ARBITRUM_SEPOLIA) {
            r = new uint256[](7);
            r[0] = BASE_SEPOLIA;
            r[1] = POLYGON_AMOY;
            r[2] = ETHEREUM_SEPOLIA;
            r[3] = OP_SEPOLIA;
            r[4] = ROBINHOOD_TESTNET;
            r[5] = UNICHAIN_SEPOLIA;
            r[6] = INK_SEPOLIA;
        } else if (chainId == OP_SEPOLIA) {
            r = new uint256[](6);
            r[0] = BASE_SEPOLIA;
            r[1] = POLYGON_AMOY;
            r[2] = ETHEREUM_SEPOLIA;
            r[3] = ARBITRUM_SEPOLIA;
            r[4] = LINEA_SEPOLIA;
            r[5] = UNICHAIN_SEPOLIA;
        } else if (chainId == LINEA_SEPOLIA) {
            r = new uint256[](2);
            r[0] = ETHEREUM_SEPOLIA;
            r[1] = OP_SEPOLIA;
        } else if (chainId == ROBINHOOD_TESTNET) {
            r = new uint256[](4);
            r[0] = BASE_SEPOLIA;
            r[1] = POLYGON_AMOY;
            r[2] = ETHEREUM_SEPOLIA;
            r[3] = ARBITRUM_SEPOLIA;
        } else if (chainId == UNICHAIN_SEPOLIA) {
            r = new uint256[](4);
            r[0] = BASE_SEPOLIA;
            r[1] = ETHEREUM_SEPOLIA;
            r[2] = ARBITRUM_SEPOLIA;
            r[3] = OP_SEPOLIA;
        } else if (chainId == INK_SEPOLIA) {
            r = new uint256[](3);
            r[0] = BASE_SEPOLIA;
            r[1] = ETHEREUM_SEPOLIA;
            r[2] = ARBITRUM_SEPOLIA;
        } else {
            revert UnsupportedChain(chainId);
        }
    }

    function _plus(uint256[] memory a, uint256 x) private pure returns (uint256[] memory r) {
        r = new uint256[](a.length + 1);
        for (uint256 i; i < a.length; i++) {
            r[i] = a[i];
        }
        r[a.length] = x;
    }
}
