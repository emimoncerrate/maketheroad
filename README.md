# Close the Gap

Hackathon prototype (Season of Giving): a members-only monthly donor dashboard plus an MCP server, built to help **Make the Road New York** replace lost funding with recurring everyday donors.

> Independent student project in **test mode**. Not affiliated with or endorsed by Make the Road New York. No real payments.

## What it does

**For donors (website)**
- Live funding gap from Make the Road's IRS Form 990 filings (ProPublica Nonprofit Explorer API)
- Join as a monthly member; first gift matched from a matching pool
- Private member dashboard: total given, match, 2026 tax-deduction room (new $1,000 / $2,000 non-itemizer deduction), referral circle, member levels and perks

**For staff (MCP server at `/mcp/<MCP_TOKEN>`)**

| Tool | What it does | Data |
|---|---|---|
| `get_funding_gap` | Revenue vs. expenses, drop from peak | ProPublica API (live) |
| `campaign_progress` | Members, recurring revenue, match pool | Supabase |
| `find_at_risk_donors` | Failed cards, paused gifts, unopened emails | Supabase |
| `save_nudge_draft` / `list_nudges` / `approve_nudge` | Claude drafts bilingual nudges; staff approve | Supabase |
| `top_recruiters` | Members who brought in the most friends | Supabase |
| `donor_tax_room` | A member's remaining 2026 deduction | Supabase + IRS rule |
| `find_open_grants` / `watch_grant` / `list_watched_grants` | Live federal grant search and watch list | Grants.gov API (live) |

## Stack
Node + Express, `@modelcontextprotocol/sdk` (stateless Streamable HTTP), Supabase (Postgres, RLS on, server-only access), Stripe Checkout in test mode (optional), hosted on Render.

## Environment variables
| Name | Required | Notes |
|---|---|---|
| `SUPABASE_URL` | yes | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Keep secret; server only |
| `MCP_TOKEN` | yes | Long random string; forms the private MCP URL |
| `STRIPE_SECRET_KEY` | no | Must be a **test** key (`sk_test_...`). Without it, joins are recorded in test mode directly |
| `PUBLIC_URL` | no | e.g. `https://close-the-gap.onrender.com` |

## Connect the MCP to Claude
Settings → Connectors → Add custom connector → URL: `https://<your-app>.onrender.com/mcp/<MCP_TOKEN>`

## Run locally
```
npm install
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... MCP_TOKEN=... npm start
```
