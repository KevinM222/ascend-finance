# Licensing

> Summary of what the code in this repository is licensed under and what we rely on.
> **This is not legal advice.** Production / mainnet use of Chainlink CCIP code must be
> confirmed with Chainlink (SmartContract Chainlink Limited SEZC) before launch.

## Ascend's own code — MIT
Everything under `contracts/src`, `contracts/script`, `contracts/test` and `web/` is written for
this project and carries `SPDX-License-Identifier: MIT`. That includes `AscendToken`, `AscendStaking`,
`AscendDEX`, `AscendVault`, `AscendMessenger`, `AscendGovernor`, the oracle consumers and the
`MockAaveV3Pool` testnet mock.

## Third-party dependencies (installed by `contracts/install-deps.sh`, not vendored in git)
| Dependency | Version | License | How we use it |
|---|---|---|---|
| OpenZeppelin Contracts | v5.1.0 | MIT | inherited (ERC20, ERC4626, Governor, TimelockController, …) |
| forge-std | latest | MIT / Apache-2.0 | tests and scripts only |
| chainlink-local | v0.2.5 | MIT | `CCIPLocalSimulator`, `MockV3Aggregator` in **tests only** |
| `@chainlink/contracts` (chainlink-evm, bundled in chainlink-local) | — | MIT for the files we import (`IBurnMintERC20`, `AggregatorV3Interface`, …) | interfaces |
| `@chainlink/contracts-ccip` (chainlink-ccip `chains/evm`, bundled in chainlink-local) | 1.6.0 package; `BurnMintTokenPool 1.5.1` | **Business Source License 1.1** for most CCIP contracts, including `TokenPool.sol` and `BurnMintTokenPool.sol`; MIT for client libraries such as `Client.sol`, `CCIPReceiver`, `IRouterClient` | **imported, not copied**: we deploy Chainlink's `BurnMintTokenPool` unmodified and import `Client` / `IRouterClient` / `CCIPReceiver` |

## The CCIP BUSL-1.1 terms, as read from the source
From `chains/evm/contracts/LICENSE.md` in the installed chainlink-ccip:
- **Licensor:** SmartContract Chainlink Limited SEZC
- **Licensed Work:** Cross-Chain Interoperability Protocol v1.6
- **Change Date:** Nov 1, 2028. **Change License:** MIT.
- **Base grant:** you may copy, modify, create derivative works, redistribute, and make **non-production use**.
- **Additional Use Grant:** see `v1.6-CCIP-License-grants.md`.

The grant permits use of CCIP v1.6 "solely for purposes of":
1. importing client-side libraries or example clients to facilitate the integration of the Licensed Work into your application;
2. developing, deploying and operating **the token pool contracts** solely for purposes of the integration and use of CCIP.

The repository root `LICENSE` of chainlink-ccip separately puts the Go off-chain components (`commit`, `execute`, `internal`, `pkg`, `spec`) under BUSL-1.1 with a May 23, 2027 change date. We do not use any of those.

## How Ascend fits
- **Testnets:** this is non-production use, which the base BUSL grant allows.
- **Token pools:** we deploy the stock `BurnMintTokenPool` only to integrate ASC with CCIP. This matches Additional Use Grant (2). No pool code is copied into `contracts/src`, and our MIT files only `import` it.
- **Client libraries:** `Client`, `IRouterClient` and `CCIPReceiver` are imported, which matches grant (1). Most of these files are MIT-licensed anyway.
- **Mainnet:** before any production deployment, confirm with Chainlink in writing that Ascend's intended use is covered by the grant, or obtain a commercial license. Also re-check the license of the exact CCIP release we deploy, because terms are per version.

## Other services (not code licenses)
- **Aave v3** is used only by calling the public Aave Pool on Base Sepolia; no Aave code is imported. Our `IAaveV3Pool` is a 2-function interface we wrote. Aave v3 core is BUSL-1.1, and any mainnet integration should re-check Aave's terms.
- **Safe:** the canonical Safe v1.4.1 factory and singleton are only called, not imported.
- **RainbowKit, wagmi, viem:** MIT.
