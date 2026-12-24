// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeployAscend} from "../script/Deploy.s.sol";
import {NetworkConfig} from "../script/NetworkConfig.sol";

contract DeployScriptTest is Test {
    function test_RefusesMainnets() public {
        DeployAscend d = new DeployAscend();
        uint256[3] memory mainnets = [uint256(1), 8453, 137];
        for (uint256 i; i < 3; i++) {
            vm.chainId(mainnets[i]);
            vm.expectRevert(abi.encodeWithSelector(NetworkConfig.UnsupportedChain.selector, mainnets[i]));
            d.run();
        }
    }

    function test_SelectorsSymmetric_SingleHomeChain() public pure {
        NetworkConfig.Config memory b = NetworkConfig.get(84532);
        NetworkConfig.Config memory p = NetworkConfig.get(80002);
        assertEq(b.remoteChainSelector, p.chainSelector);
        assertEq(p.remoteChainSelector, b.chainSelector);
        assertTrue(p.isHomeChain != b.isHomeChain);
    }

    // ---- nine-chain mesh ----
    function _all() internal pure returns (uint256[9] memory ids) {
        ids = [
            NetworkConfig.BASE_SEPOLIA,
            NetworkConfig.POLYGON_AMOY,
            NetworkConfig.ETHEREUM_SEPOLIA,
            NetworkConfig.ARBITRUM_SEPOLIA,
            NetworkConfig.OP_SEPOLIA,
            NetworkConfig.LINEA_SEPOLIA,
            NetworkConfig.ROBINHOOD_TESTNET,
            NetworkConfig.UNICHAIN_SEPOLIA,
            NetworkConfig.INK_SEPOLIA
        ];
    }

    function _has(uint256[] memory a, uint256 x) internal pure returns (bool) {
        for (uint256 i; i < a.length; i++) {
            if (a[i] == x) return true;
        }
        return false;
    }

    function test_LanesAreMutualAndSelfFree() public pure {
        uint256[9] memory ids = _all();
        for (uint256 i; i < 9; i++) {
            uint256[] memory l = NetworkConfig.lanes(ids[i]);
            assertFalse(_has(l, ids[i]), "no self lane");
            for (uint256 j; j < l.length; j++) {
                assertTrue(_has(NetworkConfig.lanes(l[j]), ids[i]), "lane must be mutual");
                assertTrue(NetworkConfig.get(l[j]).chainSelector != 0, "remote configured");
            }
        }
    }

    function test_DirectoryLaneFacts() public pure {
        // Chainlink CCIP directory, 2026-12-06: Linea only reaches Ethereum Sepolia + OP Sepolia;
        // Robinhood does not reach OP Sepolia or Linea.
        uint256[] memory linea = NetworkConfig.lanes(NetworkConfig.LINEA_SEPOLIA);
        assertEq(linea.length, 2);
        assertTrue(_has(linea, NetworkConfig.ETHEREUM_SEPOLIA) && _has(linea, NetworkConfig.OP_SEPOLIA));
        uint256[] memory rh = NetworkConfig.lanes(NetworkConfig.ROBINHOOD_TESTNET);
        assertFalse(_has(rh, NetworkConfig.OP_SEPOLIA));
        assertFalse(_has(rh, NetworkConfig.LINEA_SEPOLIA));
        uint256[] memory uni = NetworkConfig.lanes(NetworkConfig.UNICHAIN_SEPOLIA);
        assertEq(uni.length, 4);
        assertTrue(_has(uni, NetworkConfig.ETHEREUM_SEPOLIA) && _has(uni, NetworkConfig.BASE_SEPOLIA) && _has(uni, NetworkConfig.ARBITRUM_SEPOLIA) && _has(uni, NetworkConfig.OP_SEPOLIA));
        uint256[] memory ink = NetworkConfig.lanes(NetworkConfig.INK_SEPOLIA);
        assertEq(ink.length, 3);
        assertTrue(_has(ink, NetworkConfig.ETHEREUM_SEPOLIA) && _has(ink, NetworkConfig.BASE_SEPOLIA) && _has(ink, NetworkConfig.ARBITRUM_SEPOLIA));
    }

    function test_SelectorsAndRoutersUniqueAndHomeChainSingle() public pure {
        uint256[9] memory ids = _all();
        uint256 homes;
        for (uint256 i; i < 9; i++) {
            NetworkConfig.Config memory a = NetworkConfig.get(ids[i]);
            if (a.isHomeChain) homes++;
            assertTrue(a.ccipRouter != address(0) && a.rmnProxy != address(0) && a.tokenAdminRegistry != address(0));
            for (uint256 j = i + 1; j < 9; j++) {
                NetworkConfig.Config memory b = NetworkConfig.get(ids[j]);
                assertTrue(a.chainSelector != b.chainSelector, "unique selector");
                assertTrue(a.ccipRouter != b.ccipRouter, "unique router");
            }
        }
        assertEq(homes, 1, "ASC supply is minted on exactly one chain");
    }

    function test_FeedlessChainIsExplicit() public pure {
        // Robinhood testnet has no Chainlink data feeds and no USDC: deploy skips vault, messenger, oracle guard.
        NetworkConfig.Config memory r = NetworkConfig.get(NetworkConfig.ROBINHOOD_TESTNET);
        assertEq(r.usdcUsdFeed, address(0));
        NetworkConfig.Config memory s = NetworkConfig.get(NetworkConfig.ETHEREUM_SEPOLIA);
        assertTrue(s.usdcUsdFeed != address(0) && s.ethUsdFeed != address(0));
    }
}
