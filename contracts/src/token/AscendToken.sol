// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title AscendToken (ASC) — testnet v2
/// @notice Utility token of Ascend Finance. Utility is limited to:
///         (1) swap-fee discounts on AscendDEX for staked ASC, and
///         (2) voting on a narrow set of bounded technical parameters (see AscendGovernor).
///         ASC carries no claim on protocol revenue and is not an investment product.
///
/// Supply model (Chainlink CCIP burn & mint on every chain):
///  - On the home chain the full initial supply is minted once in the constructor.
///  - On other chains initial supply is 0; tokens only appear when a CCIP BurnMintTokenPool mints
///    them after an equal amount was burned on the source chain.
///  - Only addresses in `isMinter` may mint/burn-on-behalf. Minters are meant to be CCIP token
///    pools only. `lockMinters()` permanently freezes the minter set.
///  - A per-chain hard cap (`MAX_SUPPLY`) bounds supply on every chain.
///
/// Non-custodial: there is no pause, no blacklist, no forced transfer, no owner burn of user
/// balances. The owner (intended: a TimelockController) can only manage minters until locked,
/// and set the CCIP admin used for TokenAdminRegistry registration.
contract AscendToken is ERC20, ERC20Permit, ERC20Votes, Ownable2Step {
    uint256 public constant MAX_SUPPLY = 100_000_000e18;

    mapping(address => bool) public isMinter;
    bool public mintersLocked;
    address private s_ccipAdmin;

    event MinterSet(address indexed minter, bool allowed);
    event MintersLocked();
    event CCIPAdminTransferred(address indexed previousAdmin, address indexed newAdmin);

    error NotMinter(address caller);
    error MintersAreLocked();
    error MaxSupplyExceeded(uint256 newSupply);
    error ZeroAddress();

    /// @param owner_ Admin (timelock in production; deployer on testnet until handed over).
    /// @param initialHolder Receives `initialSupply` (only non-zero on the home chain).
    constructor(address owner_, address initialHolder, uint256 initialSupply)
        ERC20("Ascend", "ASC")
        ERC20Permit("Ascend")
        Ownable(owner_)
    {
        if (initialSupply > MAX_SUPPLY) revert MaxSupplyExceeded(initialSupply);
        s_ccipAdmin = owner_;
        if (initialSupply > 0) {
            if (initialHolder == address(0)) revert ZeroAddress();
            _mint(initialHolder, initialSupply);
        }
    }

    // ------------------------------------------------------------ minter management

    function setMinter(address minter, bool allowed) external onlyOwner {
        if (mintersLocked) revert MintersAreLocked();
        if (minter == address(0)) revert ZeroAddress();
        isMinter[minter] = allowed;
        emit MinterSet(minter, allowed);
    }

    /// @notice One-way: freeze the minter set forever (call after CCIP pools are wired).
    function lockMinters() external onlyOwner {
        mintersLocked = true;
        emit MintersLocked();
    }

    modifier onlyMinter() {
        if (!isMinter[msg.sender]) revert NotMinter(msg.sender);
        _;
    }

    // ------------------------------------------------------------ IBurnMintERC20 (CCIP)

    function mint(address account, uint256 amount) external onlyMinter {
        if (totalSupply() + amount > MAX_SUPPLY) revert MaxSupplyExceeded(totalSupply() + amount);
        _mint(account, amount);
    }

    /// @notice Burn caller's own tokens (anyone; used by BurnMintTokenPool on its own balance).
    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }

    /// @notice Burn with allowance — minters only, and still requires the holder's approval.
    function burn(address account, uint256 amount) external onlyMinter {
        _spendAllowance(account, msg.sender, amount);
        _burn(account, amount);
    }

    function burnFrom(address account, uint256 amount) external onlyMinter {
        _spendAllowance(account, msg.sender, amount);
        _burn(account, amount);
    }

    // ------------------------------------------------------------ CCIP admin (registry)

    /// @notice Used by CCIP RegistryModuleOwnerCustom.registerAdminViaGetCCIPAdmin.
    function getCCIPAdmin() external view returns (address) {
        return s_ccipAdmin;
    }

    function setCCIPAdmin(address newAdmin) external onlyOwner {
        if (newAdmin == address(0)) revert ZeroAddress();
        emit CCIPAdminTransferred(s_ccipAdmin, newAdmin);
        s_ccipAdmin = newAdmin;
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == type(IERC20).interfaceId || interfaceId == type(IERC165).interfaceId;
    }

    // ------------------------------------------------------------ votes plumbing

    /// @dev Timestamp clock: block numbers differ wildly between Base and Polygon.
    function clock() public view override returns (uint48) {
        return uint48(block.timestamp);
    }

    // solhint-disable-next-line func-name-mixedcase
    function CLOCK_MODE() public pure override returns (string memory) {
        return "mode=timestamp";
    }

    function _update(address from, address to, uint256 value) internal override(ERC20, ERC20Votes) {
        super._update(from, to, value);
    }

    function nonces(address owner_) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner_);
    }
}
