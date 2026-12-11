"""Career Health Checkup scoring: fixed points, never the AI."""
import pytest

from app.career_checkup import content as C
from app.career_checkup import service

ALL_C = {q: "c" for q in C.QUESTION_ORDER}
ALL_A = {q: "a" for q in C.QUESTION_ORDER}

SAMPLE_CHECK = [{"id": "P01", "area": "apt", "text": "2 + 2?", "explain": "",
                 "options": [{"id": "a", "text": "4"}, {"id": "b", "text": "5"}], "answer": "a"}]


def test_top_answers_is_100_job_ready():
    r = service.score(ALL_C, {})
    assert r["total"] == 100
    assert r["band"] == "job_ready"
    assert r["reality"] == [] and r["proof_total"] == 0


def test_lowest_answers_is_0_not_ready():
    r = service.score(ALL_A, {})
    assert r["total"] == 0
    assert r["band"] == "not_ready"


def test_area_score_is_the_self_rating_out_of_20():
    r = service.score({**ALL_C, "Q03": "b", "Q04": "a"}, {})
    assert r["areas"]["apt"] == 5
    assert r["areas"]["tech"] == 20


def test_no_check_questions_are_asked():
    assert C.PROOF == []
    assert service.public_config()["proof"] == []


def test_check_questions_still_work_if_added_back(monkeypatch):
    monkeypatch.setattr(C, "PROOF", SAMPLE_CHECK)
    over = service.score(ALL_C, {"P01": "b"})
    assert over["areas"]["apt"] == 14  # 20 x 0.7 + 0 x 0.3
    assert over["reality"][0]["kind"] == "overrated"
    under = service.score(ALL_A, {"P01": "a"})
    assert under["reality"][0]["kind"] == "underrated"


def test_worry_breaks_ties_for_priorities():
    r = service.score(ALL_A, {}, worry="career")
    assert r["priorities"][0] == "proj"


def test_missing_answer_is_refused():
    answers = dict(ALL_C)
    del answers["Q05"]
    with pytest.raises(service.CheckupError):
        service.score(answers, {})


@pytest.mark.parametrize("total,band", [(0, "not_ready"), (44, "not_ready"), (45, "developing"),
                                        (69, "developing"), (70, "almost_ready"), (85, "job_ready")])
def test_bands_match_job_readiness(total, band):
    assert service.band_for(total) == band


def test_base_report_recommends_agents_for_weak_areas():
    r = service.score({**ALL_C, "Q03": "a", "Q04": "a"}, {})
    rep = service.base_report(r, {"name": "Priya S"})
    assert r["priorities"][0] == "apt"
    assert rep["agents"][0]["id"] == "aptitude-trainer"
    assert len(rep["actions"]) == 3 and len(rep["plan"]) == 4


def test_config_never_sends_points():
    cfg = service.public_config()
    assert all("points" not in o for q in cfg["questions"] for o in q["options"])
