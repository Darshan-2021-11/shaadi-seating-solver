"""Benchmark the solver on the demo fixture: python scripts/bench_solver.py <csv_path> <hall_path>.

Solves seeds 1-4, picks the best plan, reruns seed 1 to check determinism, and ends with a
BENCH PASS or BENCH FAIL line (exit 1 on FAIL).
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend" / "src"))
sys.path.insert(0, str(ROOT / "scripts"))

from check_fixture import build_demo_problem  # noqa: E402
from seating.search import pick_best, solution_to_candidate, solve  # noqa: E402

SEEDS = (1, 2, 3, 4)
MIN_ELDERS_AT_WARM = 10
MAX_ELAPSED_MS = 3000


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: bench_solver.py <csv_path> <hall_path>", file=sys.stderr)
        return 2
    problem = build_demo_problem(sys.argv[1], sys.argv[2])

    solutions = []
    for seed in SEEDS:
        s = solve(problem, seed)
        solutions.append(s)
        print(
            f"seed={seed} score={s.evaluation.score} hard={s.evaluation.hard_violations} "
            f"elapsed_ms={s.elapsed_ms}"
        )
    best = pick_best([solution_to_candidate(s, problem) for s in solutions])
    m = best["metrics"]
    print(
        f"best seed={best['seed']} score={best['score']} hard={best['hardViolations']} "
        f"elders_at_warm={m['eldersAtWarm']}/{m['eldersTotal']} "
        f"with_groupmate_pct={m['withGroupmatePct']} tables_used={m['tablesUsed']}"
    )

    rerun = solve(problem, SEEDS[0])
    first = solutions[0]
    values = {
        "hard": best["hardViolations"],
        "apart_ok": int(m["apartTotal"] > 0 and m["apartSatisfied"] == m["apartTotal"]),
        "together_ok": int(m["togetherTotal"] > 0 and m["togetherSatisfied"] == m["togetherTotal"]),
        "elders_warm_ge_10": int(m["eldersAtWarm"] >= MIN_ELDERS_AT_WARM),
        "deterministic": int(
            rerun.assignment == first.assignment
            and rerun.evaluation.score == first.evaluation.score
        ),
        "under_3s": int(all(s.elapsed_ms < MAX_ELAPSED_MS for s in solutions)),
    }
    ok = values["hard"] == 0 and all(v == 1 for k, v in values.items() if k != "hard")
    fields = " ".join(f"{k}={v}" for k, v in values.items())
    print(f"BENCH {'PASS' if ok else 'FAIL'} {fields}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
