// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IPriceOracle} from "./IPriceOracle.sol";

/// @title CrossRatePriceFeedConsumer
/// @notice Derives X/USD from two validated Chainlink feeds that share a base asset:
///             X/USD = (B/USD) / (B/X)
///         Used on Polygon Amoy, which has no POL/USD feed but does publish
///         LINK/USD and LINK/MATIC ("MATIC" is Chainlink's legacy label for POL):
///             POL/USD = (LINK/USD) / (LINK/POL)
///         Both legs go through PriceFeedConsumer (staleness, positivity, completeness checks).
///         Fully immutable — no owner.
contract CrossRatePriceFeedConsumer is IPriceOracle {
    /// @notice B/USD leg (e.g. LINK/USD consumer).
    IPriceOracle public immutable baseUsd;
    /// @notice B/X leg (e.g. LINK/POL consumer; its "price" is X per 1 B, 18 decimals).
    IPriceOracle public immutable basePerToken;
    string public description;

    error InvalidConfig();
    error InvalidPrice();

    constructor(IPriceOracle baseUsd_, IPriceOracle basePerToken_, string memory description_) {
        if (address(baseUsd_) == address(0) || address(basePerToken_) == address(0)) revert InvalidConfig();
        baseUsd = baseUsd_;
        basePerToken = basePerToken_;
        description = description_;
    }

    function getPrice() public view returns (uint256 price18, uint256 updatedAt) {
        (uint256 bUsd, uint256 t1) = baseUsd.getPrice();
        (uint256 bX, uint256 t2) = basePerToken.getPrice();
        price18 = (bUsd * 1e18) / bX;
        if (price18 == 0) revert InvalidPrice(); // ratio underflowed to zero: never report a free asset
        updatedAt = t1 < t2 ? t1 : t2;
    }

    function tryGetPrice() external view returns (bool ok, uint256 price18, uint256 updatedAt) {
        try this.getPrice() returns (uint256 p, uint256 u) {
            return (true, p, u);
        } catch {
            return (false, 0, 0);
        }
    }

    function toUsd(uint256 amount, uint8 tokenDecimals) external view returns (uint256) {
        (uint256 p,) = getPrice();
        return (amount * p) / (10 ** tokenDecimals);
    }
}
