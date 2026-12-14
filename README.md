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

The deadlines are read from the executing block's slot, not from the submitter's transaction header. Finalized and cancelled rounds reject further changes. Amounts are positive little-endian u64 values. A commitment is SHA-256 of `"BSL2" || round_pubkey || bidder_pubkey || bid_u64_le || salt_32`. Use a fresh cryptographically random 32-byte salt for each commit.

The [ABI](program/bidseal.abi.yaml) describes the instruction payloads and the round account. Outcome values are 0 (open), 1 (A wins), 2 (B wins), and 3 (cancelled).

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
node scripts/betanet-run.mjs compare
```

The comparison runs matched pairs: both commits update one round, or one commit updates each of two independent rounds. Each arm uses the same bidder identities, program, resource limits, and submission path. Round setup is outside the timer. Results include transaction signatures, execution costs, and inclusion slots fetched from RPC. Client timing includes network and response buffering. Same-slot inclusion does not prove parallel execution, and the sample cannot establish maximum TPS.
