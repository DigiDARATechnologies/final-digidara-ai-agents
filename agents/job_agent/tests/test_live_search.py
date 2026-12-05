"""Live job search for a chat the portal has nothing for."""
from unittest.mock import patch

from job_agent import free_plan, live_search


def setup_function():
    live_search._recent.clear()


def test_the_first_configured_provider_with_results_is_used_and_saved():
    with (patch.object(live_search.adzuna, "is_configured", return_value=True),
          patch.object(live_search.jsearch, "is_configured", return_value=True),
          patch.object(live_search.prlabs, "is_configured", return_value=False),
          patch.object(live_search.adzuna, "fetch_and_normalize", return_value=[{"external_id": "adzuna:1"}]) as az,
          patch.object(live_search.jsearch, "fetch_and_normalize") as js,
          patch.object(live_search, "_store", return_value=1) as store):
        result = live_search.fetch_live("Data Analyst", "Madurai")
    assert result == {"provider": "adzuna", "stored": 1, "fetched": 1}
    assert az.call_args[0][:2] == ("Data Analyst", "Madurai")
    js.assert_not_called()
    store.assert_called_once()


def test_a_full_free_plan_or_a_failure_moves_on_and_the_same_search_is_not_repeated_soon():
    with (patch.object(live_search.adzuna, "is_configured", return_value=True),
          patch.object(live_search.jsearch, "is_configured", return_value=True),
          patch.object(live_search.prlabs, "is_configured", return_value=True),
          patch.object(live_search.adzuna, "fetch_and_normalize", side_effect=free_plan.FreePlanLimitReached("full")),
          patch.object(live_search.jsearch, "fetch_and_normalize", side_effect=RuntimeError("down")),
          patch.object(live_search.prlabs, "fetch_and_normalize", return_value=[{"external_id": "prlabs:1"}]) as pr,
          patch.object(live_search, "_store", return_value=1)):
        assert live_search.fetch_live("Data Analyst", None)["provider"] == "prlabs"
        assert pr.call_args[0][:2] == ("Data Analyst", "India")
        # Asked again straight away: nothing is fetched (cooldown).
        assert live_search.fetch_live("data analyst", "india")["provider"] is None
        assert pr.call_count == 1


def test_a_chat_never_waits_for_a_free_plan_window():
    try:
        live_search._no_wait(5)
        raise AssertionError("must not wait")
    except free_plan.FreePlanLimitReached:
        pass
