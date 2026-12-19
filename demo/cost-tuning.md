# Solver Lambda memory tuning (T25)

Method: `make deploy SOLVER_MEMORY=<n>`, then `scripts/bench_lambda_memory.py` runs 3 solves (demo fixture, 120 guests, 4 seeds each = 12 worker invocations), reading billed duration and max memory from the solve-worker REPORT lines. Express workflow, ap-south-1, arm64.

Price used: 0.0000133334 USD per GB-s (Lambda arm64 duration price; UNVERIFIED for ap-south-1, the pricing page was not read). Request charges and Step Functions Express charges are the same for every setting and excluded.

| memory MB | median billed ms | max memory used MB | GB-s per solve (4 workers) | cost per 1000 solves (USD) | user wait (median of 3, s) |
|---|---|---|---|---|---|
| 1024 | 409.5 | 96 | 1.638 | 0.0218 | about 1.5 (see note) |
| 1769 | 237.0 | 96 | 1.638 | 0.0218 | 1.85 |
| 3008 | 196.5 | 99 | 2.309 | 0.0308 | 2.45 |

Note: this host's TLS handshakes often stall 30 s, which inflates some client-side polls (the 1024 median read 32.6 s because 2 of 3 polls stalled; its unstalled solve took 1.5 s). The median billed ms is unaffected.

Decision: 1024 and 1769 cost the same per solve (more vCPU cancels the higher memory price) and both stay far under 5 s. The tie goes to lower latency, so `SolverMemory` default stays 1769. 3008 costs 41% more with no meaningful gain. Max memory used is about 100 MB, so memory only matters for CPU share.
