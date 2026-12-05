// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {AscendVault} from "../../src/vault/AscendVault.sol";
import {AscendDEX} from "../../src/dex/AscendDEX.sol";

interface IAaveFaucetSW {
    function mint(address token, address to, uint256 amount) external returns (uint256);
}

/// @notice Regression tests for the "withdraw / swap failed from a Coinbase Smart Wallet" report.
/// A smart wallet is a CONTRACT account; the bundler simulates the user operation and, if the inner
/// call reverts, the wallet only shows "failed to estimate gas for user operation". These tests run
/// the same calls from a contract account against the LIVE deployed Ascend contracts and pin down
/// which calls revert, with which error, so the UI's preflight (web/lib/vault.ts, web/lib/swap.ts)
/// stays truthful. Skipped without RPC env vars; they read live state, so they assert RULES not balances.
contract SmartWalletForkTest is Test {
    address constant AAVE_FAUCET_BASE_SEPOLIA = 0xD9145b5F45Ad4519c7ACcD6E0A4A82e83bB8A6Dc;

    function _smartWallet(string memory label) internal returns (address w) {
        w = makeAddr(label);
        vm.etch(w, hex"363d3d373d3d3d363d73"); // any non-empty code: behaves like a contract account
    }

    function _addr(string memory file, string memory key) internal view returns (address) {
        return vm.parseJsonAddress(vm.readFile(string.concat("../deployments/", file)), string.concat(".", key));
    }

    // ---------- Vault on Base Sepolia (real Aave v3) ----------

    function test_Fork_SmartWallet_Vault_NoShares_WithdrawRevertsExceededMax() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        AscendVault v = AscendVault(_addr("84532.json", "Vault"));
        address w = _smartWallet("sw-noshares");
        assertEq(v.balanceOf(w), 0);
        assertEq(v.maxWithdraw(w), 0);
        // Kevin's case: approving worked, but with 0 shares any withdraw reverts at user-op estimation.
        vm.prank(w);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxWithdraw.selector, w, 5_000e6, 0));
        v.withdraw(5_000e6, w, w);
        vm.prank(w);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxRedeem.selector, w, 1, 0));
        v.redeem(1, w, w);
    }

    function test_Fork_SmartWallet_Vault_DepositThenExitInKindOfRoundingRules() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        AscendVault v = AscendVault(_addr("84532.json", "Vault"));
        IERC20 usdc = IERC20(_addr("84532.json", "VaultAsset"));
        address w = _smartWallet("sw-depositor");
        IAaveFaucetSW(AAVE_FAUCET_BASE_SEPOLIA).mint(address(usdc), w, 5_000e6);

        vm.startPrank(w);
        usdc.approve(address(v), 5_000e6);
        v.deposit(5_000e6, w);
        uint256 max = v.maxWithdraw(w);
        // Floors in the share maths + Aave's rounding: you can never pull out MORE than you put in,
        // and it is at most a few base units less. Typing the deposit amount into withdraw() reverts
        // whenever it is below, which is why the UI's "Max" redeems shares instead.
        assertLe(max, 5_000e6);
        assertGe(max, 5_000e6 - 3);
        if (max < 5_000e6) {
            vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxWithdraw.selector, w, 5_000e6, max));
            v.withdraw(5_000e6, w, w);
        }
        // What the UI does for "all of it": redeem every share.
        uint256 shares = v.balanceOf(w);
        assertEq(v.maxRedeem(w), shares, "all shares redeemable");
        uint256 out = v.redeem(shares, w, w);
        vm.stopPrank();
        assertEq(v.balanceOf(w), 0);
        assertApproxEqAbs(out, 5_000e6, 3);
        assertEq(usdc.balanceOf(w), out);
    }

    function test_Fork_SmartWallet_Vault_PartialWithdraw() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        AscendVault v = AscendVault(_addr("84532.json", "Vault"));
        IERC20 usdc = IERC20(_addr("84532.json", "VaultAsset"));
        address w = _smartWallet("sw-partial");
        IAaveFaucetSW(AAVE_FAUCET_BASE_SEPOLIA).mint(address(usdc), w, 1_000e6);
        vm.startPrank(w);
        usdc.approve(address(v), 1_000e6);
        v.deposit(1_000e6, w);
        v.withdraw(400e6, w, w);
        vm.stopPrank();
        assertEq(usdc.balanceOf(w), 400e6);
        assertApproxEqAbs(v.maxWithdraw(w), 600e6, 3);
    }

    // ---------- DEX: a smart wallet's swap either succeeds or fails with OracleDeviation, never silently ----------

    function _swapOutcome(address dex, address w, address tIn, address tOut, uint256 amt) internal returns (bool ok, bytes4 sel) {
        vm.startPrank(w);
        IERC20(tIn).approve(dex, amt);
        try AscendDEX(dex).swapExactIn(tIn, tOut, amt, 0, w, block.timestamp + 1 hours) {
            ok = true;
        } catch (bytes memory err) {
            if (err.length >= 4) sel = bytes4(err);
        }
        vm.stopPrank();
    }

    function test_Fork_SmartWallet_Swap_BaseSepolia_GuardIsTheOnlyBlocker() public {
        string memory rpc = vm.envOr("BASE_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        address dex = _addr("84532.json", "DEX");
        address usdc = _addr("84532.json", "USDC");
        address weth = _addr("84532.json", "WrappedNative");
        address w = _smartWallet("sw-swapper");
        deal(usdc, w, 100e6);
        deal(weth, w, 1e18);
        uint256 snap = vm.snapshotState();
        (bool okUsdc, bytes4 selUsdc) = _swapOutcome(dex, w, usdc, weth, 10_000); // 0.01 USDC
        vm.revertToState(snap);
        (bool okWeth, bytes4 selWeth) = _swapOutcome(dex, w, weth, usdc, 1e12); // 1e-6 WETH
        // Any failure must be the explicit price-guard error (the UI explains it), nothing else
        // (allowance, balance, deadline, slippage, missing pool, decimals...).
        if (!okUsdc) assertEq(selUsdc, AscendDEX.OracleDeviation.selector, "USDC->WETH may only fail on the price guard");
        if (!okWeth) assertEq(selWeth, AscendDEX.OracleDeviation.selector, "WETH->USDC may only fail on the price guard");
        // The guard only blocks moves AWAY from the oracle price, so the pool can never be wedged in both directions.
        assertTrue(okUsdc || okWeth, "at least one direction must be swappable");
        emit log_named_string("Base USDC->WETH", okUsdc ? "ok" : "blocked by price guard");
        emit log_named_string("Base WETH->USDC", okWeth ? "ok" : "blocked by price guard");
    }

    function test_Fork_SmartWallet_Swap_Amoy_AscToWpol() public {
        string memory rpc = vm.envOr("POLYGON_AMOY_RPC_URL", string(""));
        if (bytes(rpc).length == 0) vm.skip(true);
        vm.createSelectFork(rpc);
        address dex = _addr("80002.json", "DEX");
        address asc = _addr("80002.json", "ASC");
        address wpol = _addr("80002.json", "WrappedNative");
        address w = _smartWallet("sw-amoy");
        deal(asc, w, 100e18);
        deal(wpol, w, 1e18);
        uint256 snap = vm.snapshotState();
        (bool okA, bytes4 selA) = _swapOutcome(dex, w, asc, wpol, 1e17);
        vm.revertToState(snap);
        (bool okB, bytes4 selB) = _swapOutcome(dex, w, wpol, asc, 1e15);
        if (!okA) assertEq(selA, AscendDEX.OracleDeviation.selector);
        if (!okB) assertEq(selB, AscendDEX.OracleDeviation.selector);
        assertTrue(okA || okB, "at least one direction must be swappable");
        emit log_named_string("Amoy ASC->WPOL", okA ? "ok" : "blocked by price guard");
        emit log_named_string("Amoy WPOL->ASC", okB ? "ok" : "blocked by price guard");
    }
}
