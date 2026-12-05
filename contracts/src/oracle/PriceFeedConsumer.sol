// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IPriceOracle} from "./IPriceOracle.sol";
import {AggregatorV3Interface} from "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

/// @title PriceFeedConsumer
/// @notice Read-only wrapper around a single Chainlink Data Feed with defensive checks:
///         - answer must be > 0
///         - round must be complete (updatedAt != 0) and not in the future
///         - answer must be fresher than `maxStaleness` seconds (set from the feed's heartbeat)
///         - optional L2 sequencer uptime feed (Base mainnet has one; testnets may not)
/// @dev    Fully immutable: no owner, no setters. To change a feed, deploy a new consumer.
///         Prices are returned normalised to 18 decimals.
contract PriceFeedConsumer is IPriceOracle {
    AggregatorV3Interface public immutable feed;
    /// @notice Optional Chainlink L2 sequencer uptime feed (address(0) to disable).
    AggregatorV3Interface public immutable sequencerUptimeFeed;
    /// @notice Max age of a price, in seconds. Should be feed heartbeat + small buffer.
    uint256 public immutable maxStaleness;
    /// @notice Seconds to wait after the sequencer comes back up before trusting prices.
    uint256 public immutable sequencerGracePeriod;
    uint8 public immutable feedDecimals;

    error InvalidConfig();
    error InvalidPrice(int256 answer);
    error IncompleteRound();
    error StalePrice(uint256 updatedAt, uint256 nowTs);
    error SequencerDown();
    error SequencerGracePeriodNotOver(uint256 startedAt);

    constructor(address feed_, uint256 maxStaleness_, address sequencerUptimeFeed_, uint256 sequencerGracePeriod_) {
        if (feed_ == address(0) || maxStaleness_ == 0) revert InvalidConfig();
        feed = AggregatorV3Interface(feed_);
        maxStaleness = maxStaleness_;
        sequencerUptimeFeed = AggregatorV3Interface(sequencerUptimeFeed_);
        sequencerGracePeriod = sequencerGracePeriod_;
        uint8 d = AggregatorV3Interface(feed_).decimals();
        if (d > 18) revert InvalidConfig();
        feedDecimals = d;
    }

    /// @notice Latest validated price, scaled to 18 decimals. Reverts if any check fails.
    function getPrice() public view returns (uint256 price18, uint256 updatedAt) {
        _checkSequencer();
        (, int256 answer,, uint256 updated,) = feed.latestRoundData();
        if (answer <= 0) revert InvalidPrice(answer);
        if (updated == 0) revert IncompleteRound();
        if (updated > block.timestamp) revert StalePrice(updated, block.timestamp);
        if (block.timestamp - updated > maxStaleness) revert StalePrice(updated, block.timestamp);
        price18 = uint256(answer) * 10 ** (18 - feedDecimals);
        updatedAt = updated;
    }

    /// @notice Non-reverting variant for UIs / informational paths.
    function tryGetPrice() external view returns (bool ok, uint256 price18, uint256 updatedAt) {
        try this.getPrice() returns (uint256 p, uint256 u) {
            return (true, p, u);
        } catch {
            return (false, 0, 0);
        }
    }

    /// @notice Converts `amount` (with `tokenDecimals`) to a USD value with 18 decimals.
    function toUsd(uint256 amount, uint8 tokenDecimals) external view returns (uint256) {
        (uint256 p,) = getPrice();
        return (amount * p) / (10 ** tokenDecimals);
    }

    function _checkSequencer() internal view {
        if (address(sequencerUptimeFeed) == address(0)) return;
        (, int256 status, uint256 startedAt,,) = sequencerUptimeFeed.latestRoundData();
        // status 0 = up, 1 = down
        if (status != 0) revert SequencerDown();
        if (startedAt == 0 || block.timestamp - startedAt <= sequencerGracePeriod) {
            revert SequencerGracePeriodNotOver(startedAt);
        }
    }
}
