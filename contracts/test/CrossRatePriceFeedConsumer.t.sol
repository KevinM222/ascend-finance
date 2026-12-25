// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MockV3Aggregator} from "@chainlink/local/src/data-feeds/MockV3Aggregator.sol";
import {PriceFeedConsumer} from "../src/oracle/PriceFeedConsumer.sol";
import {CrossRatePriceFeedConsumer} from "../src/oracle/CrossRatePriceFeedConsumer.sol";
import {IPriceOracle} from "../src/oracle/IPriceOracle.sol";

contract CrossRatePriceFeedConsumerTest is Test {
    MockV3Aggregator linkUsd;
    MockV3Aggregator linkPol;
    CrossRatePriceFeedConsumer polUsd;

    function setUp() public {
        vm.warp(1_000_000);
        linkUsd = new MockV3Aggregator(8, 13e8); // LINK = $13
        linkPol = new MockV3Aggregator(18, 200e18); // 1 LINK = 200 POL
        polUsd = new CrossRatePriceFeedConsumer(
            new PriceFeedConsumer(address(linkUsd), 1 hours, address(0), 0),
            new PriceFeedConsumer(address(linkPol), 2 hours, address(0), 0),
            "POL / USD"
        );
    }

    function test_DerivesPrice() public view {
        (uint256 p,) = polUsd.getPrice();
        assertEq(p, 0.065e18); // 13 / 200
        assertEq(polUsd.toUsd(1000e18, 18), 65e18);
    }

    function test_UpdatedAtIsOlderLeg() public {
        vm.warp(block.timestamp + 100);
        linkUsd.updateAnswer(14e8);
        (, uint256 t) = polUsd.getPrice();
        assertEq(t, 1_000_000);
    }

    function test_RevertWhen_AnyLegStale() public {
        vm.warp(block.timestamp + 1 hours + 1);
        vm.expectRevert();
        polUsd.getPrice();
        (bool ok,,) = polUsd.tryGetPrice();
        assertFalse(ok);
    }

    function test_RevertWhen_ZeroLeg() public {
        vm.expectRevert(CrossRatePriceFeedConsumer.InvalidConfig.selector);
        new CrossRatePriceFeedConsumer(IPriceOracle(address(0)), IPriceOracle(address(1)), "x");
    }

    function test_RevertWhen_DerivedPriceUnderflowsToZero() public {
        // base/USD tiny, base/X huge -> (bUsd * 1e18) / bX rounds down to 0
        MockV3Aggregator tinyUsd = new MockV3Aggregator(8, 1); // 1e-8
        MockV3Aggregator hugeX = new MockV3Aggregator(18, 1e30);
        CrossRatePriceFeedConsumer c = new CrossRatePriceFeedConsumer(
            new PriceFeedConsumer(address(tinyUsd), 1 hours, address(0), 0),
            new PriceFeedConsumer(address(hugeX), 2 hours, address(0), 0),
            "X / USD"
        );
        vm.expectRevert(CrossRatePriceFeedConsumer.InvalidPrice.selector);
        c.getPrice();
        (bool ok,,) = c.tryGetPrice();
        assertFalse(ok);
    }
}
