import os

import pytest

os.environ["TABLE_NAME"] = "test-table"
os.environ["AWS_REGION"] = "ap-south-1"
os.environ["STATE_MACHINE_ARN"] = "arn:aws:states:ap-south-1:000000000000:stateMachine:fake-solve"

from api import deps  # noqa: E402
from fakes import FakeRepo, FakeSfn  # noqa: E402


@pytest.fixture
def repo():
    r = FakeRepo()
    deps.set_repo(r)
    yield r
    deps.set_repo(None)


@pytest.fixture
def sfn():
    s = FakeSfn()
    deps.set_sfn(s)
    yield s
    deps.set_sfn(None)
