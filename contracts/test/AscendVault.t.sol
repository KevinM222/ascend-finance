// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {MockV3Aggregator} from "@chainlink/local/src/data-feeds/MockV3Aggregator.sol";
import {AscendVault} from "../src/vault/AscendVault.sol";
import {IAaveV3Pool} from "../src/interfaces/IAaveV3Pool.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract AscendVaultTest is Test {
    MockUSDC usdc;
    MockV3Aggregator feed;
    PriceFeedConsumer oracle;
    AscendVault vault;

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address attacker = makeAddr("attacker");

    function setUp() public {
        vm.warp(1_700_000_000);
        usdc = new MockUSDC();
        feed = new MockV3Aggregator(8, 1e8);
        oracle = new PriceFeedConsumer(address(feed), 1 days, address(0), 0);
        vault =
            new AscendVault(usdc, "Ascend USDC Vault", "aUSDC", oracle, 0, IAaveV3Pool(address(0)), IERC20(address(0)));
        for (uint256 i; i < 3; i++) {
            address u = [alice, bob, attacker][i];
            usdc.mint(u, 1_000_000e6);
            vm.prank(u);
            usdc.approve(address(vault), type(uint256).max);
        }
    }

    function _deposit(address u, uint256 amt) internal returns (uint256 shares) {
        vm.prank(u);
        shares = vault.deposit(amt, u);
    }

    function test_DepositAndWithdrawRoundTrip() public {
        uint256 shares = _deposit(alice, 1000e6);
        assertEq(vault.balanceOf(alice), shares);
        assertEq(vault.totalAssets(), 1000e6);
        assertEq(vault.decimals(), 12); // 6 asset decimals + 6 offset

        vm.prank(alice);
        vault.withdraw(1000e6, alice, alice);
        assertEq(usdc.balanceOf(alice), 1_000_000e6);
        assertEq(vault.balanceOf(alice), 0);
    }

    function test_RedeemAll() public {
        uint256 shares = _deposit(alice, 123_456_789);
        vm.prank(alice);
        uint256 out = vault.redeem(shares, alice, alice);
        assertEq(out, 123_456_789);
    }

    function test_MultipleUsersIndependent() public {
        _deposit(alice, 500e6);
        _deposit(bob, 1500e6);
        uint256 bobShares = vault.balanceOf(bob);
        vm.prank(bob);
        vault.redeem(bobShares, bob, bob);
        assertEq(usdc.balanceOf(bob), 1_000_000e6);
        assertEq(vault.maxWithdraw(alice), 500e6);
    }

    function test_RevertWhen_WithdrawOthersShares() public {
        _deposit(alice, 100e6);
        vm.prank(bob);
        vm.expectRevert();
        vault.withdraw(100e6, bob, alice);
    }

    function test_ApprovedSpenderCanWithdrawToItself() public {
        uint256 shares = _deposit(alice, 100e6);
        vm.prank(alice);
        vault.approve(bob, shares);
        vm.prank(bob);
        vault.redeem(shares, bob, alice);
        assertEq(usdc.balanceOf(bob), 1_000_100e6);
    }

    function test_InflationAttackMitigated() public {
        // attacker deposits 1 wei and donates a large amount directly
        _deposit(attacker, 1);
        vm.prank(attacker);
        usdc.transfer(address(vault), 100_000e6);
        // victim still receives non-zero shares and can redeem ~all of their deposit
        uint256 victimShares = _deposit(alice, 1000e6);
        assertGt(victimShares, 0);
        vm.prank(alice);
        uint256 out = vault.redeem(victimShares, alice, alice);
        assertGe(out, 1000e6 * 999 / 1000, "victim lost >0.1%");
    }

    function test_DepositCapLimitsDepositsNotWithdrawals() public {
        AscendVault capped =
            new AscendVault(usdc, "c", "c", oracle, 1000e6, IAaveV3Pool(address(0)), IERC20(address(0)));
        vm.startPrank(alice);
        usdc.approve(address(capped), type(uint256).max);
        capped.deposit(1000e6, alice);
        assertEq(capped.maxDeposit(alice), 0);
        vm.expectRevert(
            abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxDeposit.selector, alice, uint256(1), uint256(0))
        );
        capped.deposit(1, alice);
        capped.withdraw(1000e6, alice, alice);
        vm.stopPrank();
        assertEq(usdc.balanceOf(alice), 1_000_000e6);
    }

    function test_WithdrawWorksWhenOracleBroken() public {
        _deposit(alice, 100e6);
        vm.warp(block.timestamp + 30 days); // oracle stale
        vm.expectRevert();
        vault.totalAssetsUsd();
        vm.prank(alice);
        vault.withdraw(100e6, alice, alice);
        assertEq(usdc.balanceOf(alice), 1_000_000e6);
    }

    function test_UsdViews() public {
        _deposit(alice, 250e6);
        assertEq(vault.positionUsd(alice), 250e18);
        assertEq(vault.totalAssetsUsd(), 250e18);
    }

    function test_NoAdminSurface() public {
        // No owner(), no pause(), no sweep/rescue selectors exist on the vault.
        bytes4[4] memory sels = [
            bytes4(keccak256("owner()")),
            bytes4(keccak256("pause()")),
            bytes4(keccak256("sweep(address)")),
            bytes4(keccak256("rescue(address,uint256)"))
        ];
        for (uint256 i; i < sels.length; i++) {
            (bool ok,) = address(vault).call(abi.encodeWithSelector(sels[i]));
            assertFalse(ok);
        }
    }

    function testFuzz_DepositWithdrawNeverProfitableOrLossy(uint256 a, uint256 b) public {
        a = bound(a, 1, 1_000_000e6);
        b = bound(b, 1, 1_000_000e6);
        _deposit(alice, a);
        _deposit(bob, b);
        uint256 aliceShares = vault.balanceOf(alice);
        vm.prank(alice);
        uint256 out = vault.redeem(aliceShares, alice, alice);
        assertLe(out, a);
        assertGe(out + 1, a); // at most 1 wei rounding loss
    }
}
