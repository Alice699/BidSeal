# BidSeal

BidSeal is a two-bidder sealed-bid auction demo built in C for **Thru Betanet**. Each bidder commits to a salted hash and then reveals the bid. The program verifies the reveal and records the highest valid bid on-chain. Ties go to bidder A, the first bidder named at initialization.

## Verified round on Betanet

Bidder A revealed **37**, bidder B revealed **59**, and the program recorded bidder B as the winner. A reveal with the wrong salt was rejected. The bid numbers are test values, not amounts transferred.

| Artifact | Explorer |
| --- | --- |
| Program | [BidSeal program](https://scan.thru.org/address/taEm7xCK1nsq8O_85yV5ne6M9Ac5mbU1WdieidND2SSdYc?network=betanet) |
| Deployment | [Deploy transaction](https://scan.thru.org/tx/ts9pkCHpIj_xOFGFRZf1hoWIiCHEpxzXys4Umu9OfATGiEOuJ2j1fZrWuXdBgOrGNw2RPcFRvUKK72UDXtqPkuAB7K?network=betanet) |
| Round | [Auction account](https://scan.thru.org/address/taHfQ0XVGqRirhAdeaRXwp-gkivoTP3ORCbUGrMBOnTeHz?network=betanet) |
| Wrong salt | [Rejected reveal](https://scan.thru.org/tx/tsgeBJL0TWsq6IvYdWMdWJIOlxxmJ0MnmQWbYYUnGLf_dmU_AQWtd89yVdlVJdfBXTYxP0N9Y46mhMVeTMSN_eCSAn?network=betanet) |
| Settlement | [Winning bid transaction](https://scan.thru.org/tx/tsXtArUcEM85u7sbPoEr1myFDbso7fTgnpo-4zraQa2TUx6gIU-6Rl72BmSuRUo5UI5filDv7ubs10C8mmpQ1lAyI7?network=betanet) |
| ABI | [ABI account](https://scan.thru.org/address/ta5FIM4TfGk9Y9YSdToiBMQbrn9tisa0WxKTCKTRNsEhNA?network=betanet) · [Publication transaction](https://scan.thru.org/tx/tsDbD4dbutDZjJ28huZ6geOCaRQFz0QOFBNes96ppkmO8KBVu_TjwNRUc-wMvna_zpTV_ztNuJYP9XuyJekVGmCSBw?network=betanet) |

Run the read-only verifier to copy the result directly from Betanet. No wallet, API key or faucet is needed for this check:

```sh
python3 scripts/verify_round.py
```

The script requires the Thru CLI on PATH and a working Betanet RPC connection. It checks that the round account belongs to BidSeal and that the recorded winner matches the revealed bids. If your CLI lives elsewhere, pass `--cli /path/to/thru`. See [all public receipts](evidence/betanet.json) for the two commitments and successful reveals.

## Build the program

Install the Thru **v0.5.6** RISC-V toolchain and C SDK using the [DevKit guide](https://thru.org/docs/program-development/setting-up-thru-devkit/). Then:

```sh
make -C program -j1
thru abi analyze --files program/bidseal.abi.yaml
```

The image is written to `program/build/thruvm/bin/bidseal.bin`. The versioned ABI's display name is **BidSeal**; its managed program seed is `bidseal-v1`. The on-chain ABI was published separately without changing the executable program address. The instruction and state layouts were checked against bytes from the actual Betanet round.

## How the demo works

1. **Initialize:** name two distinct bidder accounts.
2. **Commit:** each bidder signs a transaction containing only a 32-byte commitment.
3. **Reveal:** after both commitments exist, the original bidder supplies their bid and 32-byte salt. The program compares the recalculated hash to the earlier commitment.
4. **Settle:** after both reveals, anyone can request settlement. The program records the winner once.

The commitment is SHA-256 of `"BSL1" || round_pubkey || bidder_pubkey || bid_u64_le || salt_32`. All instructions start with an opcode (u8) and a writable account index (little-endian u16). The layouts are described in [the ABI](program/bidseal.abi.yaml).

## What is out of scope

This is a Betanet demo, not a production auction. It has no time-based deadlines, cancellation path, deposits, payouts, refunds, frontend, or passkey integration. If a bidder does not reveal, the round cannot settle. It has not been audited or benchmarked for high throughput.
