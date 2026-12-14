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
