// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PriceFeedConsumer} from "../oracle/PriceFeedConsumer.sol";

/// @title AscendVault
/// @notice Non-custodial ERC-4626 vault. Users deposit an ERC-20 (e.g. USDC) and receive shares.
///
/// Non-custodial guarantees (enforced by the absence of code paths, not by policy):
///  - No owner / admin / roles. No upgrade proxy. No pause. No sweep / rescue / arbitrary call.
///  - Assets only leave the vault through `withdraw` / `redeem`, and only to the share owner
///    or someone the owner approved via ERC-20 share allowance (standard ERC-4626 semantics).
///  - Withdrawals never depend on the oracle, CCIP, or any external contract besides the asset.
///  - The deposit cap is immutable and only limits deposits, never withdrawals.
///
/// @dev v0 holds assets idle (no strategy). Any future yield strategy must preserve the
///      guarantees above (see docs/ARCHITECTURE.md, "Open questions").
contract AscendVault is ERC4626, ReentrancyGuard {
    /// @notice Optional oracle used only for informational USD views (never for accounting).
    PriceFeedConsumer public immutable priceOracle;
    /// @notice Max total assets accepted (0 = unlimited). Guarded-launch safety on testnet.
    uint256 public immutable depositCap;

    /// @dev Virtual share offset: mitigates the first-depositor inflation/donation attack.
    uint8 private constant DECIMALS_OFFSET = 6;

    constructor(IERC20 asset_, string memory name_, string memory symbol_, PriceFeedConsumer oracle_, uint256 cap_)
        ERC20(name_, symbol_)
        ERC4626(asset_)
    {
        priceOracle = oracle_;
        depositCap = cap_;
    }

    // ---------------------------------------------------------------- limits

    function maxDeposit(address) public view override returns (uint256) {
        if (depositCap == 0) return type(uint256).max;
        uint256 total = totalAssets();
        return total >= depositCap ? 0 : depositCap - total;
    }

    function maxMint(address receiver) public view override returns (uint256) {
        uint256 maxAssets = maxDeposit(receiver);
        if (maxAssets == type(uint256).max) return type(uint256).max;
        return _convertToShares(maxAssets, Math.Rounding.Floor);
    }

    // ----------------------------------------------------- state-changing (guarded)

    function deposit(uint256 assets, address receiver) public override nonReentrant returns (uint256) {
        return super.deposit(assets, receiver);
    }

    function mint(uint256 shares, address receiver) public override nonReentrant returns (uint256) {
        return super.mint(shares, receiver);
    }

    function withdraw(uint256 assets, address receiver, address owner_) public override nonReentrant returns (uint256) {
        return super.withdraw(assets, receiver, owner_);
    }

    function redeem(uint256 shares, address receiver, address owner_) public override nonReentrant returns (uint256) {
        return super.redeem(shares, receiver, owner_);
    }

    // ------------------------------------------------------------- views

    /// @notice USD value (18 decimals) of `account`'s position. Reverts if the oracle is unhealthy.
    function positionUsd(address account) external view returns (uint256) {
        return _usd(convertToAssets(balanceOf(account)));
    }

    /// @notice USD value (18 decimals) of all vault assets. Reverts if the oracle is unhealthy.
    function totalAssetsUsd() external view returns (uint256) {
        return _usd(totalAssets());
    }

    function _usd(uint256 assets) internal view returns (uint256) {
        if (address(priceOracle) == address(0)) return 0;
        return priceOracle.toUsd(assets, IERC20Metadata(asset()).decimals());
    }

    function _decimalsOffset() internal pure override returns (uint8) {
        return DECIMALS_OFFSET;
    }
}
