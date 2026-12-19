# Shaadi Seating Solver task runner. Run every target from the repo root.
.RECIPEPREFIX = >
SHELL := /bin/bash
AWS_REGION ?= ap-south-1
STAGE ?= sandbox
AI_RULES ?= false
STACK_NAME ?= shaadi-seating-$(STAGE)
UVRUN := uv run --project backend --python 3.12
DEPLOY_LOCK := $(HOME)/.cache/shaadi-seating-deploy.lock
API_URL = $(shell aws cloudformation describe-stacks --stack-name $(STACK_NAME) --region $(AWS_REGION) --query "Stacks[0].Outputs[?OutputKey=='HttpApiUrl'].OutputValue" --output text 2>/dev/null)

.PHONY: lint lint-backend lint-frontend test test-backend test-frontend validate build deploy outputs api-url smoke e2e destroy frontend-build frontend-deploy secret-scan

lint: lint-backend lint-frontend

lint-backend:
> $(UVRUN) ruff check backend $$(ls -d scripts spikes 2>/dev/null)

lint-frontend:
> npm --prefix frontend run lint

test: test-backend test-frontend

test-backend:
> $(UVRUN) pytest backend/tests -q

test-frontend:
> npm --prefix frontend test -- --run

validate:
> cd backend && sam validate --lint --region $(AWS_REGION)

build:
> cd backend && sam build

WORKFLOW_TYPE ?= EXPRESS
SOLVER_MEMORY ?= 1769

deploy: build
> mkdir -p $(HOME)/.cache
> cd backend && flock -w 900 $(DEPLOY_LOCK) sam deploy --stack-name $(STACK_NAME) --region $(AWS_REGION) --parameter-overrides Stage=$(STAGE) AiRulesEnabled=$(AI_RULES) WorkflowType=$(WORKFLOW_TYPE) SolverMemory=$(SOLVER_MEMORY) --capabilities CAPABILITY_IAM --resolve-s3 --no-confirm-changeset --no-fail-on-empty-changeset

outputs:
> aws cloudformation describe-stacks --stack-name $(STACK_NAME) --region $(AWS_REGION) --query "Stacks[0].Outputs" --output table

api-url:
> @echo $(API_URL)

smoke:
> $(UVRUN) python scripts/smoke.py --stack $(STACK_NAME) --region $(AWS_REGION)

e2e:
> $(UVRUN) python scripts/demo_e2e.py --stack $(STACK_NAME) --region $(AWS_REGION) --csv demo/fixtures/sharma-verma-wedding.csv --hall demo/fixtures/hall-demo.json

destroy:
> sam delete --stack-name $(STACK_NAME) --region $(AWS_REGION) --no-prompts

frontend-build:
> test -n "$(API_URL)" && test "$(API_URL)" != "None"
> VITE_API_BASE_URL="$(API_URL)" VITE_USE_FAKE_API=0 npm --prefix frontend run build

frontend-deploy: frontend-build
> bash scripts/deploy_frontend.sh frontend/dist

secret-scan:
> bash scripts/secret_scan.sh
