// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Minimal oracle surface used by AscendDEX / AscendVault. Prices are USD per 1 whole
///         token, 18 decimals. Implementations MUST revert on unhealthy data.
interface IPriceOracle {
    function getPrice() external view returns (uint256 price18, uint256 updatedAt);
    function toUsd(uint256 amount, uint8 tokenDecimals) external view returns (uint256);
}
