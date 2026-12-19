# Shaadi Seating Solver

## Problem

Indian weddings are big. Families and wedding planners often seat 100 to 400 guests, and the seating chart is done by hand on paper. It is slow, and one mistake upsets someone.

The pain is sharpest in winter wedding season. Halls are cold. Heaters warm only some tables. Entrances are draughty. So the question is not only who sits with whom. Elders must be near heaters and away from the draught. Wheelchair users need tables with space. Some relatives must not share a table because of a family feud. Households must stay together.

This tool is for the family member or planner who needs a workable plan fast.

## What we built

A web app with a four-step flow.

1. **Hall.** Pick or edit a hall: tables, seats, and whether each table is warm, neutral or draughty and whether it has wheelchair space. A live preview shows the hall.
2. **Guests.** Upload a guest CSV. Each guest has a name, household, group and optional tags (elder, wheelchair). The app shows a summary and a client-side search over the list. The demo fixture has 120 guests, 14 elders and 2 wheelchair users.
3. **Rules.** Add "keep apart" and "keep together" rules between two guests. Rules can be deleted.
4. **Seating plan.** Press "Find seating plan". Four solvers run in parallel on AWS. The app shows the best plan on a seating chart with a scoreboard of the four seed scores, the number of broken rules, and "tables used X of Y".

In our recorded run on the demo fixture, the plan came back in 2.6 seconds with 0 hard-rule violations, and 11 of 14 elders at warm tables. After the later change requests, the end-to-end check passed again with a solve time of 4.3 seconds and the same 11 of 14 elders at warm tables. These are single runs, not benchmarks.

## How it works

```mermaid
flowchart LR
  user["Browser"] --> amp["Amplify Hosting"]
  user --> api["API Gateway HTTP API"]
  api --> lapi["Lambda API handlers"]
  lapi --> ddb[("DynamoDB")]
  lapi --> sfn["Step Functions Standard"]
  sfn --> map["Map: 4 solver Lambdas"]
  map --> pick["PickBest Lambda"]
  map --> ddb
  pick --> ddb
```

The browser loads the app from Amplify Hosting and calls the API. Lambda handlers use one DynamoDB table. "Find seating plan" starts a Step Functions execution whose Map state runs four solver Lambdas. PickBest stores the best plan, and the browser polls until it is done.

The solver in five sentences:
1. Guests in the same household, and guests joined by a "keep together" rule, become one unit that sits at one table.
2. Hard rules must hold: table capacity, households together, keep-apart pairs separate, wheelchair users at accessible tables, and no elders at draughty tables.
3. A soft score rewards group togetherness and warm tables, with elders weighted most.
4. A greedy start places the units, then simulated annealing improves the plan by moving and swapping units.
5. Four seeds run in parallel, and the plan with the best score is kept.

## AWS services and why

All resources are in ap-south-1 (Mumbai).

| Service | What it does here | Why |
|---|---|---|
| Amplify Hosting | Serves the React app at a public HTTPS URL | Simple public link without a build pipeline |
| API Gateway HTTP API | Routes JSON requests, CORS, throttling | Cheapest API Gateway type, native Lambda proxy |
| AWS Lambda (Python 3.12, arm64) | API handlers and the workflow steps, including the solver | No servers to run; arm64 is cheaper |
| AWS Step Functions (Standard, Map) | Fans out four seeded solvers, picks the best, catches failures | Shows parallel work and keeps a visual execution history |
| Amazon DynamoDB (on-demand, TTL) | Stores events, guests, rules and solve results; expires data after 30 days | No capacity planning and no idle cost. We kept it on purpose: a relational database would add idle cost and VPC overhead for one-event-at-a-time access |
| Amazon CloudWatch Logs | Structured JSON logs, 7-day retention | Debugging and showing activity |
| AWS SAM / CloudFormation | Defines the whole stack as code | One command to deploy or delete everything |
| AWS Budgets | Monthly cost alert | Guardrail against surprise spend |

## AI tools used

Built with Claude Code (Anthropic), using Claude Opus, Sonnet and Haiku agents to write and test the code. The human author drove the project from the very beginning: the idea and the problem it solves, the features (events with auto-delete, late RSVP re-seating, pins, drag editing, share and print, voice and plain-English rules, the Chaos Cap), the design direction and layout choices, the order of work and the scope decisions. They tested the live app throughout and sent changes back, recorded the video and voiceover, and made every submission decision.

## Limitations

- No user accounts. An edit key lives in the creator's browser.
- The guest list cannot be edited after import. Create a new event instead.
- Rules can be added and deleted, but a rule cannot be edited in place (delete it, then add a new one).
- The solver is a heuristic. It does not prove its plan is the best possible.
- At most 400 guests, 400 total seats and 100 rules per event. Each table has 2 to 20 seats.
- The solver does not penalise empty tables. The app shows tables used as "X of Y".
- English only.
- Data is deleted after 30 days.

## MOCK disclosures

None. Every step shown in the video runs on AWS. The MOCK register in PLAN.md is empty, and no degraded mode is recorded in decisions.md.

## Links

- Repository: https://github.com/Darshan-2021-11/shaadi-seating-solver
- Demo video: TODO(H07)
- Live app: https://main.d173emqz87pvbh.amplifyapp.com
