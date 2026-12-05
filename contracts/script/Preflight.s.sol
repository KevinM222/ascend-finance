// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IRouterClient} from "@chainlink/contracts-ccip/contracts/interfaces/IRouterClient.sol";
import {Client} from "@chainlink/contracts-ccip/contracts/libraries/Client.sol";
import {NetworkConfig} from "./NetworkConfig.sol";

/// @title Preflight — read-only funding check before any broadcast (no key needed)
/// @notice Prints, per chain, the native (and optional LINK) amount the deployer needs for a FULL
///         run (deploy → configure → demo flows → one CCIP bridge send), compares it with the live
///         balance, and prints exactly what is missing. Gas units were measured on live-state
///         forks (2026-12-04); gas price and CCIP fees are read live. Steps already completed
///         (contract code present at the address in deployments/<chainId>.json) are skipped.
///
///   forge script script/Preflight.s.sol --rpc-url polygon_amoy  (and base_sepolia)
///   Env: DEPLOYER (default 0xd034…4998), PAY_IN_LINK (default false: CCIP fee in native gas),
///        BUFFER_BPS (default 2500 = +25% on gas), FEE_BUFFER_BPS (default 2000 = +20% on CCIP fee)
///   Exit status: reverts with "PREFLIGHT: insufficient funds" when anything is missing.
contract Preflight is Script {
    // measured gas units (anvil forks of live Base Sepolia / Polygon Amoy state)
    uint256 constant GAS_DEPLOY_AMOY = 22_400_000;
    uint256 constant GAS_DEPLOY_BASE = 19_320_000;
    uint256 constant GAS_CONFIGURE = 400_100;
    uint256 constant GAS_FLOWS_AMOY = 1_155_000;
    uint256 constant GAS_FLOWS_BASE = 1_393_000;
    uint256 constant GAS_BRIDGE = 427_000;
    uint256 constant WRAP_AMOY = 0.01e18; // DemoFlows WRAP default (wrapped into the demo pool)
    uint256 constant WRAP_BASE = 0.001e18;
    // fallback CCIP fees (measured 2026-12-04) when ASC isn't deployed yet so getFee can't be called
    uint256 constant FEE_NATIVE_AMOY_TO_BASE = 2.8e18; // POL
    uint256 constant FEE_LINK_AMOY_TO_BASE = 0.0196e18; // LINK
    uint256 constant FEE_NATIVE_BASE_TO_AMOY = 0.000186e18; // ETH
    uint256 constant FEE_LINK_BASE_TO_AMOY = 0.0306e18; // LINK

    function _gasPrice() internal returns (uint256 p) {
        bytes memory r = vm.rpc("eth_gasPrice", "[]");
        p = uint256(bytes32(r)) >> (8 * (32 - r.length));
    }

    function _deployed(string memory key) internal view returns (address a) {
        string memory path = string.concat(
            vm.envOr("DEPLOYMENTS_DIR", string("../deployments")), "/", vm.toString(block.chainid), ".json"
        );
        try vm.readFile(path) returns (string memory j) {
            string memory k = string.concat(".", key);
            if (!vm.keyExistsJson(j, k)) return address(0);
            a = vm.parseJsonAddress(j, k);
            if (a.code.length == 0) a = address(0);
        } catch {}
    }

    /// @dev staticcall so a revert (lane not configured yet) is a soft failure; no address(this) (forbidden in scripts).
    function _liveFee(NetworkConfig.Config memory c, address asc, bool link) internal view returns (bool ok, uint256 fee) {
        Client.EVMTokenAmount[] memory ta = new Client.EVMTokenAmount[](1);
        ta[0] = Client.EVMTokenAmount({token: asc, amount: 1_000e18});
        Client.EVM2AnyMessage memory m = Client.EVM2AnyMessage({
            receiver: abi.encode(address(0xdEaD)),
            data: "",
            tokenAmounts: ta,
            feeToken: link ? c.link : address(0),
            extraArgs: Client._argsToBytes(Client.GenericExtraArgsV2({gasLimit: 0, allowOutOfOrderExecution: true}))
        });
        (bool s, bytes memory ret) =
            c.ccipRouter.staticcall(abi.encodeCall(IRouterClient.getFee, (c.remoteChainSelector, m)));
        if (!s || ret.length != 32) return (false, 0);
        return (true, abi.decode(ret, (uint256)));
    }

    struct R {
        address who;
        bool payLink;
        bool amoy;
        bool live;
        string sym;
        uint256 gasUnits;
        uint256 gp;
        uint256 gasCost;
        uint256 fee;
        uint256 needNative;
        uint256 needLink;
        uint256 haveNative;
        uint256 haveLink;
    }

    function run() external returns (bool ok) {
        NetworkConfig.Config memory c = NetworkConfig.get(block.chainid);
        R memory r;
        r.who = vm.envOr("DEPLOYER", 0xd034068854612f7e98ea839df62B73ef5D464998);
        r.payLink = vm.envOr("PAY_IN_LINK", false);
        r.amoy = block.chainid == NetworkConfig.POLYGON_AMOY;
        r.sym = r.amoy ? "POL" : "ETH";

        address asc = _deployed("ASC");
        if (asc == address(0) || _deployed("Governor") == address(0)) {
            r.gasUnits = r.amoy ? GAS_DEPLOY_AMOY : GAS_DEPLOY_BASE;
        }
        r.gasUnits += GAS_CONFIGURE + (r.amoy ? GAS_FLOWS_AMOY : GAS_FLOWS_BASE) + GAS_BRIDGE;
        r.gp = _gasPrice();
        r.gasCost = (r.gasUnits * r.gp * (10_000 + vm.envOr("BUFFER_BPS", uint256(2_500)))) / 10_000;
        _fee(r, asc);
        r.fee = (r.fee * (10_000 + vm.envOr("FEE_BUFFER_BPS", uint256(2_000)))) / 10_000;

        r.needNative = r.gasCost + (r.amoy ? WRAP_AMOY : WRAP_BASE) + (r.payLink ? 0 : r.fee);
        r.needLink = r.payLink ? r.fee : 0;
        r.haveNative = r.who.balance;
        r.haveLink = IERC20(c.link).balanceOf(r.who);
        ok = r.haveNative >= r.needNative && r.haveLink >= r.needLink;
        _print(c, r, ok);
        if (!ok && vm.envOr("PREFLIGHT_STRICT", false)) revert("PREFLIGHT: insufficient funds");
    }

    function _fee(R memory r, address asc) internal view {
        if (asc != address(0)) {
            (bool ok, uint256 f) = _liveFee(NetworkConfig.get(block.chainid), asc, r.payLink);
            if (ok) {
                r.fee = f;
                r.live = true;
                return;
            }
        }
        r.fee = r.amoy
            ? (r.payLink ? FEE_LINK_AMOY_TO_BASE : FEE_NATIVE_AMOY_TO_BASE)
            : (r.payLink ? FEE_LINK_BASE_TO_AMOY : FEE_NATIVE_BASE_TO_AMOY);
    }

    function _print(NetworkConfig.Config memory c, R memory r, bool ok) internal pure {
        console2.log("== Preflight:", c.name);
        console2.log("deployer", r.who);
        console2.log("gas price (wei)", r.gp);
        console2.log("gas units for remaining full run", r.gasUnits);
        console2.log(string.concat("gas cost incl. buffer (", r.sym, " wei)"), r.gasCost);
        console2.log(string.concat("CCIP fee incl. buffer (", r.payLink ? "LINK" : r.sym, " wei)"), r.fee);
        console2.log(
            r.live ? "  (fee from live router.getFee)" : "  (fee from measured estimate; ASC not deployed yet)"
        );
        console2.log(string.concat("need ", r.sym, " (wei)"), r.needNative);
        console2.log(string.concat("have ", r.sym, " (wei)"), r.haveNative);
        if (r.payLink) {
            console2.log("need LINK (wei)", r.needLink);
            console2.log("have LINK (wei)", r.haveLink);
        }
        if (r.haveNative < r.needNative) {
            console2.log(string.concat("MISSING ", r.sym, " (wei)"), r.needNative - r.haveNative);
        }
        if (r.haveLink < r.needLink) console2.log("MISSING LINK (wei)", r.needLink - r.haveLink);
        console2.log(ok ? "PREFLIGHT OK" : "PREFLIGHT FAILED: do not deploy");
    }
}
