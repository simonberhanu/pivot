import datetime as dt

from .conftest import HALCYON


async def test_pipeline_counts_groups_and_upcoming(client):
    r = await client.get("/pipeline")
    assert r.status_code == 200
    data = r.json()
    assert data["counts"] == {"saved": 2, "applied": 3, "interview": 2, "offer": 1, "closed": 1}
    groups = data["groups"]
    # Interviews are ordered by the next interview time; Halcyon (in 2 days) beats Fieldnote (in 4).
    assert [c["company"]["name"] for c in groups["interview"]] == ["Halcyon Labs", "Fieldnote"]
    assert groups["interview"][0]["next_interview"]["round"] == 2
    assert groups["offer"][0]["offer"]["base_salary"] == 145000
    # Applied ordered by follow-up date.
    follow_ups = [c["follow_up_on"] for c in groups["applied"]]
    assert follow_ups == sorted(follow_ups)
    # Closed roles never appear in groups.
    assert all(c["stage"] != "closed" for g in groups.values() for c in g)
    upcoming = data["upcoming"]
    assert upcoming[0]["title"] == "Review portfolio case study"
    assert all(t["completed_at"] is None for t in upcoming)
    assert len(upcoming) <= 5


async def test_pipeline_filter_by_work_mode(client):
    data = (await client.get("/pipeline", params={"work_mode": "remote"})).json()
    cards = [c for g in data["groups"].values() for c in g]
    assert cards and all(c["work_mode"] == "remote" for c in cards)


async def test_detail_has_everything_for_the_drawer(client):
    data = (await client.get(f"/applications/{HALCYON}")).json()
    assert data["notes"][0]["pinned"] is True
    assert {c["relation"] for c in data["contacts"]} == {"recruiter", "interviewer", "referrer"}
    assert [e["to_stage"] for e in data["stage_history"]] == ["saved", "applied", "interview"]
    assert len(data["interviews"]) == 2
    assert data["description_md"].startswith("## About the role")


async def test_planner_groups_tasks_and_interviews(client):
    data = (await client.get("/planner")).json()
    today = dt.date.fromisoformat(data["today"])
    days = {d["date"]: d["items"] for d in data["days"]}
    assert [i["title"] for i in days[today.isoformat()]] == [
        "Review portfolio case study",
        "Draft questions for the panel",
    ]
    in_two = (today + dt.timedelta(days=2)).isoformat()
    kinds = {i["type"] for i in days[in_two]}
    assert kinds == {"task", "interview"}
    interview = next(i for i in days[in_two] if i["type"] == "interview")
    assert interview["time"] == "14:00:00"  # shown in the profile's time zone
    assert data["completed_this_week"] == 1


async def test_search(client):
    data = (await client.get("/search", params={"q": "halcyon"})).json()
    assert [a["title"] for a in data["applications"]] == ["Senior Product Designer"]
    assert (await client.get("/search", params={"q": "priya"})).json()["contacts"][0]["name"] == "Priya Raman"
