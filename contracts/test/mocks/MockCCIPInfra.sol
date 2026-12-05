// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @dev Minimal RMN + router stand-ins so CCIP token pools can be unit-tested without a fork.
contract MockRMN {
    bool public cursed;

    function setCursed(bool c) external {
        cursed = c;
    }

    function isCursed() external view returns (bool) {
        return cursed;
    }

    function isCursed(bytes16) external view returns (bool) {
        return cursed;
    }
}

contract MockPoolRouter {
    address public onRamp;
    address public offRamp;

    constructor(address onRamp_, address offRamp_) {
        onRamp = onRamp_;
        offRamp = offRamp_;
    }

    function getOnRamp(uint64) external view returns (address) {
        return onRamp;
    }

    function isOffRamp(uint64, address o) external view returns (bool) {
        return o == offRamp;
    }
}
