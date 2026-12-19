import datetime as dt

import pytest

from app.config import to_asyncpg_url
from app.services import ats
from app.services.importer import FetchError, _assert_public, html_to_markdown, parse_job_posting

from .conftest import BRIGHTLINE_SAVED

GREENHOUSE_PAGE = """
<html><head><title>Job Application for Senior Designer</title>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"JobPosting","title":"Senior Designer",
 "hiringOrganization":{"@type":"Organization","name":"Acme"},
 "datePosted":"2026-12-01",
 "employmentType":"FULL_TIME",
 "jobLocation":{"@type":"Place","address":{"addressLocality":"Austin","addressRegion":"TX"}},
 "baseSalary":{"@type":"MonetaryAmount","currency":"USD",
   "value":{"@type":"QuantitativeValue","minValue":140000,"maxValue":165000,"unitText":"YEAR"}},
 "description":"&lt;h2&gt;About&lt;/h2&gt;&lt;p&gt;Design things.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Ship&lt;/li&gt;&lt;li&gt;Learn&lt;/li&gt;&lt;/ul&gt;"}
</script></head><body></body></html>
"""

GRAPH_PAGE = """
<script type="application/ld+json">
{"@graph":[{"@type":"WebPage"},{"@type":["JobPosting"],"title":"Contract Researcher",
 "hiringOrganization":"Beta","jobLocationType":"TELECOMMUTE","employmentType":["CONTRACTOR"],
 "baseSalary":{"currency":"USD","value":{"value":80,"unitText":"HOUR"}}}]}
</script>
"""

OG_PAGE = """<html><head><meta property="og:title" content="Staff Engineer – Gamma">
<meta property="og:site_name" content="Gamma"><meta name="description" content="Build it."></head></html>"""


def test_parse_json_ld_job_posting():
    d = parse_job_posting(GREENHOUSE_PAGE, "https://jobs.example/1")
    assert (d.title, d.company_name, d.location) == ("Senior Designer", "Acme", "Austin, TX")
    assert (d.pay_min, d.pay_max, d.currency) == (140000, 165000, "USD")
    assert d.employment_type == "full_time"
    assert d.description_md == "## About\nDesign things.\n\n- Ship\n- Learn"
    assert d.posted_at == dt.datetime(2026, 12, 1, tzinfo=dt.UTC)


def test_parse_graph_remote_hourly():
    d = parse_job_posting(GRAPH_PAGE, "https://jobs.example/2")
    assert d.title == "Contract Researcher" and d.company_name == "Beta"
    assert d.work_mode == "remote" and d.location == "Remote"
    assert d.employment_type == "contract"
    assert d.pay_min == d.pay_max == 80 * 2080


def test_parse_falls_back_to_open_graph():
    d = parse_job_posting(OG_PAGE, "https://gamma.example/jobs/9")
    assert d.title == "Staff Engineer – Gamma" and d.company_name == "Gamma"
    assert d.description_md == "Build it."


def test_html_to_markdown_collapses_whitespace():
    assert html_to_markdown("<p>Hello   <b>world</b></p><p></p><p>Bye</p>") == "Hello world\n\nBye"


@pytest.mark.parametrize(
    "url", ["http://127.0.0.1/x", "http://localhost/x", "http://10.0.0.8/", "file:///etc/passwd"]
)
async def test_importer_refuses_private_targets(url):
    with pytest.raises(FetchError):
        await _assert_public(url)


def test_ats_parsers():
    gh = ats.parse_greenhouse(
        {
            "jobs": [
                {
                    "id": 1,
                    "title": "Designer",
                    "absolute_url": "https://x/1",
                    "location": {"name": "Remote - US"},
                    "updated_at": "2026-12-10T10:00:00-05:00",
                }
            ]
        }
    )
    assert gh[0].external_id == "1" and gh[0].work_mode == "remote"
    assert gh[0].posted_at == dt.datetime(2026, 12, 10, 15, tzinfo=dt.UTC)

    lv = ats.parse_lever(
        [
            {
                "id": "abc",
                "text": "Engineer",
                "hostedUrl": "https://y/abc",
                "createdAt": 1765000000000,
                "categories": {"location": "New York"},
                "workplaceType": "hybrid",
                "salaryRange": {"min": 100, "max": 200, "currency": "USD"},
            }
        ]
    )
    assert lv[0].work_mode == "hybrid" and (lv[0].pay_min, lv[0].pay_max) == (100, 200)

    ab = ats.parse_ashby(
        {
            "jobs": [
                {
                    "id": "j1",
                    "title": "PM",
                    "location": "Berlin",
                    "isRemote": False,
                    "workplaceType": "OnSite",
                    "jobUrl": "https://z/j1",
                    "publishedAt": "2026-12-15T00:00:00Z",
                },
                {"id": "j2", "title": "Hidden", "isListed": False},
            ]
        }
    )
    assert [x.title for x in ab] == ["PM"] and ab[0].work_mode == "onsite"


def test_neon_url_normalisation():
    url, args = to_asyncpg_url(
        "postgresql://u:p@ep-cool-1-pooler.us-east-1.aws.neon.tech/pivot?sslmode=require&channel_binding=require"
    )
    assert url == "postgresql+asyncpg://u:p@ep-cool-1-pooler.us-east-1.aws.neon.tech/pivot"
    assert args == {"ssl": "require", "statement_cache_size": 0, "prepared_statement_cache_size": 0}
    url, args = to_asyncpg_url("postgres://u@localhost:5432/pivot")
    assert url == "postgresql+asyncpg://u@localhost:5432/pivot" and args == {}


async def test_leads_save_and_unsave(client):
    data = (await client.get("/finder/leads", params={"work_mode": "remote"})).json()
    assert data["followed_companies"] == 5
    lead = next(x for x in data["leads"] if x["title"] == "Senior Product Designer, Growth")
    assert lead["is_new"] is True
    saved = (await client.post(f"/finder/leads/{lead['id']}/save")).json()
    assert saved["stage"] == "saved" and saved["source"] == "finder"
    assert (await client.get("/pipeline")).json()["counts"]["saved"] == 3
    unsaved = (await client.post(f"/finder/leads/{lead['id']}/unsave")).json()
    assert unsaved["status"] == "new"
    assert (await client.get("/pipeline")).json()["counts"]["saved"] == 2


async def test_lead_filters_and_dismiss(client):
    data = (await client.get("/finder/leads", params={"min_pay": 200000})).json()
    assert [x["title"] for x in data["leads"]] == ["Staff Product Designer", "Staff Product Designer"]
    already = next(x for x in data["leads"] if x["application_id"])
    assert already["application_id"] == BRIGHTLINE_SAVED
    other = next(x for x in data["leads"] if not x["application_id"])
    assert (await client.post(f"/finder/leads/{other['id']}/dismiss")).json()["status"] == "dismissed"
    data = (await client.get("/finder/leads", params={"min_pay": 200000})).json()
    assert len(data["leads"]) == 1


async def test_follow_company_with_board(client):
    r = await client.post(
        "/companies",
        json={"name": "Real Co", "ats_provider": "greenhouse", "ats_slug": "realco", "followed": True},
    )
    assert r.status_code == 201 and r.json()["followed"] is True
    bad = await client.post("/companies", json={"name": "Bad", "ats_provider": "lever", "ats_slug": "../x"})
    assert bad.status_code == 422
