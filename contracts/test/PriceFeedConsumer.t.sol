// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockV3Aggregator} from "@chainlink/local/src/data-feeds/MockV3Aggregator.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";

contract PriceFeedConsumerTest is Test {
    MockV3Aggregator feed;
    MockV3Aggregator sequencer;
    PriceFeedConsumer consumer;

    uint256 constant HEARTBEAT = 86_400;
    uint256 constant GRACE = 3600;

    function setUp() public {
        vm.warp(1_700_000_000);
        feed = new MockV3Aggregator(8, 1e8); // $1.00
        consumer = new PriceFeedConsumer(address(feed), HEARTBEAT + 600, address(0), 0);
    }

    function test_FreshPriceNormalisedTo18() public view {
        (uint256 p, uint256 u) = consumer.getPrice();
        assertEq(p, 1e18);
        assertEq(u, block.timestamp);
    }

    function test_ToUsd() public {
        feed.updateAnswer(2000e8);
        assertEq(consumer.toUsd(1.5e6, 6), 3000e18);
    }

    function test_RevertWhen_Stale() public {
        vm.warp(block.timestamp + HEARTBEAT + 601);
        vm.expectRevert();
        consumer.getPrice();
        (bool ok,,) = consumer.tryGetPrice();
        assertFalse(ok);
    }

    function test_RevertWhen_NonPositive() public {
        feed.updateAnswer(0);
        vm.expectRevert(abi.encodeWithSelector(PriceFeedConsumer.InvalidPrice.selector, int256(0)));
        consumer.getPrice();
        feed.updateAnswer(-1);
        vm.expectRevert(abi.encodeWithSelector(PriceFeedConsumer.InvalidPrice.selector, int256(-1)));
        consumer.getPrice();
    }

    function test_RevertWhen_IncompleteRound() public {
        feed.updateRoundData(5, 1e8, 0, 0);
        vm.expectRevert(PriceFeedConsumer.IncompleteRound.selector);
        consumer.getPrice();
    }

    function test_RevertWhen_FutureTimestamp() public {
        feed.updateRoundData(5, 1e8, block.timestamp + 10, block.timestamp);
        vm.expectRevert();
        consumer.getPrice();
    }

    function test_RevertWhen_BadConfig() public {
        vm.expectRevert(PriceFeedConsumer.InvalidConfig.selector);
        new PriceFeedConsumer(address(0), 1, address(0), 0);
        vm.expectRevert(PriceFeedConsumer.InvalidConfig.selector);
        new PriceFeedConsumer(address(feed), 0, address(0), 0);
    }

    function test_Sequencer_DownAndGrace() public {
        sequencer = new MockV3Aggregator(0, 0); // 0 = up
        PriceFeedConsumer c = new PriceFeedConsumer(address(feed), HEARTBEAT, address(sequencer), GRACE);

        // just came up -> still in grace period
        sequencer.updateRoundData(1, 0, block.timestamp, block.timestamp);
        vm.expectRevert();
        c.getPrice();

        vm.warp(block.timestamp + GRACE + 1);
        feed.updateAnswer(1e8);
        (uint256 p,) = c.getPrice();
        assertEq(p, 1e18);

        // sequencer down
        sequencer.updateRoundData(2, 1, block.timestamp, block.timestamp);
        vm.expectRevert(PriceFeedConsumer.SequencerDown.selector);
        c.getPrice();
    }

    function testFuzz_DecimalsNormalisation(uint8 dec, uint64 raw) public {
        dec = uint8(bound(dec, 0, 18));
        vm.assume(raw > 0);
        MockV3Aggregator f = new MockV3Aggregator(dec, int256(uint256(raw)));
        PriceFeedConsumer c = new PriceFeedConsumer(address(f), 1 hours, address(0), 0);
        (uint256 p,) = c.getPrice();
        assertEq(p, uint256(raw) * 10 ** (18 - dec));
    }
}
