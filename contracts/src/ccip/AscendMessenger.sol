// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IRouterClient} from "@chainlink/contracts-ccip/contracts/interfaces/IRouterClient.sol";
import {Client} from "@chainlink/contracts-ccip/contracts/libraries/Client.sol";
import {CCIPReceiver} from "@chainlink/contracts-ccip/contracts/applications/CCIPReceiver.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";

/// @title AscendMessenger
/// @notice CCIP sender + receiver that mirrors a user's AscendVault position between Base and
///         Polygon (data only). Lets the frontend / other contracts on chain B see a user's
///         position on chain A without trusting an off-chain indexer.
///
/// Non-custodial guarantees:
///  - Messages carry DATA ONLY. `ccipSend` is always called with zero token amounts, and any
///    inbound message that carries tokens is rejected. The contract never custodies user funds.
///  - CCIP fees are paid by the caller in native gas (ETH on Base, POL on Polygon) with
///    `msg.value`; any excess is refunded in the same transaction.
///  - The owner can ONLY manage the peer allowlist (and permanently lock it). The owner has no
///    path to the vault, user shares, or any token balance.
///  - A user can only publish their OWN position (msg.sender), read live from the local vault.
contract AscendMessenger is CCIPReceiver, Ownable2Step {
    /// @dev Bump if the payload layout changes; receivers reject unknown versions.
    uint8 public constant PAYLOAD_VERSION = 1;
    uint256 public constant DEST_GAS_LIMIT = 200_000;

    IERC4626 public immutable vault;
    uint64 public immutable localChainSelector;

    /// @notice chainSelector => trusted AscendMessenger on that chain.
    mapping(uint64 => address) public peers;
    bool public peersLocked;

    struct RemotePosition {
        uint256 shares;
        uint256 assets;
        uint64 sourceTimestamp; // block.timestamp on the source chain when snapshotted
        bytes32 messageId;
    }

    /// @notice user => source chain selector => last mirrored position.
    mapping(address => mapping(uint64 => RemotePosition)) public remotePositions;

    event PeerSet(uint64 indexed chainSelector, address peer);
    event PeersLocked();
    event PositionSent(
        bytes32 indexed messageId,
        uint64 indexed destChainSelector,
        address indexed user,
        uint256 shares,
        uint256 assets,
        uint256 fee
    );
    event PositionReceived(
        bytes32 indexed messageId,
        uint64 indexed sourceChainSelector,
        address indexed user,
        uint256 shares,
        uint256 assets,
        uint64 sourceTimestamp
    );
    event StalePositionIgnored(bytes32 indexed messageId, uint64 indexed sourceChainSelector, address indexed user);

    error PeerNotSet(uint64 chainSelector);
    error UntrustedSender(uint64 chainSelector, address sender);
    error TokensNotAccepted();
    error UnsupportedPayloadVersion(uint8 version);
    error InsufficientFee(uint256 required, uint256 provided);
    error RefundFailed();
    error PeersAreLocked();
    error ZeroAddress();

    constructor(address router_, IERC4626 vault_, uint64 localChainSelector_, address owner_)
        CCIPReceiver(router_)
        Ownable(owner_)
    {
        if (address(vault_) == address(0)) revert ZeroAddress();
        vault = vault_;
        localChainSelector = localChainSelector_;
    }

    // ------------------------------------------------------------------ admin (allowlist only)

    function setPeer(uint64 chainSelector, address peer) external onlyOwner {
        if (peersLocked) revert PeersAreLocked();
        peers[chainSelector] = peer;
        emit PeerSet(chainSelector, peer);
    }

    /// @notice One-way switch: after this, the peer set is frozen forever.
    function lockPeers() external onlyOwner {
        peersLocked = true;
        emit PeersLocked();
    }

    // ------------------------------------------------------------------ send

    function _buildMessage(uint64 destChainSelector, address user)
        internal
        view
        returns (Client.EVM2AnyMessage memory message, uint256 shares, uint256 assets)
    {
        address peer = peers[destChainSelector];
        if (peer == address(0)) revert PeerNotSet(destChainSelector);
        shares = vault.balanceOf(user);
        assets = vault.convertToAssets(shares);
        message = Client.EVM2AnyMessage({
            receiver: abi.encode(peer),
            data: abi.encode(PAYLOAD_VERSION, user, shares, assets, uint64(block.timestamp)),
            tokenAmounts: new Client.EVMTokenAmount[](0),
            feeToken: address(0), // pay in native: ETH on Base, POL on Polygon
            extraArgs: Client._argsToBytes(
                Client.GenericExtraArgsV2({gasLimit: DEST_GAS_LIMIT, allowOutOfOrderExecution: true})
            )
        });
    }

    /// @notice Quote the native fee for `user` publishing their position to `destChainSelector`.
    function quoteSync(uint64 destChainSelector, address user) external view returns (uint256) {
        (Client.EVM2AnyMessage memory m,,) = _buildMessage(destChainSelector, user);
        return IRouterClient(getRouter()).getFee(destChainSelector, m);
    }

    /// @notice Publish msg.sender's current vault position to the peer on `destChainSelector`.
    function syncPosition(uint64 destChainSelector) external payable returns (bytes32 messageId) {
        (Client.EVM2AnyMessage memory m, uint256 shares, uint256 assets) = _buildMessage(destChainSelector, msg.sender);
        IRouterClient router = IRouterClient(getRouter());
        uint256 fee = router.getFee(destChainSelector, m);
        if (msg.value < fee) revert InsufficientFee(fee, msg.value);

        messageId = router.ccipSend{value: fee}(destChainSelector, m);
        emit PositionSent(messageId, destChainSelector, msg.sender, shares, assets, fee);

        uint256 refund = msg.value - fee;
        if (refund > 0) {
            (bool ok,) = msg.sender.call{value: refund}("");
            if (!ok) revert RefundFailed();
        }
    }

    // ------------------------------------------------------------------ receive

    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        if (message.destTokenAmounts.length != 0) revert TokensNotAccepted();
        address sender = abi.decode(message.sender, (address));
        address peer = peers[message.sourceChainSelector];
        if (peer == address(0) || sender != peer) revert UntrustedSender(message.sourceChainSelector, sender);

        (uint8 version, address user, uint256 shares, uint256 assets, uint64 ts) =
            abi.decode(message.data, (uint8, address, uint256, uint256, uint64));
        if (version != PAYLOAD_VERSION) revert UnsupportedPayloadVersion(version);

        RemotePosition storage p = remotePositions[user][message.sourceChainSelector];
        // Out-of-order execution is enabled: never let an older snapshot overwrite a newer one.
        if (ts < p.sourceTimestamp) {
            emit StalePositionIgnored(message.messageId, message.sourceChainSelector, user);
            return;
        }
        p.shares = shares;
        p.assets = assets;
        p.sourceTimestamp = ts;
        p.messageId = message.messageId;
        emit PositionReceived(message.messageId, message.sourceChainSelector, user, shares, assets, ts);
    }

    /// @notice Explicitly no `receive()`/`fallback()`: the contract should never hold native funds.
    function supportsInterface(bytes4 interfaceId) public view override returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
