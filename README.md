<img src="frontend/public/icon-192.png" alt="Shaadi Seating Solver logo: a grid of nine tables, one warm (yellow) and one draughty (blue)" width="72" height="72" />

# Shaadi Seating Solver

Seat every wedding guest in seconds: elders near the heaters, wheelchair users at accessible tables, households together, feuding relatives apart. Built for the WeMakeDevs x AWS Builder Center Winter Hacks, December 2026.

- Demo video: https://youtu.be/Ia-NRDlbCpE
- Live app: https://main.d173emqz87pvbh.amplifyapp.com
- Judge view: add `?demo=1` to the app URL to show a panel of the AWS activity behind each action.

## Features

- **Events.** A list of active and past events. Each event has an end date, and its data is deleted automatically 7 days later (DynamoDB TTL).
- **Hall editor.** Any number of tables with their own seat counts (2 to 20), each marked warm, normal or draughty, and wheelchair-accessible or not. The hall stays editable after the event is created.
- **Guests.** CSV import with households, groups and elder or wheelchair tags; tabs and search; guests can be added and removed at any time, including late RSVPs.
- **Rules.** Keep-apart and keep-together rules between any two guests, shown as plain sentences.
- **Solve.** Four solver runs start in parallel on AWS Step Functions (Express workflow, Map state), each with a different seed, and the best-scoring plan wins.
- **Pins.** Any guest can be pinned to a table directly on the plan.
- **Recalculate keeping seats.** After a change, the plan is re-solved with as few moves as possible, and the guests who moved or were added are highlighted.
- **Chaos Cap for late RSVPs.** The organiser sets how many existing guests may change tables: 0, 10, 20, 50 or unlimited. Newly added guests never count against the cap. An exact solver (Google OR-Tools CP-SAT) returns a plan that breaks no hard rule and moves the fewest people, or proves that no such plan exists and names the smallest cap that works. The result is a preview; the live plan changes only on Accept.
- **CP-SAT safety net.** When the four annealing runs cannot meet every hard rule, CP-SAT gets 8 seconds to find a plan that does or to prove that none exists. Events that annealing already solves never call it, so it adds no cost to them.
- **Drag editing** with a live score; a table that breaks a rule turns red.
- **Export and share.** CSV export, printable table cards and a read-only share link.
- **Example events.** The Events page lists real example events on the live site, so anyone can open solved plans without creating an event.
- **Plain-English rules with Amazon Bedrock (partially done).** Built and tested behind a switch (`AiRulesEnabled`), but turned off in the live app. See [Amazon Bedrock: what happened](#amazon-bedrock-what-happened).

Normal solves use a heuristic (greedy start, then simulated annealing), which does not prove a plan is the best possible. CP-SAT is used where proofs matter: late-RSVP re-seats with a Chaos Cap, and as a fallback when the heuristic breaks a hard rule.

## Status

What is finished and what is not:

| Feature | Status |
|---|---|
| Events, hall editor, guests, rules, 4-seed solve, pins, keep-seats recalculation, drag edit, export, share | Done, live |
| Chaos Cap re-seat with preview, Accept and Discard (CP-SAT) | Done, live, shown in the video at 1:53 |
| CP-SAT fallback when the heuristic breaks a hard rule | Done, live |
| Every plan re-checked before it is saved (capacity, wheelchair, draughty elders, keep-apart, pins, all scoreboard numbers) | Done, but it reuses the solver's scoring code rather than a separate auditor |
| Solver code has no AWS imports; only `seating/cpsat.py` imports OR-Tools, and only the cpsat Lambda loads it | Done; a test that enforces it is planned |
| Protection against rule edits made while a solve is running (versioned snapshots, conditional writes) | Not done. Previews need an explicit Accept, and the app shows "plan out of date" after edits, but the server does not yet check versions |
| Plain-English and voice rules with Amazon Bedrock | Partially done: built and tested, switched off (see below) |


## Amazon Bedrock: what happened

We built plain-English rule entry: type or say "keep Ramesh Mama away from Suresh Mama", Amazon Bedrock (Nova Lite, ap-south-1) turns it into a rule, and you tick it before it is added. The Lambda, IAM permissions, route, frontend box and voice input are all in the repo, with tests.

When we tried to use it, the Bedrock console opened normally, but every model call failed. In ap-south-1 the error is `ValidationException: Operation not allowed`; in ap-southeast-1, ap-southeast-2 and ap-northeast-1 it is `AccessDeniedException: Your account is currently being verified`. `GetFoundationModelAvailability` reports `authorizationStatus: NOT_AUTHORIZED` for every model, while our IAM policy allows `bedrock:*` and the AWS Marketplace subscription actions, so the block is on the account, not our configuration. There was no estimate of how long verification would take. We opened an AWS Support case and, rather than fake the feature, shipped it behind a stack parameter, `AiRulesEnabled` (default `false`, so no Bedrock resources are deployed). When the account is verified, it is one deploy to turn on: `make deploy AI_RULES=true`.

## See it yourself

Every event below is a real event on the live app, solved by the deployed solver. They are also listed under **Example events** on the app's Events page. The links open a read-only view with the plan and scoreboard. All names are made up, and no hall uses equal tables. They were created with `scripts/make_showcase.py` and `scripts/make_showcase_more.py`.

| Scenario | What you should see | Link |
|---|---|---|
| Demo wedding: 120 guests, 14 tables of 6 to 14 seats | Plan from the 4 annealing runs, 0 hard rules broken | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/r161girdvyS0qq9o3B0scg?t=mWs1c0lUo7ztJg94claI_hT8mkD0aOxVqu7eQcd_DMA) |
| Same wedding after 4 late guests, Chaos Cap 10 (CP-SAT) | New guests seated, 0 existing guests moved | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/ajOLWZ-GKrNWX7OU35fhew?t=24eM-uSQPROOgIobVTdmUbnznRbBz-PFGFUZUcxCOuY) |
| Tight hall: tables of 7 and 5, late family of 4 | Cap 0 was proven impossible ("No plan fits with at most 0 people moving. Try 10."); with cap 10 only 2 guests moved | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/7NsalWW1rhOthn8KTX8hoA?t=hfzPYjUI1-jGUBJmRSyiE8b2imr6QZXAbdeiS19_sqc) |
| Impossible hall: tables of 4 and 2, two families of 3 | The CP-SAT fallback proved no seating fits; the scoreboard says so and shows the best attempt | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/Cb6VRHVsHqQVFartpM3Tgg?t=R2UFu8tSzyK1bqBkc0SavNgkOygssQWcF_7nKM8Tdxw) |
| Haldi morning: 48 guests, 7 tables of 6 to 10 seats, 2 apart and 2 together rules | Plan with 0 hard rules broken | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/MyPj2GkQ0EJQKIcuXuRL-w?t=Gn372x9xddz43l2vEXz0UsDawsVKXce48gKEbWDBIYs) |
| Mehendi lunch: 90 guests, 11 tables of 6 to 12 seats, 4 apart and 3 together rules, then a late family of 4 with Chaos Cap 20 | 0 hard rules broken; late family seated with 0 existing guests moved | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/xYX7Rz-ddfLpid_ZX8OKgg?t=76jApe0Jm_LgZspIIzXofc1FClLU_-KlSs2B0OY_bEc) |
| Sangeet night: 220 guests, 23 tables of 8 to 14 seats, 10 apart and 6 together rules | Plan with 0 hard rules broken | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/NyPMG4fGt-3oMolSPunRHg?t=oKNZsm5-I3RoNjBTMkuscDo-BfHfOjS2V67NhrqfSWI) |
| Reception: 390 guests, 40 tables of 8 to 12 seats (400 seats, the maximum), 20 apart and 10 together rules | 1 hard rule broken: one wheelchair user at a table without wheelchair space. The CP-SAT fallback ran but hit its 8-second limit, so the plan is shown with that violation listed and a time-out note. This is a known limit at the largest size | [open](https://main.d173emqz87pvbh.amplifyapp.com/#/v/5HmtManRHQRYDTL8_NaZYw?t=Kdd6JcHgt-IAPucDbUA8OmCk8KSSoEiEi2T0o8b-ncU) |

To try the Chaos Cap yourself: create an event, upload `demo/fixtures/sharma-verma-wedding.csv`, find a plan, add a late guest under Guests, then open Plan and pick a value under "Most people allowed to change tables". The example events end in February 2027, and their data is deleted 7 days after that.

## Architecture

Region: ap-south-1. One SAM template defines everything: `backend/template.yaml`.

```mermaid
flowchart LR
  user["Browser"] --> amp["Amplify Hosting"]
  user --> api["API Gateway HTTP API"]
  api --> lapi["Lambda API handlers"]
  lapi --> ddb[("DynamoDB single table, TTL")]
  lapi --> sfn["Step Functions EXPRESS"]
  sfn --> map["Map x4: solve worker Lambdas"]
  map --> pick["PickBest Lambda"]
  pick --> choice{"Hard rule broken?"}
  choice -- no --> ddb
  choice -- yes --> cpsat["CP-SAT Lambda (OR-Tools layer)"]
  cpsat --> ddb
  lapi --> cpsat
  lapi -.-> xray["X-Ray"]
  map -.-> xray
  lapi -.-> logs["CloudWatch Logs"]
  map -.-> logs
```

The browser loads the React app from Amplify Hosting and calls the API. Lambda handlers read and write one DynamoDB table. "Find seating plan" starts a Step Functions Express execution. Its Map state runs four solver Lambdas and PickBest keeps the best plan. If that plan still breaks a hard rule, a Choice state calls the CP-SAT Lambda before the result is stored; otherwise it is stored straight away. The browser polls until the plan is ready. Chaos Cap previews call the CP-SAT Lambda directly from the API. Lambda is Python 3.12 on arm64, with X-Ray tracing on and CloudWatch Logs kept for 7 days.

### How a solve runs

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API Gateway + Lambda
  participant S as Step Functions Express
  participant W as 4 solve workers (Lambda)
  participant P as PickBest (Lambda)
  participant D as DynamoDB
  B->>A: POST /events/{id}/solves
  A->>D: write SOLVE# run (RUNNING)
  A->>S: start execution
  S->>W: Map: seeds 1-4 in parallel
  W->>D: read hall, guests, rules (and the previous plan for a late RSVP)
  W-->>P: 4 candidate plans with scores
  opt best plan breaks a hard rule
    P->>S: Choice: call CP-SAT Lambda (8 s)
  end
  P->>D: write best plan (DONE)
  B->>A: GET /solves/{runId} (poll)
  A-->>B: plan, scoreboard, violations
```

## The seating algorithm

The main solver lives in `backend/src/seating/search.py` and `scoring.py` (plain Python, no dependencies). It is a heuristic: it finds a good plan fast but does not prove the plan is the best possible one. The exact CP-SAT solver used for late RSVPs and as a fallback is described further down.

**1. Group guests into units.** Guests of the same household, and guests joined by a "keep together" rule, are merged into one unit (union-find). The solver only ever moves whole units, so families are never split.

**2. Score a plan.** Each table gets a score; the plan's score is the sum.

| Rule | Type | Weight |
|---|---|---|
| Table over capacity, wheelchair user at a table without wheelchair space, elder at a draughty table, "keep apart" pair at one table, pinned guest off their table | hard | -1000 each |
| Elder at a warm table | soft | +6 |
| Any guest at a warm table | soft | +1 |
| Guest at a draughty table | soft | -1 |
| Pair of guests from the same group at one table | soft | +1 |
| Late RSVP re-seat: an existing guest moved from their old table | soft | -6 each |

Hard rules are scored with a big penalty rather than forbidden, so the solver always returns a plan. If a hard rule cannot be met (for example more wheelchair users than wheelchair seats), the plan lists the exact violations instead of failing silently.

**3. Greedy start.** Units that are hardest to place go first: wheelchair users, then elders, then larger units. Each goes to the table that gains the most score without breaking a hard rule. Pinned units start at their pin table and never move. For a late RSVP, everyone starts at their old table and only the new guests are placed greedily.

**4. Simulated annealing.** 20,000 random steps: move one unit to another table, or swap two units. A step that improves the score is kept; a worse step is sometimes kept, with a probability that falls as the "temperature" cools from 2.0 to 0.01, so the search can escape local dead ends. The best plan seen is returned.

**5. Four seeds in parallel.** Step Functions runs the same search with seeds 1 to 4 in four Lambdas at once and keeps the highest score. A run is deterministic for a given seed, so a plan can be reproduced.

### Why it handles 400 guests

The app allows up to 400 guests and 400 seats per event (2 to 20 seats per table), which covers most Indian wedding receptions. The search scales well to that size because:

- **The step count is fixed.** It always runs 20,000 steps, whatever the guest count.
- **Each step is cheap.** A move or swap changes two tables, and only those two tables are re-scored. The cost of a step depends on table size (at most 20 guests), not on how many guests there are.
- **Units shrink the problem.** 400 guests in households of 3 to 5 become roughly 100 units to place.
- **Hard cases go first.** The greedy start places wheelchair users, elders and big families first, so the annealing begins from a sensible plan.

Measured on the deployed stack (Lambda 1769 MB, arm64, ap-south-1), 3 solves of each size, 4 workers per solve, read from the solve-worker `REPORT` lines in CloudWatch:

| Event | Tables | Median billed time per worker | Slowest worker | Max memory used | Hard rules broken |
|---|---|---|---|---|---|
| 120 guests (demo wedding) | 14 x 10 | 277 ms | 716 ms (first, cold) | 97 MB | 0 |
| 400 guests (synthetic, 10 wheelchair tables, 20 keep-apart rules) | 40 x 10 | 297 ms | 377 ms | 97 MB | 0 |

Going from 120 to 400 guests adds about 20 ms per worker, because the step count is fixed. The four workers run at the same time, so a solve takes well under a second of compute. Memory stays under 100 MB at both sizes. The trade-off is that a bigger hall gets the same number of steps, so quality per guest drops slowly as events grow. Raising the step count for big events is a one-line change.

### CP-SAT: the Chaos Cap and the safety net

The annealing solver is fast, but it treats hard rules as big penalties, so it cannot promise a plan breaks none, and on a late RSVP it can move more people than needed. For those cases a second engine, Google OR-Tools CP-SAT, runs in its own Lambda, so the other functions stay small:

- **Hard rules are real constraints.** A unit's possible tables exclude any table that would break the wheelchair, draughty-elder or pin rules, keep-apart pairs can never share a table, and no table goes over capacity. Any plan it returns breaks zero hard rules.
- **Chaos Cap.** The number of existing guests whose table changes must be at most K. Guests who were not in the old plan never count. Within the cap it first moves as few people as possible, then maximises the same score as the annealing solver.
- **Proof of infeasibility.** If no plan fits the cap, CP-SAT says so (status `INFEASIBLE`) and the app suggests the next cap up. If it runs out of its 8-second budget without an answer, the app says that instead of guessing.
- **Fallback, not replacement.** Normal solves still use the 4 annealing runs. CP-SAT is called only for Chaos Cap re-seats, and when the best annealing plan breaks a hard rule. It starts from the annealing plan as a hint and is kept only if it is better.

Why not use CP-SAT for everything? We benchmarked a prototype of both on the same problems (local machine, same scoring):

| Test | Annealing (4 seeds) | CP-SAT |
|---|---|---|
| Full solve, 120 guests | score 543 in 0.7 s | 495 after 2 s, 550 after 10 s, not proven best after 30 s |
| Full solve, 400 guests | score 552 in 0.8 s | 383 after 2 s, 537 after 30 s |
| Late RSVP, demo wedding (4 new guests, spare seats) | 0 guests moved | 0 moved, proven best in under 0.3 s |
| Late RSVP, nearly full 400-guest hall (12 new guests) | 43 guests moved | Cap 0 and 10: proven impossible in under 1 s. Cap 20 or more: 12 moved, higher score (516 vs 331) |

So annealing stays on full solves, where it is faster and as good, and CP-SAT handles the cases where a guarantee or a proof is worth the extra time.

**Why annealing first, CP-SAT as the fallback (cost).** A normal solve runs 4 annealing workers at 1769 MB for about 0.24 s each: roughly 1.6 GB-s, about $0.02 per 1000 solves. Running CP-SAT first would need about 10 s at 3008 MB to reach the same score on the 120-guest wedding: roughly 29 GB-s, about 18 times the cost, and it still could not prove the plan best. So CP-SAT only runs when it adds something annealing cannot: a guarantee that no hard rule is broken, a Chaos Cap re-seat (fast, because most guests stay fixed), or a proof that no plan exists. In the live runs the fallback fired on 0 of 3 demo solves and on 1 of 8 showcase events (the 390-guest reception). Dollar figures are estimates: the Lambda price per GB-s is not verified for ap-south-1, and the CP-SAT full-solve timing comes from the local prototype.

OR-Tools (about 184 MB unpacked, aarch64 wheels) lives in its own Lambda layer, used only by the `cpsat` function. A preview is stored as a `SOLVE#` item with status `PREVIEW` and never shows as the plan; Accept writes a new plan, and is refused (409) if the guests, hall, rules or plan changed since the preview.

Measured on the deployed stack (cpsat function 3008 MB, arm64, ap-south-1) with the live check `scripts/check_chaos_cap.py`, which uses its own small test halls:

| Case | Result |
|---|---|
| Demo wedding (120 guests) + 4 late guests, caps 0, 10, 50 | OPTIMAL, 0 existing guests moved; solver 0.03 to 0.06 s |
| Fallback on the demo wedding, 3 full solves | fired 0 of 3 times (annealing already met every rule) |
| Tight hall (2 tables of 6, 8 guests seated, late family of 4), cap 0 | INFEASIBLE proven, app suggests 10 |
| Same hall, cap 10 | OPTIMAL, 3 moved, 4 added |
| Impossible hall (two 3-seat tables, three families of 2) | fallback proved it impossible; annealing plan kept and flagged |

From the cpsat Lambda `REPORT` lines: warm calls 56 to 91 ms billed; the first (cold) call about 1.9 s, because OR-Tools loads on first use; max memory 226 to 242 MB. The 400-guest comparison above comes from the local prototype and was not re-measured on Lambda. The "CP-SAT repairs a plan that annealing got wrong" path is covered by unit tests; we could not make annealing fail on a solvable hall in the live check.

### Data model

One DynamoDB table with on-demand billing, keys `PK` and `SK`, and TTL on `expiresAt`. All items of an event share one `PK`:

- `SK = META`: the event (name, tables, end date, share token hash).
- `SK = GUESTS`: the guest list.
- `SK = CON#<id>`: one rule.
- `SK = SOLVE#...`: solve runs and their results.

### API

| Method | Route |
|---|---|
| POST | `/events` |
| GET, PATCH, DELETE | `/events/{eventId}` |
| POST | `/events/{eventId}/guests` |
| POST | `/events/{eventId}/guests/rsvp` |
| POST | `/events/{eventId}/constraints` |
| POST | `/events/{eventId}/constraints/parse` (AI rules, off by default) |
| DELETE | `/events/{eventId}/constraints/{constraintId}` |
| PUT | `/events/{eventId}/tables` |
| POST | `/events/{eventId}/tables/{tableId}/warmth` |
| POST | `/events/{eventId}/solves` |
| GET | `/events/{eventId}/solves/latest` |
| GET | `/events/{eventId}/solves/{runId}` |
| POST | `/events/{eventId}/evaluate` |
| POST | `/events/{eventId}/share` |
| POST | `/events/{eventId}/reseat-preview` (late RSVP, Chaos Cap, CP-SAT) |
| POST | `/events/{eventId}/reseat-preview/{runId}/accept` |

## Cost

`demo/cost-tuning.md` has the measurements. On the 120-guest demo fixture, three memory sizes were compared for the solver Lambda. 1769 MB was chosen: median billed time 237 ms per worker, about $0.0218 per 1000 solves (Lambda compute only). 1024 MB costs the same per solve but is slower, and 3008 MB costs about 41% more with no useful gain. The Lambda price used is not verified for ap-south-1, so treat the dollar figure as an estimate.

Ideas to cut cost further in production: keep the Express workflow (cheaper than Standard); cache results for unchanged inputs so repeat solves cost nothing; lower log retention or log less; keep the table on-demand with TTL so idle events cost nothing.

## Run it yourself

You need an AWS account with CLI credentials for ap-south-1, the AWS SAM CLI, [uv](https://docs.astral.sh/uv/) and Node.js.

```bash
make deploy           # build and deploy the sandbox stack (AI rules off; AI_RULES=true turns them on)
make smoke            # quick health check against the deployed API
make e2e              # end-to-end run with the fixture wedding in demo/fixtures
make frontend-deploy  # build the frontend against the deployed API and publish it
make destroy          # delete the stack
```

Local frontend: `npm --prefix frontend install`, then `npm --prefix frontend run dev`.

## Tests

```bash
make lint             # ruff (backend, scripts) and eslint (frontend)
make test             # pytest (backend/tests) and vitest (frontend)
make secret-scan      # fail if likely secrets are tracked
```

## Repo layout

- `backend/`: SAM template, API handlers (`src/api`), solver (`src/seating`), workflow steps (`src/workflow`), state machine, tests.
- `frontend/`: React + Vite + TypeScript app.
- `scripts/`: smoke test, live checks, benchmarks, deploy helpers.
- `demo/`: sample guest CSV and hall, cost notes, screenshots.
- `video/`: source of the Remotion explainer video (see `video/README.md`).

## Explainer video

`video/` holds a Remotion project that renders the explainer from real app footage. See `video/README.md` for the render commands and `video/ATTRIBUTION.md` for credits.

## AI tools used

Built with Claude Code (Anthropic), using Claude Opus, Sonnet and Haiku agents to write and test the code. The human author drove the project from the very beginning: the idea and the problem it solves, the features (events with auto-delete, late RSVP re-seating, pins, drag editing, share and print, voice and plain-English rules, the Chaos Cap), the design direction and layout choices, the order of work and the scope decisions. They tested the live app throughout and sent changes back, recorded the video and voiceover, and made every submission decision.

## License

MIT, see `LICENSE`. All guest names in the sample data are fictional.
