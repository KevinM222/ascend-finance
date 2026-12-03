// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AscendVault} from "../src/vault/AscendVault.sol";
import {IAaveV3Pool} from "../src/interfaces/IAaveV3Pool.sol";
import {IPriceOracle} from "../src/oracle/IPriceOracle.sol";
import {MockAaveV3Pool, MockAToken} from "../src/mocks/MockAaveV3Pool.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

/// @dev Adds a test-only "borrow" that drains market cash, to model Aave utilisation at 100%.
contract BorrowableMockPool is MockAaveV3Pool {
    /// @dev aToken must have approved this pool (done via vm.prank in the test).
    function simulateBorrow(address asset, uint256 amount, address to) external {
        IERC20(asset).transferFrom(address(aTokenOf[asset]), to, amount);
    }
}

contract AscendVaultAaveTest is Test {
    MockUSDC usdc;
    MockAaveV3Pool market;
    MockAToken aUsdc;
    AscendVault vault;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        usdc = new MockUSDC();
        market = new MockAaveV3Pool();
        aUsdc = market.listReserve(address(usdc));
        vault = new AscendVault(
            usdc,
            "Ascend USDC Vault",
            "ascUSDC",
            IPriceOracle(address(0)),
            0,
            IAaveV3Pool(address(market)),
            IERC20(address(aUsdc))
        );
        for (uint256 i; i < 2; i++) {
            address u = [alice, bob][i];
            usdc.mint(u, 10_000e6);
            vm.prank(u);
            usdc.approve(address(vault), type(uint256).max);
        }
    }

    function test_DepositSuppliesToMarket() public {
        vm.prank(alice);
        vault.deposit(1_000e6, alice);
        assertEq(vault.idleAssets(), 0);
        assertEq(vault.suppliedAssets(), 1_000e6);
        assertEq(aUsdc.balanceOf(address(vault)), 1_000e6);
        assertEq(vault.totalAssets(), 1_000e6);
        assertTrue(vault.isLendingEnabled());
    }

    function test_WithdrawPullsFromMarket() public {
        vm.startPrank(alice);
        vault.deposit(1_000e6, alice);
        vault.withdraw(400e6, alice, alice);
        vm.stopPrank();
        assertEq(usdc.balanceOf(alice), 9_400e6);
        assertEq(vault.suppliedAssets(), 600e6);
    }

    function test_MarketInterestAccruesProRata() public {
        vm.prank(alice);
        vault.deposit(1_000e6, alice);
        vm.prank(bob);
        vault.deposit(3_000e6, bob);
        // market pays 40 USDC (whatever it pays — modelled by a donation here)
        usdc.mint(address(this), 40e6);
        usdc.approve(address(market), 40e6);
        market.donateYield(address(usdc), address(vault), 40e6);
        assertApproxEqAbs(vault.maxWithdraw(alice), 1_010e6, 1);
        assertApproxEqAbs(vault.maxWithdraw(bob), 3_030e6, 1);
        uint256 shares = vault.balanceOf(alice);
        vm.prank(alice);
        vault.redeem(shares, alice, alice);
        assertApproxEqAbs(usdc.balanceOf(alice), 9_000e6 + 1_010e6, 1);
    }

    function test_IlliquidMarket_RedeemInKindStillExits() public {
        BorrowableMockPool m2 = new BorrowableMockPool();
        MockAToken a2 = m2.listReserve(address(usdc));
        AscendVault v2 = new AscendVault(
            usdc, "v2", "v2", IPriceOracle(address(0)), 0, IAaveV3Pool(address(m2)), IERC20(address(a2))
        );
        vm.startPrank(alice);
        usdc.approve(address(v2), type(uint256).max);
        v2.deposit(1_000e6, alice);
        vm.stopPrank();
        // all market cash borrowed out
        vm.prank(address(a2));
        usdc.approve(address(m2), type(uint256).max);
        m2.simulateBorrow(address(usdc), 1_000e6, makeAddr("borrower"));
        assertEq(v2.maxWithdraw(alice), 0); // honest limit, no revert surprise
        uint256 shares = v2.balanceOf(alice);
        vm.prank(alice);
        (uint256 aOut,) = v2.redeemInKind(shares, alice, alice);
        assertApproxEqAbs(aOut, 1_000e6, 1);
        assertEq(a2.balanceOf(alice), aOut);
        assertEq(v2.balanceOf(alice), 0);
    }

    function test_RedeemInKind_RequiresAllowanceForOthers() public {
        vm.prank(alice);
        vault.deposit(100e6, alice);
        uint256 s = vault.balanceOf(alice);
        vm.prank(bob);
        vm.expectRevert();
        vault.redeemInKind(s, bob, alice);
    }

    function test_RevertWhen_HalfConfiguredMarket() public {
        vm.expectRevert(AscendVault.InvalidMarket.selector);
        new AscendVault(usdc, "x", "x", IPriceOracle(address(0)), 0, IAaveV3Pool(address(market)), IERC20(address(0)));
    }

    function test_NoAdminSurface() public {
        string[4] memory sigs = ["owner()", "pause()", "setPool(address)", "sweep(address)"];
        for (uint256 i; i < 4; i++) {
            (bool ok,) = address(vault).call(abi.encodeWithSignature(sigs[i], address(this)));
            assertFalse(ok);
        }
    }

    function testFuzz_RoundTrip(uint256 a, uint256 b) public {
        a = bound(a, 1, 10_000e6);
        b = bound(b, 1, 10_000e6);
        vm.prank(alice);
        vault.deposit(a, alice);
        vm.prank(bob);
        vault.deposit(b, bob);
        uint256 s = vault.balanceOf(alice);
        vm.prank(alice);
        uint256 out = vault.redeem(s, alice, alice);
        assertLe(out, a);
        assertGe(out + 1, a);
    }
}
