// The MCP server: the "menu of tools" Claude can call on behalf of Make the Road staff.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as data from "./data.js";

const ok = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: "text", text: `Error: ${e.message}` }] });
const wrap = (fn) => async (args) => {
  try {
    return ok(await fn(args || {}));
  } catch (e) {
    return fail(e);
  }
};

export function buildMcpServer() {
  const server = new McpServer({ name: "close-the-gap", version: "1.0.0" });

  server.registerTool(
    "get_funding_gap",
    {
      title: "Get Make the Road's funding gap",
      description:
        "Live revenue and expenses for Make the Road New York from its IRS Form 990 filings (ProPublica Nonprofit Explorer API). Shows how far revenue has fallen from its peak and the latest operating gap.",
      inputSchema: {},
    },
    wrap(() => data.getFundingGap())
  );

  server.registerTool(
    "campaign_progress",
    {
      title: "Close the Gap campaign progress",
      description:
        "How the recurring-donor campaign is doing: members, monthly and annualized recurring revenue, total raised including matches, and matching pool balance. Combine with get_funding_gap to say how much of the gap members have closed.",
      inputSchema: {},
    },
    wrap(() => data.getCampaignProgress())
  );

  server.registerTool(
    "find_at_risk_donors",
    {
      title: "Find donors at risk of leaving",
      description:
        "Lists members likely to stop giving (failed card, paused gift, unopened impact email, or a long gap since their last gift), highest risk first, with each donor's preferred language.",
      inputSchema: {},
    },
    wrap(() => data.findAtRiskDonors())
  );

  server.registerTool(
    "save_nudge_draft",
    {
      title: "Save a drafted nudge for staff review",
      description:
        "Saves a personal re-engagement message you drafted for one donor, as a DRAFT for staff to review. Nothing is sent. Write it in the donor's language ('en' or 'es'), warm and specific to their reason.",
      inputSchema: {
        donor_id: z.string().describe("donor_id from find_at_risk_donors"),
        reason: z.string().describe("Why this donor is being nudged"),
        language: z.enum(["en", "es"]),
        body: z.string().min(20).describe("The message text"),
      },
    },
    wrap((a) => data.saveNudge(a))
  );

  server.registerTool(
    "list_nudges",
    {
      title: "List nudge drafts",
      description: "Lists saved nudges, optionally filtered by status (draft, approved, sent).",
      inputSchema: { status: z.enum(["draft", "approved", "sent"]).optional() },
    },
    wrap((a) => data.listNudges(a.status))
  );

  server.registerTool(
    "approve_nudge",
    {
      title: "Approve a nudge",
      description: "Marks a nudge draft as approved by staff. Only call this when the user explicitly approves a specific nudge.",
      inputSchema: { nudge_id: z.string() },
    },
    wrap((a) => data.approveNudge(a.nudge_id))
  );

  server.registerTool(
    "top_recruiters",
    {
      title: "Top member recruiters",
      description: "Members who brought in the most new members through their referral link, so staff can thank them.",
      inputSchema: { limit: z.number().int().min(1).max(20).optional() },
    },
    wrap((a) => data.topRecruiters(a.limit))
  );

  server.registerTool(
    "donor_tax_room",
    {
      title: "Donor's 2026 tax deduction room",
      description:
        "For one member (by email), how much of the new 2026 non-itemizer charitable deduction ($1,000 single / $2,000 joint, cash gifts made by Dec 31, 2026) they have left. Useful for year-end nudges. Not tax advice.",
      inputSchema: { email: z.string().email() },
    },
    wrap(async (a) => {
      const d = await data.getDonorDashboard({ email: a.email });
      if (!d) throw new Error("No member with that email");
      return { name: d.name, ...d.tax };
    })
  );

  server.registerTool(
    "find_open_grants",
    {
      title: "Find open federal grants",
      description:
        "Searches Grants.gov (live, official API) for posted or forecasted federal funding opportunities by keyword, e.g. 'immigrant legal services', 'adult education', 'workforce training', 'community health workers'. Judge each result's fit with Make the Road's programs (legal services, ESOL/citizenship, health access, youth, workforce) and check eligibility on the linked page.",
      inputSchema: { keyword: z.string().min(2), rows: z.number().int().min(1).max(25).optional() },
    },
    wrap((a) => data.findOpenGrants(a.keyword, a.rows || 10))
  );

  server.registerTool(
    "watch_grant",
    {
      title: "Add a grant to the watch list",
      description: "Saves a Grants.gov opportunity to the team's watch list with a short note on why it fits.",
      inputSchema: {
        opportunity_id: z.string(),
        title: z.string(),
        agency: z.string().optional(),
        close_date: z.string().optional(),
        fit_note: z.string().describe("Why this fits Make the Road"),
      },
    },
    wrap((a) => data.watchGrant(a))
  );

  server.registerTool(
    "list_watched_grants",
    { title: "List watched grants", description: "The team's saved grant watch list.", inputSchema: {} },
    wrap(() => data.listWatchedGrants())
  );

  server.registerTool(
    "recent_shop_orders",
    {
      title: "Recent members' shop orders",
      description: "Latest orders from the members-only shop (test mode), with items, totals and member names.",
      inputSchema: { limit: z.number().int().min(1).max(50).optional() },
    },
    wrap((a) => data.recentOrders(a.limit || 10))
  );

  return server;
}
