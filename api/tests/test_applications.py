import datetime as dt

from sqlalchemy import text

from app.db import get_engine

from .conftest import HALCYON, LUMEN, NORTHWIND


async def _create(client, **extra):
    body = {"title": "Product Designer", "company_name": "Acme Robotics", **extra}
    r = await client.post("/applications", json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def test_create_reuses_company_case_insensitively(client):
    a = await _create(client, company_name="halcyon labs")
    assert a["company"]["name"] == "Halcyon Labs"
    assert a["stage"] == "saved"
    assert [e["to_stage"] for e in a["stage_history"]] == ["saved"]


async def test_applied_creates_follow_up_and_interview_drops_it(client):
    a = await _create(client)
    r = await client.post(f"/applications/{a['id']}/stage", json={"to": "applied"})
    assert r.status_code == 200
    applied = r.json()
    today = dt.date.fromisoformat((await client.get("/pipeline")).json()["today"])
    assert applied["applied_on"] == today.isoformat()
    assert applied["follow_up_on"] == (today + dt.timedelta(days=7)).isoformat()
    follow_ups = [t for t in applied["tasks"] if t["kind"] == "follow_up"]
    assert len(follow_ups) == 1 and follow_ups[0]["due_on"] == applied["follow_up_on"]

    r = await client.post(f"/applications/{a['id']}/stage", json={"to": "interview"})
    assert [t for t in r.json()["tasks"] if t["kind"] == "follow_up"] == []
    assert [e["to_stage"] for e in r.json()["stage_history"]] == ["saved", "applied", "interview"]


async def test_closing_needs_a_reason_and_hides_tasks(client):
    r = await client.post(f"/applications/{LUMEN}/stage", json={"to": "closed"})
    assert r.status_code == 422
    r = await client.post(f"/applications/{LUMEN}/stage", json={"to": "closed", "close_reason": "rejected"})
    assert r.status_code == 200 and r.json()["close_reason"] == "rejected"
    planner = (await client.get("/planner")).json()
    titles = [
        i["application"]["company_name"] for d in planner["days"] for i in d["items"] if i["application"]
    ]
    assert "Lumen Health" not in titles
    assert (
        await client.post(f"/applications/{LUMEN}/stage", json={"to": "closed", "close_reason": "rejected"})
    ).status_code == 409


async def test_scheduling_an_interview_moves_saved_to_interview(client):
    a = await _create(client)
    r = await client.post(
        f"/applications/{a['id']}/interviews",
        json={"title": "Recruiter screen", "kind": "phone", "starts_at": "2030-01-05T15:00:00Z"},
    )
    assert r.status_code == 201 and r.json()["round"] == 1
    detail = (await client.get(f"/applications/{a['id']}")).json()
    assert detail["stage"] == "interview"
    assert detail["next_interview"]["title"] == "Recruiter screen"


async def test_offer_upsert_adds_deadline_task(client):
    r = await client.put(
        f"/applications/{HALCYON}/offer",
        json={"base_salary": 180000, "respond_by": "2030-02-01", "status": "pending"},
    )
    assert r.status_code == 200
    detail = (await client.get(f"/applications/{HALCYON}")).json()
    assert detail["stage"] == "offer"
    assert any(t["kind"] == "deadline" and t["due_on"] == "2030-02-01" for t in detail["tasks"])


async def test_notes_and_contacts(client):
    r = await client.post(
        f"/applications/{NORTHWIND}/notes", json={"body_md": "Ask about the equity refresh."}
    )
    assert r.status_code == 201
    note_id = r.json()["id"]
    r = await client.post(
        f"/applications/{NORTHWIND}/contacts",
        json={"relation": "recruiter", "contact": {"name": "Jo Park", "email": "jo@northwind.example"}},
    )
    assert r.status_code == 201
    contact_id = r.json()["contact"]["id"]
    detail = (await client.get(f"/applications/{NORTHWIND}")).json()
    assert detail["notes"][0]["body_md"] == "Ask about the equity refresh."
    assert detail["contacts"][0]["contact"]["company"]["name"] == "Northwind"

    assert (await client.patch(f"/notes/{note_id}", json={"pinned": True})).json()["pinned"] is True
    assert (await client.delete(f"/applications/{NORTHWIND}/contacts/{contact_id}")).status_code == 204
    assert (await client.delete(f"/notes/{note_id}")).status_code == 204
    detail = (await client.get(f"/applications/{NORTHWIND}")).json()
    assert detail["contacts"] == [] and all(n["id"] != note_id for n in detail["notes"])


async def test_tasks_toggle_and_validation(client):
    r = await client.post(
        "/tasks", json={"title": "Update portfolio site", "kind": "other", "due_on": "2030-01-01"}
    )
    assert r.status_code == 201
    task = r.json()
    done = (await client.patch(f"/tasks/{task['id']}", json={"done": True})).json()
    assert done["completed_at"] is not None
    undone = (await client.patch(f"/tasks/{task['id']}", json={"done": False})).json()
    assert undone["completed_at"] is None
    bad = await client.post(
        "/applications", json={"title": "X", "company_name": "Y", "pay_min": 10, "pay_max": 5}
    )
    assert bad.status_code == 422


async def test_other_users_rows_are_invisible(client):
    async with get_engine().begin() as conn:
        await conn.execute(text("insert into profiles (id) values ('someone-else')"))
        await conn.execute(
            text(
                "insert into companies (id, user_id, name) values "
                "('90000000-0000-0000-0000-000000000001', 'someone-else', 'Secret Co')"
            )
        )
        await conn.execute(
            text(
                "insert into applications (id, user_id, company_id, title) values "
                "('90000000-0000-0000-0000-000000000002', 'someone-else', "
                "'90000000-0000-0000-0000-000000000001', 'Hidden role')"
            )
        )
    assert (await client.get("/applications/90000000-0000-0000-0000-000000000002")).status_code == 404
    assert (await client.get("/search", params={"q": "Hidden"})).json()["applications"] == []


async def test_archive(client):
    assert (await client.delete(f"/applications/{LUMEN}")).status_code == 204
    assert (await client.get(f"/applications/{LUMEN}")).status_code == 404
    assert (await client.get("/pipeline")).json()["counts"]["applied"] == 2
