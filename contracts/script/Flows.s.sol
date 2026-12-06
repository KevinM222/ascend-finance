// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IRouterClient} from "@chainlink/contracts-ccip/contracts/interfaces/IRouterClient.sol";
import {Client} from "@chainlink/contracts-ccip/contracts/libraries/Client.sol";
import {AscendStaking} from "../src/staking/AscendStaking.sol";
import {AscendDEX} from "../src/dex/AscendDEX.sol";
import {AscendVault} from "../src/vault/AscendVault.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

interface IWrappedNative {
    function deposit() external payable;
}

interface IAaveFaucet {
    function mint(address token, address to, uint256 amount) external returns (uint256);
}

abstract contract DeploymentsReader is Script {
    function _addr(uint256 chainId, string memory key) internal view returns (address) {
        string memory json = vm.readFile(
            string.concat(vm.envOr("DEPLOYMENTS_DIR", string("../deployments")), "/", vm.toString(chainId), ".json")
        );
        return vm.parseJsonAddress(json, string.concat(".", key));
    }

    function _remoteChainId() internal view returns (uint256) {
        return block.chainid == NetworkConfig.BASE_SEPOLIA ? NetworkConfig.POLYGON_AMOY : NetworkConfig.BASE_SEPOLIA;
    }
}

/// @notice Send ASC to the other testnet through CCIP (burn here, mint there). Fee paid in native.
///   AMOUNT (wei, default 1000 ASC), RECEIVER (default: sender), PAY_IN_LINK (default false)
contract BridgeASC is DeploymentsReader {
    function run() external returns (bytes32 messageId) {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid);
        // DEST_CHAIN_ID selects the destination lane (default: the chain's default remote)
        uint64 destSelector = vm.envOr("DEST_CHAIN_ID", uint256(0)) == 0
            ? c.remoteChainSelector
            : NetworkConfig.get(vm.envUint("DEST_CHAIN_ID")).chainSelector;
        address asc = _addr(block.chainid, "ASC");
        (, address sender,) = vm.readCallers();
        uint256 amount = vm.envOr("AMOUNT", uint256(1_000e18));
        address receiver = vm.envOr("RECEIVER", sender);

        Client.EVMTokenAmount[] memory ta = new Client.EVMTokenAmount[](1);
        ta[0] = Client.EVMTokenAmount({token: asc, amount: amount});
        Client.EVM2AnyMessage memory m = Client.EVM2AnyMessage({
            receiver: abi.encode(receiver),
            data: "",
            tokenAmounts: ta,
            feeToken: vm.envOr("PAY_IN_LINK", false) ? c.link : address(0),
            extraArgs: Client._argsToBytes(Client.GenericExtraArgsV2({gasLimit: 0, allowOutOfOrderExecution: true}))
        });
        IRouterClient router = IRouterClient(c.ccipRouter);
        uint256 fee = router.getFee(destSelector, m);
        vm.startBroadcast();
        IERC20(asc).approve(address(router), amount);
        if (m.feeToken != address(0)) {
            IERC20(c.link).approve(address(router), fee);
            messageId = router.ccipSend(destSelector, m);
        } else {
            messageId = router.ccipSend{value: fee}(destSelector, m);
        }
        vm.stopBroadcast();
        console2.log("CCIP fee (wei of fee token)", fee);
        console2.log("Track: https://ccip.chain.link/msg/");
        console2.logBytes32(messageId);
    }
}

/// @notice Exercise stake / liquidity / swap / fee distribution / vault with small testnet amounts.
///   STAKE (default 1000 ASC), LP_ASC (default 500 ASC), WRAP (native wei, default 0.001 ETH on Base / 0.01 POL on Amoy),
///   SWAP_IN (wrapped native wei, default WRAP/10)
contract DemoFlows is DeploymentsReader {
    function run() external {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid);
        IERC20 asc = IERC20(_addr(block.chainid, "ASC"));
        AscendStaking staking = AscendStaking(_addr(block.chainid, "Staking"));
        AscendDEX dex = AscendDEX(_addr(block.chainid, "DEX"));
        AscendVault vault = AscendVault(_addr(block.chainid, "Vault"));
        (, address me,) = vm.readCallers();
        uint256 wrap =
            vm.envOr("WRAP", block.chainid == NetworkConfig.BASE_SEPOLIA ? uint256(0.001e18) : uint256(0.01e18));
        uint256 swapIn = vm.envOr("SWAP_IN", wrap / 10);
        uint256 lpAsc = vm.envOr("LP_ASC", uint256(500e18));

        vm.startBroadcast();
        // 1. stake ASC
        uint256 stakeAmt = vm.envOr("STAKE", uint256(1_000e18));
        asc.approve(address(staking), stakeAmt);
        staking.stake(stakeAmt);
        // 2. liquidity ASC / wrapped native
        IWrappedNative(c.wrappedNative).deposit{value: wrap}();
        asc.approve(address(dex), lpAsc);
        IERC20(c.wrappedNative).approve(address(dex), wrap);
        dex.addLiquidity(address(asc), c.wrappedNative, lpAsc, wrap - swapIn, 0, 0, me, block.timestamp + 600);
        // 3. swap wrapped native -> ASC
        uint256 out = dex.swapExactIn(c.wrappedNative, address(asc), swapIn, 1, me, block.timestamp + 600);
        // 4. route accrued protocol fees to stakers (permissionless)
        if (dex.protocolFees(c.wrappedNative) > 0) dex.distributeFees(c.wrappedNative);
        // 5. vault: deposit + partial withdraw
        uint256 vbal = IERC20(c.vaultAsset).balanceOf(me);
        if (vbal == 0 && block.chainid == NetworkConfig.BASE_SEPOLIA) {
            IAaveFaucet(0xD9145b5F45Ad4519c7ACcD6E0A4A82e83bB8A6Dc).mint(c.vaultAsset, me, 100e6);
            vbal = 100e6;
        }
        if (vbal > 0) {
            uint256 dep = vbal / 2;
            IERC20(c.vaultAsset).approve(address(vault), dep);
            vault.deposit(dep, me);
            vault.withdraw(dep / 5, me, me);
        }
        vm.stopBroadcast();
        console2.log("swap out (ASC wei)", out);
        console2.log("staked (ASC wei)", staking.balanceOf(me));
        console2.log("vault shares", vault.balanceOf(me));
    }
}
