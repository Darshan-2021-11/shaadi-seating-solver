# Shaadi Seating Solver

Seat every wedding guest in seconds: elders near the heaters, wheelchair users at accessible tables, households together, feuding uncles apart. Built for the WeMakeDevs x AWS Builder Center Winter Hacks, December 2026.

- Demo video: TODO(H07)
- Live app: https://main.d173emqz87pvbh.amplifyapp.com

UI follows our own "Bold contrast" direction D (Archivo, black, yellow and blue); no third-party assets copied.

## What it does

- Create an event from a hall layout: tables, seats, warm or draughty, wheelchair space.
- Import a guest CSV (households, groups, elder and wheelchair tags) and search the list.
- Add and delete "keep apart" and "keep together" rules.
- Find a seating plan: four solvers run in parallel on AWS Step Functions and the best-scoring plan is shown on a seating chart.

## Architecture

See ARCHITECTURE.md.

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

The solver is a heuristic (greedy start plus simulated annealing, four seeds in parallel).

## Run it yourself

Prerequisites: an AWS account with CLI credentials for ap-south-1, the AWS SAM CLI, uv, and Node.js 22.

```bash
make test             # run backend and frontend tests
make deploy           # build and deploy the sandbox stack to ap-south-1
make smoke            # quick health check against the deployed API
make e2e              # end-to-end demo run with the fixture wedding
make frontend-deploy  # build the frontend against the deployed API and publish it
make destroy          # delete the sandbox stack
```

## AWS services used

- Amplify Hosting: serves the React app.
- API Gateway HTTP API: JSON routes, CORS, throttling.
- AWS Lambda (Python 3.12, arm64): API handlers and solver steps.
- AWS Step Functions (Standard, Map): four parallel solvers, then PickBest.
- Amazon DynamoDB (on-demand, TTL): events, guests, rules, solve results; data expires after 30 days.
- Amazon CloudWatch Logs: structured logs, 7-day retention.
- AWS SAM / CloudFormation: infrastructure as code.
- AWS Budgets: monthly cost alert.

Region: ap-south-1.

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

## Licence and credits

MIT, see LICENSE.

Third-party software: React, React DOM, Vite, Vitest, Testing Library, typescript-eslint (MIT); TypeScript (Apache-2.0); boto3 (Apache-2.0); pytest (MIT); ruff (MIT). All guest names in the sample data are fictional.
