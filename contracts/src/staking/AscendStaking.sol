// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title AscendStaking
/// @notice Stake your own ASC to (a) unlock swap-fee discounts on AscendDEX and (b) receive a
///         pro-rata share of whatever protocol fees / programmatic distributions are streamed in.
///         There is NO fixed or promised rate: distributions depend entirely on usage, and may be
///         zero.
///
/// Non-custodial guarantees:
///  - `withdraw` is always available for the full staked balance — no lock, no pause, no admin
///    gate, no dependency on any oracle or external contract other than the ASC token itself.
///  - The owner (intended: TimelockController) can only register reward tokens (max 8). No
///    function moves staked principal or distributed rewards anywhere except to the staker.
///  - `notifyRewardAmount` is permissionless: anyone (e.g. AscendDEX.distributeFees) can stream
///    tokens in; they can only ever be claimed by stakers.
///
/// Mechanics: multi-token Synthetix-style `rewardPerToken` streaming over `REWARDS_DURATION`.
/// Rewards that accrue while nobody is staked are queued and re-streamed, never stranded.
contract AscendStaking is ReentrancyGuard, Ownable2Step {
    using SafeERC20 for IERC20;

    uint256 public constant REWARDS_DURATION = 7 days;
    uint256 public constant MAX_REWARD_TOKENS = 8;
    /// @notice A stake must age this long before it counts toward fee-discount tiers
    ///         (prevents stake -> swap -> unstake in one block to farm discounts).
    uint256 public constant DISCOUNT_STAKE_AGE = 1 days;

    IERC20 public immutable stakingToken;

    struct RewardData {
        uint64 periodFinish;
        uint64 lastUpdateTime;
        uint256 rewardRate; // scaled by 1e18
        uint256 rewardPerTokenStored; // scaled by 1e18
        uint256 queued; // accrued while totalStaked == 0, re-streamed on next notify
    }

    address[] public rewardTokens;
    mapping(address => bool) public isRewardToken;
    mapping(address => RewardData) public rewardData;
    mapping(address => mapping(address => uint256)) public userRewardPerTokenPaid;
    mapping(address => mapping(address => uint256)) public rewards;

    uint256 public totalStaked;
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) public lastStakeTime;

    event RewardTokenAdded(address indexed token);
    event Staked(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);
    event RewardPaid(address indexed user, address indexed token, uint256 amount);
    event RewardQueued(address indexed token, address indexed from, uint256 amount);
    event RewardNotified(address indexed token, address indexed from, uint256 amount, uint256 newRate);

    error ZeroAmount();
    error NotRewardToken(address token);
    error TooManyRewardTokens();
    error AlreadyRewardToken(address token);
    error NothingStaked();
    error InsufficientBalance();

    constructor(IERC20 stakingToken_, address owner_) Ownable(owner_) {
        stakingToken = stakingToken_;
    }

    // ------------------------------------------------------------------ views

    function rewardTokensLength() external view returns (uint256) {
        return rewardTokens.length;
    }

    function lastTimeRewardApplicable(address token) public view returns (uint256) {
        return Math.min(block.timestamp, rewardData[token].periodFinish);
    }

    function rewardPerToken(address token) public view returns (uint256) {
        RewardData storage r = rewardData[token];
        if (totalStaked == 0) return r.rewardPerTokenStored;
        uint256 dt = lastTimeRewardApplicable(token) - Math.min(r.lastUpdateTime, lastTimeRewardApplicable(token));
        return r.rewardPerTokenStored + (dt * r.rewardRate * 1e18) / totalStaked;
    }

    function earned(address user, address token) public view returns (uint256) {
        return
            rewards[user][token] + (balanceOf[user] * (rewardPerToken(token) - userRewardPerTokenPaid[user][token]))
                / 1e36;
    }

    /// @notice Stake that counts for DEX fee-discount tiers.
    function discountBalanceOf(address user) external view returns (uint256) {
        if (block.timestamp < lastStakeTime[user] + DISCOUNT_STAKE_AGE) return 0;
        return balanceOf[user];
    }

    // ------------------------------------------------------------------ accounting

    function _updateAll(address user) internal {
        uint256 n = rewardTokens.length;
        for (uint256 i; i < n; ++i) {
            _update(rewardTokens[i], user);
        }
    }

    function _update(address token, address user) internal {
        RewardData storage r = rewardData[token];
        uint256 applicable = lastTimeRewardApplicable(token);
        if (totalStaked == 0) {
            if (applicable > r.lastUpdateTime) {
                r.queued += ((applicable - r.lastUpdateTime) * r.rewardRate) / 1e18;
            }
        } else {
            r.rewardPerTokenStored = rewardPerToken(token);
        }
        r.lastUpdateTime = uint64(applicable);
        if (user != address(0)) {
            rewards[user][token] = earned(user, token);
            userRewardPerTokenPaid[user][token] = r.rewardPerTokenStored;
        }
    }

    // ------------------------------------------------------------------ user actions

    function stake(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _updateAll(msg.sender);
        uint256 before = stakingToken.balanceOf(address(this));
        stakingToken.safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = stakingToken.balanceOf(address(this)) - before;
        totalStaked += received;
        balanceOf[msg.sender] += received;
        lastStakeTime[msg.sender] = block.timestamp;
        emit Staked(msg.sender, received);
    }

    /// @notice Always available. Never gated by owner, oracle or time.
    function withdraw(uint256 amount) public nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (balanceOf[msg.sender] < amount) revert InsufficientBalance();
        _updateAll(msg.sender);
        totalStaked -= amount;
        balanceOf[msg.sender] -= amount;
        stakingToken.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    function getReward() public nonReentrant {
        _updateAll(msg.sender);
        uint256 n = rewardTokens.length;
        for (uint256 i; i < n; ++i) {
            address t = rewardTokens[i];
            uint256 amt = rewards[msg.sender][t];
            if (amt > 0) {
                rewards[msg.sender][t] = 0;
                IERC20(t).safeTransfer(msg.sender, amt);
                emit RewardPaid(msg.sender, t, amt);
            }
        }
    }

    function exit() external {
        uint256 bal = balanceOf[msg.sender];
        if (bal > 0) withdraw(bal);
        getReward();
    }

    // ------------------------------------------------------------------ distributions

    /// @notice Permissionless: pull `amount` of a registered reward token from msg.sender and
    ///         stream it (plus anything queued / left over) to stakers over REWARDS_DURATION.
    function notifyRewardAmount(address token, uint256 amount) external nonReentrant {
        if (!isRewardToken[token]) revert NotRewardToken(token);
        if (amount == 0) revert ZeroAmount();
        if (totalStaked == 0) revert NothingStaked();
        _update(token, address(0));

        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        uint256 received = IERC20(token).balanceOf(address(this)) - before;

        RewardData storage r = rewardData[token];
        uint256 total = received + r.queued;
        if (block.timestamp < r.periodFinish) {
            uint256 leftover = ((r.periodFinish - block.timestamp) * r.rewardRate) / 1e18;
            // Anti-griefing: a small top-up (< 10% of what is still streaming) must not restart the
            // 7-day window and slow everyone's distribution; it is queued for the next restart.
            if (total * 10 < leftover) {
                r.queued = total;
                emit RewardQueued(token, msg.sender, received);
                return;
            }
            total += leftover;
        }
        r.queued = 0;
        r.rewardRate = (total * 1e18) / REWARDS_DURATION;
        r.lastUpdateTime = uint64(block.timestamp);
        r.periodFinish = uint64(block.timestamp + REWARDS_DURATION);
        emit RewardNotified(token, msg.sender, received, r.rewardRate);
    }

    // ------------------------------------------------------------------ admin (bounded)

    function addRewardToken(address token) external onlyOwner {
        if (isRewardToken[token]) revert AlreadyRewardToken(token);
        if (rewardTokens.length >= MAX_REWARD_TOKENS) revert TooManyRewardTokens();
        isRewardToken[token] = true;
        rewardTokens.push(token);
        rewardData[token].lastUpdateTime = uint64(block.timestamp);
        emit RewardTokenAdded(token);
    }
}
