# BLOCKER T17a: model evaluation cannot run (Bedrock account verification)

Failing command: `AWS_PROFILE=shaadi AWS_REGION=ap-south-1 uv run --project backend --python 3.12 python scripts/eval_parse_models.py`

Last output (also reproduced with `aws bedrock-runtime converse --model-id apac.amazon.nova-lite-v1:0`):
`AccessDeniedException ... Your account is currently being verified. Verification normally takes less than 2 hours. ... aws-verification@amazon.com`
All 6 candidates fail the same way (list-foundation-models and get-inference-profile work).

Tried: all candidates, one pass; the same error on a direct CLI call (so not a code or IAM-policy bug).
Suspected cause: new-account Bedrock verification pending.
Decision needed (orchestrator/human): wait for verification, then rerun the script and update demo/parse-eval.md and the `ParseModelId` default (+ foundation-model ARNs in template.yaml) if the winner is not nova-lite.
Everything else (steps 2-4: handler, validation, template, 195 backend tests) is done and committed.
