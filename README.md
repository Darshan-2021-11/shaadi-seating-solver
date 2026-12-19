# Shaadi Seating Solver

Seat every wedding guest in seconds: elders near the heaters, wheelchair users at accessible tables, households together, feuding uncles apart. Built for the WeMakeDevs x AWS Builder Center Winter Hacks, December 2026.

- Demo video: TODO(T08)
- Live app: TODO(T08)

UI inspired by user-supplied reference screenshots (designer unknown). No assets copied.

## What it does

TODO(T08)

## Architecture

See ARCHITECTURE.md.

TODO(T08)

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

TODO(T08)

## AI tools used

TODO(T08)

## Limitations

TODO(T08)

## Licence and credits

MIT, see LICENSE.

TODO(T08)
