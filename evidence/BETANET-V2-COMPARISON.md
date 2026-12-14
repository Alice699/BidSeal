# BidSeal v2 Betanet contention comparison

This is a bounded public Betanet observation, not a throughput benchmark.
Each pair submits the same two COMMIT operations from two distinct fee payers.
In the shared arm both writes address the same round; in the independent arm
each write addresses its own round. Requests are issued concurrently, but
round initialization, signing and post-submission reads are outside the timer.

| Write target | Pairs | Successful commits | Same-slot pairs | Inclusion slot gaps | Median pair client time | Median CU per commit |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| One shared round | 2 | 4/4 | 1/2 | 1, 0 | 3.792 s | 8,504 |
| Independent rounds | 2 | 4/4 | 1/2 | 1, 0 | 3.966 s | 8,504 |

Client time measures a complete pair through the RPC transport and includes
network latency and response buffering. Inclusion gaps show ledger placement,
not runtime concurrency. The sample is too small to establish an advantage,
sustained TPS or a comparison with other chains.

The [raw JSONL](betanet-v2-comparison.jsonl) records the signatures and slots.
Regenerate the table figures with:

```sh
python3 scripts/summarize_compare.py evidence/betanet-v2-comparison.jsonl
```
