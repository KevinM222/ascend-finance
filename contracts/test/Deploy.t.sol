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
}
