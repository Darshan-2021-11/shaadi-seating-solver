# BLOCKER-T04a: `make lint` fails on a file outside T04a outputs

## Failing command

`make lint >/dev/null 2>&1; echo "exit=$?"` → `exit=2` (run twice; same result)

## Last lines of output (`make lint`)

```
uv run --project backend --python 3.12 ruff check backend $(ls -d scripts spikes 2>/dev/null)
E501 Line too long (105 > 100)
  --> spikes/ddb_race/race.py:81:101
   |
80 |     if successes == 1 and rejected == N - 1 and other == 0 and final_stock == 0:
81 |         print(f"SPIKE_DDB_RACE PASS successes={successes} rejected={rejected} final_stock={final_stock}")
   |                                                                                                     ^^^^^
82 |         return 0
83 |     print(
   |

Found 1 error.
make: *** [Makefile:16: lint-backend] Error 1
```

## What I tried

- Retried `make lint` once: same failure.
- `uv run --project backend --python 3.12 ruff check backend scripts` → `All checks passed!` (all T04a Python files are clean).
- `npm --prefix frontend run lint` → exit 0 (T04a frontend files are clean).
- `make test` → exit=0 (backend + 26 frontend tests, including 9 new handler tests and 3 panel tests).

## Suspected cause

`spikes/ddb_race/race.py` came to main with the T00c merge (471420a). The Makefile lints `spikes/` too, and line 81 is 105 chars (limit 100). It is not in T04a outputs, so PLAN.md §7.2 forbids me from editing it.

## Decision needed (orchestrator)

Fix line 81 of `spikes/ddb_race/race.py` (for example, split the f-string across two lines), then re-run T04a from step 8 (`make lint`, `make deploy`, `scripts/check_import.py`). Not yet run: `make deploy` and the live check. All T04a code outputs are committed on branch task/T04a.
