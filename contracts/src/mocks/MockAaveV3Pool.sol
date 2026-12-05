// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title MOCK Aave v3 market — TESTNET ONLY, NOT AAVE, PAYS NOTHING BY ITSELF
/// @notice Stand-in used on Polygon Amoy, where Aave v3 has no deployment, so the AscendVault
///         "supply to a lending market" path can be exercised end-to-end. 1:1 receipt token,
///         no interest model, no borrowing. `donateYield` lets anyone add underlying to simulate
///         interest for demos/tests. Never deploy on mainnet.
contract MockAToken is ERC20 {
    address public immutable pool;
    address public immutable underlying;
    uint8 private immutable _dec;

    error OnlyPool();

    constructor(address underlying_, string memory name_, string memory symbol_) ERC20(name_, symbol_) {
        pool = msg.sender;
        underlying = underlying_;
        _dec = IERC20Metadata(underlying_).decimals();
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != pool) revert OnlyPool();
        _mint(to, amount);
    }

    function burnAndSend(address from, address to, uint256 amount) external {
        if (msg.sender != pool) revert OnlyPool();
        _burn(from, amount);
        SafeERC20.safeTransfer(IERC20(underlying), to, amount);
    }
}

contract MockAaveV3Pool {
    using SafeERC20 for IERC20;

    string public constant LABEL = "MOCK Aave v3 market (testnet only, not Aave)";
    mapping(address => MockAToken) public aTokenOf;

    event ReserveListed(address indexed asset, address aToken);

    error ReserveExists();
    error NoReserve();

    /// @notice Permissionless: list a reserve and create its 1:1 receipt token.
    function listReserve(address asset) external returns (MockAToken a) {
        if (address(aTokenOf[asset]) != address(0)) revert ReserveExists();
        a = new MockAToken(
            asset,
            string.concat("MOCK a", IERC20Metadata(asset).symbol()),
            string.concat("mockA", IERC20Metadata(asset).symbol())
        );
        aTokenOf[asset] = a;
        emit ReserveListed(asset, address(a));
    }

    function supply(address asset, uint256 amount, address onBehalfOf, uint16) external {
        MockAToken a = aTokenOf[asset];
        if (address(a) == address(0)) revert NoReserve();
        IERC20(asset).safeTransferFrom(msg.sender, address(a), amount);
        a.mint(onBehalfOf, amount);
    }

    function withdraw(address asset, uint256 amount, address to) external returns (uint256) {
        MockAToken a = aTokenOf[asset];
        if (address(a) == address(0)) revert NoReserve();
        if (amount == type(uint256).max) amount = a.balanceOf(msg.sender);
        a.burnAndSend(msg.sender, to, amount);
        return amount;
    }

    /// @notice Simulate interest: caller donates underlying; `to` receives matching receipt tokens.
    function donateYield(address asset, address to, uint256 amount) external {
        MockAToken a = aTokenOf[asset];
        if (address(a) == address(0)) revert NoReserve();
        IERC20(asset).safeTransferFrom(msg.sender, address(a), amount);
        a.mint(to, amount);
    }
}
