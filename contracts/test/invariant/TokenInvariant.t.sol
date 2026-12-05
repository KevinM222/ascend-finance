// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {AscendToken} from "../../src/token/AscendToken.sol";

/// @dev Random actors try to mint/burn/transfer; only `minter` is authorised.
contract TokenHandler is Test {
    AscendToken public asc;
    address public minter;
    address public owner;
    address[] public actors;
    uint256 public ghostUnauthorizedMintSuccess;
    uint256 public ghostMinted;
    uint256 public ghostBurned;

    constructor(AscendToken a, address m, address o) {
        asc = a;
        minter = m;
        owner = o;
        for (uint256 i; i < 4; i++) {
            actors.push(makeAddr(string(abi.encodePacked("actor", i))));
        }
    }

    function _actor(uint256 s) internal view returns (address) {
        return actors[s % actors.length];
    }

    function mintAsMinter(uint256 who, uint256 amount) external {
        amount = bound(amount, 0, 30_000_000e18);
        vm.prank(minter);
        try asc.mint(_actor(who), amount) {
            ghostMinted += amount;
        } catch {}
    }

    function mintAsStranger(uint256 who, uint256 amount) external {
        amount = bound(amount, 1, 1e24);
        vm.prank(_actor(who));
        try asc.mint(_actor(who), amount) {
            ghostUnauthorizedMintSuccess++;
        } catch {}
    }

    function strangerSetsMinter(uint256 who) external {
        vm.prank(_actor(who));
        try asc.setMinter(_actor(who), true) {
            ghostUnauthorizedMintSuccess++;
        } catch {}
    }

    function burn(uint256 who, uint256 amount) external {
        address a = _actor(who);
        amount = bound(amount, 0, asc.balanceOf(a));
        vm.prank(a);
        asc.burn(amount);
        ghostBurned += amount;
    }

    function transfer(uint256 from, uint256 to, uint256 amount) external {
        address a = _actor(from);
        amount = bound(amount, 0, asc.balanceOf(a));
        vm.prank(a);
        asc.transfer(_actor(to), amount);
    }

    function lock() external {
        vm.prank(owner);
        asc.lockMinters();
    }

    function ownerTriesNewMinterAfterLock(uint256 who) external {
        if (!asc.mintersLocked()) return;
        vm.prank(owner);
        try asc.setMinter(_actor(who), true) {
            ghostUnauthorizedMintSuccess++;
        } catch {}
    }

    function actorsLength() external view returns (uint256) {
        return actors.length;
    }
}

contract TokenInvariantTest is Test {
    AscendToken asc;
    TokenHandler h;
    address owner = makeAddr("owner");
    address minter = makeAddr("pool");
    uint256 constant INITIAL = 10_000_000e18;

    function setUp() public {
        asc = new AscendToken(owner, address(this), INITIAL);
        vm.prank(owner);
        asc.setMinter(minter, true);
        h = new TokenHandler(asc, minter, owner);
        // seed actors
        for (uint256 i; i < 4; i++) {
            asc.transfer(h.actors(i), INITIAL / 4);
        }
        targetContract(address(h));
    }

    function invariant_SupplyNeverExceedsCap() public view {
        assertLe(asc.totalSupply(), asc.MAX_SUPPLY());
    }

    function invariant_SupplyEqualsMintsMinusBurns() public view {
        assertEq(asc.totalSupply(), INITIAL + h.ghostMinted() - h.ghostBurned());
    }

    function invariant_OnlyAuthorisedMinterCanMint() public view {
        assertEq(h.ghostUnauthorizedMintSuccess(), 0);
    }

    function invariant_BalancesSumToSupply() public view {
        uint256 sum;
        for (uint256 i; i < h.actorsLength(); i++) {
            sum += asc.balanceOf(h.actors(i));
        }
        assertEq(sum, asc.totalSupply());
    }
}
