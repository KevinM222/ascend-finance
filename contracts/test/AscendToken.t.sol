// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {AscendToken} from "../src/token/AscendToken.sol";

contract AscendTokenTest is Test {
    AscendToken asc;
    address owner = makeAddr("owner");
    address holder = makeAddr("holder");
    address pool = makeAddr("pool");

    function setUp() public {
        asc = new AscendToken(owner, holder, 10_000_000e18);
    }

    function test_Metadata() public view {
        assertEq(asc.name(), "Ascend");
        assertEq(asc.symbol(), "ASC");
        assertEq(asc.totalSupply(), 10_000_000e18);
        assertEq(asc.balanceOf(holder), 10_000_000e18);
        assertEq(asc.getCCIPAdmin(), owner);
        assertEq(asc.CLOCK_MODE(), "mode=timestamp");
    }

    function test_RemoteChainStartsAtZero() public {
        AscendToken remote = new AscendToken(owner, address(0), 0);
        assertEq(remote.totalSupply(), 0);
    }

    function test_RevertWhen_NonMinterMints() public {
        vm.expectRevert(abi.encodeWithSelector(AscendToken.NotMinter.selector, address(this)));
        asc.mint(address(this), 1);
    }

    function test_MinterCanMintWithinCap() public {
        vm.prank(owner);
        asc.setMinter(pool, true);
        vm.prank(pool);
        asc.mint(holder, 1e18);
        uint256 room = asc.MAX_SUPPLY() - asc.totalSupply();
        vm.prank(pool);
        vm.expectRevert();
        asc.mint(holder, room + 1);
    }

    function test_LockMintersIsPermanent() public {
        vm.startPrank(owner);
        asc.setMinter(pool, true);
        asc.lockMinters();
        vm.expectRevert(AscendToken.MintersAreLocked.selector);
        asc.setMinter(owner, true);
        vm.stopPrank();
    }

    function test_MinterCannotBurnWithoutApproval() public {
        vm.prank(owner);
        asc.setMinter(pool, true);
        vm.prank(pool);
        vm.expectRevert();
        asc.burnFrom(holder, 1);
        vm.prank(pool);
        vm.expectRevert();
        asc.burn(holder, 1);
    }

    function test_OwnerHasNoPowerOverBalances() public {
        // No pause/blacklist/forced transfer selectors exist.
        string[4] memory sigs =
            ["pause()", "blockAccount(address)", "forceTransfer(address,address,uint256)", "unpause()"];
        for (uint256 i; i < sigs.length; i++) {
            vm.prank(owner);
            (bool ok,) = address(asc).call(abi.encodeWithSignature(sigs[i], holder, holder, 1));
            assertFalse(ok);
        }
    }

    function test_VotesWithTimestampClock() public {
        vm.prank(holder);
        asc.delegate(holder);
        vm.warp(block.timestamp + 10);
        assertEq(asc.getPastVotes(holder, block.timestamp - 1), 10_000_000e18);
    }

    function test_RevertWhen_InitialSupplyAboveCap() public {
        vm.expectRevert();
        new AscendToken(owner, holder, 100_000_001e18);
    }
}
