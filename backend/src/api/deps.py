"""Lazy singletons for AWS clients; tests inject fakes with set_repo / set_sfn."""

import boto3

from api.repo import Repo

_repo = None
_sfn = None


def get_repo():
    global _repo
    if _repo is None:
        _repo = Repo.from_env()
    return _repo


def set_repo(r) -> None:
    global _repo
    _repo = r


def get_sfn():
    global _sfn
    if _sfn is None:
        _sfn = boto3.client("stepfunctions")
    return _sfn


def set_sfn(c) -> None:
    global _sfn
    _sfn = c
