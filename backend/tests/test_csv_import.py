import pytest

from seating.csv_import import MAX_GUESTS, parse_guests_csv, summarize_guests
from seating.errors import ValidationError


def _code(text: str) -> ValidationError:
    with pytest.raises(ValidationError) as ei:
        parse_guests_csv(text)
    return ei.value


def test_headers_trimmed_case_insensitive_extra_columns_ignored():
    text = " Name , HOUSEHOLD,Extra, Group ,TAGS\nA,H1,zzz,G1,elder\n"
    [g] = parse_guests_csv(text)
    assert (g.name, g.household, g.group, g.tags) == ("A", "H1", "G1", frozenset({"elder"}))


def test_bom_stripped():
    [g] = parse_guests_csv("﻿name\nA\n")
    assert g.name == "A"


def test_crlf_accepted():
    gs = parse_guests_csv("name,group\r\nA,G\r\nB,\r\n")
    assert [(g.name, g.group) for g in gs] == [("A", "G"), ("B", None)]


def test_quoted_name_with_comma():
    [g] = parse_guests_csv('name,household\n"Sharma, Ramesh (Ramesh Mama)",Ramesh Sharma family\n')
    assert g.name == "Sharma, Ramesh (Ramesh Mama)"
    assert g.household == "Ramesh Sharma family"


def test_blank_lines_skipped():
    gs = parse_guests_csv("name,group\nA,G\n\n , \nB,G\n")
    assert [g.name for g in gs] == ["A", "B"]
    assert [g.id for g in gs] == ["g001", "g002"]


def test_devanagari_name_kept():
    [g] = parse_guests_csv("name\nकमला देवी\n")
    assert g.name == "कमला देवी"


def test_tags_parsed_case_and_spaces():
    [g] = parse_guests_csv("name,tags\nA,Elder; WHEELCHAIR\n")
    assert g.tags == frozenset({"elder", "wheelchair"})


def test_empty_tags_and_fields_are_none():
    [g] = parse_guests_csv("name,household,group,tags\nA, , ,;;\n")
    assert g.household is None and g.group is None and g.tags == frozenset()


def test_unknown_tag_bad_row_line_number():
    e = _code("name,tags\nA,elder\nB,vegan\n")
    assert e.code == "CSV_BAD_ROW"
    assert e.message.startswith("line 3: ")


def test_empty_name_bad_row():
    e = _code("name,group\n ,G\n")
    assert e.code == "CSV_BAD_ROW"
    assert e.message.startswith("line 2: ")


def test_long_name_bad_row():
    assert _code("name\n" + "x" * 61 + "\n").code == "CSV_BAD_ROW"
    [g] = parse_guests_csv("name\n" + "x" * 60 + "\n")
    assert len(g.name) == 60


def test_long_household_bad_row():
    assert _code("name,household\nA," + "h" * 41 + "\n").code == "CSV_BAD_ROW"


def test_missing_name_column():
    assert _code("household,group\nH,G\n").code == "CSV_MISSING_NAME_COLUMN"


def test_empty_text_and_header_only():
    assert _code("").code == "CSV_EMPTY"
    assert _code("name,household\n").code == "CSV_EMPTY"


def test_too_many_rows():
    rows = "".join(f"Guest {i}\n" for i in range(MAX_GUESTS + 1))
    assert _code("name\n" + rows).code == "CSV_TOO_MANY_ROWS"
    ok = "".join(f"Guest {i}\n" for i in range(MAX_GUESTS))
    assert len(parse_guests_csv("name\n" + ok)) == MAX_GUESTS


def test_ids_sequential():
    gs = parse_guests_csv("name\nA\nB\nC\nA\n")
    assert [g.id for g in gs] == ["g001", "g002", "g003", "g004"]


def test_summarize_guests():
    text = (
        "name,household,group,tags\n"
        "A,Sharma ,Bride,elder;wheelchair\n"
        "B,sharma,Bride,\n"
        "C,,Groom,elder\n"
        "D,Verma,,\n"
    )
    assert summarize_guests(parse_guests_csv(text)) == {
        "guests": 4,
        "households": 2,
        "groups": 2,
        "elders": 2,
        "wheelchair": 1,
    }
