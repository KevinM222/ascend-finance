# Legacy ASC → v2 ASC — migration design (DOCS ONLY, later mainnet phase)

**Status:** design only. Nothing in this repo touches the legacy token, and nothing will run before a separate mainnet phase that Kevin explicitly approves.

- **Legacy token:** ASC on Polygon PoS mainnet, `0x4456b0f017f6bf9b0aa7a0ac3d3f224902a1937a`. It has owner mint, pause and blacklist functions, and v2 never calls it.
- **v2 token:** `AscendToken`. It has no owner mint after `lockMinters()`, no pause and no blacklist, and is bridged with CCIP burn/mint pools.

## Goals
1. **Opt-in:** holders choose whether to migrate. Nothing happens to anyone's wallet automatically.
2. **Snapshot-based:** eligibility is fixed at a published block, so later legacy mints, transfers or the legacy owner cannot inflate claims.
3. **Non-custodial:** no one sends legacy tokens to a person or a multisig. The claim contract needs no funds from users at all.
4. **Verifiable:** anyone can recompute the snapshot and the Merkle root from public chain data.

## Proposed mechanism
1. **Announce:**
   - Publish the snapshot block number in advance through the official site and repo, with a clear notice.
   - The site already warns users never to send tokens to anyone claiming to migrate them.
2. **Snapshot:**
   - Index all legacy ASC `Transfer` events up to block **S** and compute balances.
   - Exclude known non-holder addresses (the legacy owner treasury if Kevin decides so, DEX pair contracts handled per LP-holder, burn addresses).
   - Publish the CSV and the script.
3. **Merkle root:**
   - Build leaves as `keccak256(abi.encode(account, amount))` and publish the root and proofs.
   - Anyone can rerun the script and must get the same root.
4. **Claim contract (MIT, ~60 lines, immutable):**
   - Constructor arguments: `(IERC20 ascV2, bytes32 root, uint64 claimDeadline)`.
   - `claim(amount, proof)`: verifies the proof, marks the account claimed, and transfers v2 ASC from the contract's pre-funded balance.
   - It has no owner or admin, and no function that moves funds other than `claim`.
   - After `claimDeadline`, a single permissionless `sweepToTimelock()` sends any unclaimed remainder to the governance timelock. Whether to burn it instead is for Kevin to decide.
   - The contract is funded once, from the v2 home-chain supply, by the Safe+timelock.
5. **Optional burn proof:** to stop the same value circulating in both tokens, there is an alternative design. In it, the claim requires the holder to call `legacyAsc.transfer(DEAD, amount)` first, and the contract checks the legacy balance drop. That adds friction and depends on the legacy contract not being paused. The default recommendation is **snapshot-only**, with a published statement that the legacy token is deprecated.
6. **Cross-chain:** claims happen on the v2 home chain (Polygon). Users can bridge to Base through CCIP afterwards, subject to the normal rate limits.

## Risks / open questions (Kevin)
- **Ratio:** 1:1 or another ratio, given the different supplies.
- **Exclusions:** which addresses to exclude (owner wallets, LPs) and how to treat LP-held legacy ASC.
- **Deadline:** the claim deadline and what happens to unclaimed tokens (timelock treasury or burn).
- **Legal review:** a migration may have regulatory implications depending on jurisdiction. The design avoids any promise of value; this note is not legal advice.
- **Phishing:** attackers can impersonate the migration. Use only one official URL and announce it from the verified X account and the repo.
