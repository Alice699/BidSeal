# BidSeal

A two-bidder sealed-bid auction for Thru Betanet, written in C. BidSeal records the result, not a transfer: there is no custody, payment, or frontend.

V2 adds slot deadlines and permissionless finalization. The original deployment is unchanged; its receipts are in [evidence/betanet.json](evidence/betanet.json).

## Round rules

| Phase | Rule |
| --- | --- |
| Commit | Before the commit deadline, each named bidder may submit one commitment. |
| Reveal | From the commit deadline (inclusive) to the reveal deadline (exclusive). Both commitments must exist. |
| Finalize | Anybody can finalize after both reveals or at the reveal deadline. One valid reveal wins if both committed; no valid reveals means cancellation. |
| Tie | Bidder A, the first bidder named at initialization, wins an equal bid. |

The deadlines are read from the executing block's slot, not from the submitter's transaction header. Finalized and cancelled rounds reject further changes. Amounts are positive little-endian u64 values. A commitment is SHA-256 of `"BSL2" || round_pubkey || bidder_pubkey || bid_u64_le || salt_32`. Use a fresh cryptographically random 32-byte salt for each commit. Do not submit a real reveal early: a rejected transaction can still expose the bid and salt.

A bidder can still withhold a reveal. The deadline prevents a stuck round, not strategic withholding; this demo has no deposits or penalties.
The [ABI](program/bidseal.abi.yaml) describes the instruction payloads and the round account. Outcome values are 0 (open), 1 (A wins), 2 (B wins), and 3 (cancelled).

## Verified on Betanet

- [BidSeal v2 program](https://scan.thru.org/address/ta_H8t2Eu6Jh4kPVisC21kK1UyEY1yfRGBCt1KuMGCYtQ9?network=betanet)
- [On-chain v2 ABI](https://scan.thru.org/address/taOHBmHHM8t07SXR5L6Nu7cg2kTZ0Oeonuw-4KaJA_LlBw?network=betanet), read back and matched to the repository file.
- [Settlement by an independent account](https://scan.thru.org/tx/tsoKlOfjSyjwk1jMXFA3aASYmuCrcy1QpKOwMJmCXIjKIWWmQOhk-X0TxEel8zwnN34VOI9PuVEq1-xBHuCnYQCRud?network=betanet): A revealed 37; B missed the deadline. A won.
- [Cancellation after a sole commitment](https://scan.thru.org/tx/tsf7tVPt4PwIRxYKWF-V8P0KXtf_u_X944NGnloLfIlRseXmoG-3kzeulYjcnXALsbTVU5Ggmm7fPDvdPXo9aIDiHP?network=betanet): a third account closed the incomplete round.
- [Both bids revealed](https://scan.thru.org/tx/tsLS-eLDlBaF3-JyudgpwDibtFjSR9zeGbTL5ozaWM4yFg1A47g9imW_cuxPfS5EYN-cms02Pem-FXQUXu7JQPDyEQ?network=betanet): A revealed 37 and B revealed 59; B won. A third account finalized before the reveal deadline.
- [Tie after both reveals](https://scan.thru.org/tx/ts0TPd5ZenmUBCRP6-hMn8hPXQu0IgePL3a-qXiph1OOirUPLeUYPyLr48H2fJbF2oju5AUcKb6vC_j7kkPk86BCSF?network=betanet): Both revealed 37; A won by the documented tie-break. A third account finalized before the reveal deadline.
- Duplicate commits, commits from an outsider, early and late reveals, late commits, an incorrect salt, and a second finalization were rejected.

See [receipts](evidence/betanet-v2.json) or run `python3 scripts/verify_v2_round.py` to read all four auction accounts without a signing key.

## Build and test

Install the Thru v0.5.6 toolchain and C SDK using the [DevKit guide](https://thru.org/docs/program-development/setting-up-thru-devkit/).

```sh
make -C program -j1
thru abi analyze --files program/bidseal.abi.yaml
cc -std=c11 -Wall -Wextra -Werror -Iprogram/examples tests/policy.c -o /tmp/bidseal-policy
/tmp/bidseal-policy
```

The C policy test exercises slot boundaries, incomplete rounds, one-sided reveals, normal settlement, and ties. It runs the same policy functions used by the program; it does not run a validator or measure throughput.

## Repeat the Betanet tests

Use three distinct, activated **file-backed Betanet test keys** in the Thru CLI. Do not use a mainnet key. Requires Node.js 22+ and curl. The runner only sends to the official Betanet endpoint; it caps the number of submissions and stops on an unexpected result or rate limit.

```sh
npm ci --ignore-scripts
export BIDSEAL_CONFIRM_BETANET=1
export BIDSEAL_BIDDER_A=your-betanet-bidder-a
export BIDSEAL_BIDDER_B=your-betanet-bidder-b
export BIDSEAL_SETTLER_ALIAS=your-betanet-third-account
node scripts/betanet-run.mjs smoke
node scripts/betanet-run.mjs two-reveal
node scripts/betanet-run.mjs compare
```

The comparison runs matched pairs: both commits update one round, or one commit updates each of two independent rounds. Each arm uses the same bidder identities, program, resource limits, and submission path. Round setup is outside the timer. Results include transaction signatures, execution costs, and inclusion slots fetched from RPC. Client timing includes network and response buffering. Same-slot inclusion does not prove parallel execution, and the sample cannot establish maximum TPS.

See the [measured Betanet comparison](evidence/BETANET-V2-COMPARISON.md) and its raw receipts.
