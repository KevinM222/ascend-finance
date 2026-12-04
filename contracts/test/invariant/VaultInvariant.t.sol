// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AscendVault} from "../../src/vault/AscendVault.sol";
import {IAaveV3Pool} from "../../src/interfaces/IAaveV3Pool.sol";
import {IPriceOracle} from "../../src/oracle/IPriceOracle.sol";
import {MockAaveV3Pool, MockAToken} from "../../src/mocks/MockAaveV3Pool.sol";
import {MockUSDC} from "../mocks/MockUSDC.sol";

contract VaultHandler is Test {
    AscendVault public vault;
    MockUSDC public usdc;
    MockAaveV3Pool public market;
    address[] public actors;
    uint256 public ghostIn; // deposits + yield donated
    uint256 public ghostOut; // assets + aTokens paid out

    constructor(AscendVault v, MockUSDC u, MockAaveV3Pool m) {
        vault = v;
        usdc = u;
        market = m;
        for (uint256 i; i < 3; i++) {
            address x = makeAddr(string(abi.encodePacked("dep", i)));
            actors.push(x);
            u.mint(x, 1e15);
            vm.prank(x);
            u.approve(address(v), type(uint256).max);
        }
    }

    function _a(uint256 s) internal view returns (address) {
        return actors[s % actors.length];
    }

    function deposit(uint256 who, uint256 amt) external {
        amt = bound(amt, 1, 1e12);
        vm.prank(_a(who));
        try vault.deposit(amt, _a(who)) {
            ghostIn += amt;
        } catch {}
    }

    function mint(uint256 who, uint256 shares) external {
        shares = bound(shares, 1, 1e18);
        address a = _a(who);
        uint256 before = usdc.balanceOf(a);
        vm.prank(a);
        try vault.mint(shares, a) {
            ghostIn += before - usdc.balanceOf(a);
        } catch {}
    }

    function withdraw(uint256 who, uint256 amt) external {
        address a = _a(who);
        amt = bound(amt, 0, vault.maxWithdraw(a));
        if (amt == 0) return;
        vm.prank(a);
        vault.withdraw(amt, a, a);
        ghostOut += amt;
    }

    function redeem(uint256 who, uint256 pct) external {
        address a = _a(who);
        uint256 s = (vault.maxRedeem(a) * bound(pct, 1, 100)) / 100;
        if (s == 0) return;
        vm.prank(a);
        ghostOut += vault.redeem(s, a, a);
    }

    function redeemInKind(uint256 who, uint256 pct) external {
        address a = _a(who);
        uint256 s = (vault.balanceOf(a) * bound(pct, 1, 100)) / 100;
        if (s == 0) return;
        vm.prank(a);
        (uint256 at, uint256 idle) = vault.redeemInKind(s, a, a);
        ghostOut += at + idle;
    }

    function donateYield(uint256 amt) external {
        amt = bound(amt, 1, 1e10);
        usdc.mint(address(this), amt);
        usdc.approve(address(market), amt);
        market.donateYield(address(usdc), address(vault), amt);
        ghostIn += amt;
    }

    function actorsLength() external view returns (uint256) {
        return actors.length;
    }
}

contract VaultInvariantTest is Test {
    AscendVault vault;
    MockUSDC usdc;
    MockAaveV3Pool market;
    MockAToken aUsdc;
    VaultHandler h;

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
        h = new VaultHandler(vault, usdc, market);
        targetContract(address(h));
    }

    function invariant_TotalAssetsIsIdlePlusSupplied() public view {
        assertEq(vault.totalAssets(), usdc.balanceOf(address(vault)) + aUsdc.balanceOf(address(vault)));
    }

    function invariant_SharesSumToSupply() public view {
        uint256 sum;
        for (uint256 i; i < h.actorsLength(); i++) {
            sum += vault.balanceOf(h.actors(i));
        }
        assertEq(sum, vault.totalSupply());
    }

    function invariant_SharesNeverWorthMoreThanAssets() public view {
        assertLe(vault.convertToAssets(vault.totalSupply()), vault.totalAssets());
    }

    function invariant_PaidOutNeverExceedsPaidIn() public view {
        assertLe(h.ghostOut(), h.ghostIn());
        assertEq(h.ghostIn() - h.ghostOut(), vault.totalAssets());
    }
}
