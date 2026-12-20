# Shaadi Seating Solver

Seat every wedding guest in seconds: elders near the heaters, wheelchair users at accessible tables, households together, feuding relatives apart. Built for the WeMakeDevs x AWS Builder Center Winter Hacks, December 2026.

- Demo video: https://youtu.be/F159bglAXvs
- Live app: https://main.d173emqz87pvbh.amplifyapp.com
- Judge view: add `?demo=1` to the app URL to show a panel of the AWS activity behind each action.

## Features

- **Events list.** Each event has an end date. Its data is deleted 7 days after that date (DynamoDB TTL).
- **Hall editor.** Tables, seats per table, warm or draughty, accessible. All of it can be edited after the event is created.
- **Guests.** Import a CSV (households, groups, elder and wheelchair tags), browse by tab, search, add and remove guests, and handle late RSVPs.
- **Rules.** Keep-apart and keep-together rules between guests.
- **Solve.** Four solver runs go in parallel on AWS Step Functions (Express workflow, Map state) with different seeds, and the best-scoring plan is kept.
- **Pin guests** to a table on the plan.
- **Recalculate keeping seats.** Re-solve with as few moves as possible. The app shows which guests moved and which were added.
- **Drag to edit** the plan, with a live score.
- **Export and share.** CSV export, printable table cards, and a read-only share link.
- **Plain-English rules with Amazon Bedrock.** Built behind a switch (`AiRulesEnabled`). It is disabled for now, pending AWS account verification.

The solver is a heuristic (greedy start, then simulated annealing). It does not prove a plan is the best possible.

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
  pick --> ddb
  lapi -.-> xray["X-Ray"]
  map -.-> xray
  lapi -.-> logs["CloudWatch Logs"]
  map -.-> logs
```

The browser loads the React app from Amplify Hosting and calls the API. Lambda handlers read and write one DynamoDB table. "Find seating plan" starts a Step Functions Express execution. Its Map state runs four solver Lambdas, PickBest stores the best plan, and the browser polls until the plan is ready. Lambda is Python 3.12 on arm64, with X-Ray tracing on and CloudWatch Logs kept for 7 days.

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

`video/` holds a Remotion project that renders a 2:50 explainer from real app footage. See `video/README.md` for the render commands and `video/ATTRIBUTION.md` for credits.

## AI tools used

Built with Claude Code (Anthropic), using Claude Opus, Sonnet and Haiku agents to write and test the code. The human author drove the project from the very beginning: the idea and the problem it solves, the features (events with auto-delete, late RSVP re-seating, pins, drag editing, share and print, voice and plain-English rules, the Chaos Cap), the design direction and layout choices, the order of work and the scope decisions. They tested the live app throughout and sent changes back, recorded the video and voiceover, and made every submission decision.

## License

MIT, see `LICENSE`. All guest names in the sample data are fictional.
