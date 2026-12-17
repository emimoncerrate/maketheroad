// Close the Gap: members-only donor dashboard + MCP server for staff.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Stripe from "stripe";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as data from "./lib/data.js";
import { buildMcpServer } from "./lib/mcp.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "200kb" }));
app.use(express.static(path.join(__dirname, "public")));

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
if (stripe && !process.env.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
  console.error("Refusing to start: STRIPE_SECRET_KEY must be a TEST key (sk_test_...) for this prototype.");
  process.exit(1);
}
const baseUrl = (req) => process.env.PUBLIC_URL || `${req.protocol}://${req.get("host")}`;
const api = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res));
  } catch (e) {
    console.error(e);
    res.status(400).json({ error: e.message });
  }
};

// ---------- Donor-facing API ----------
app.get("/api/health", (req, res) => res.json({ ok: true, stripe: !!stripe }));
app.get("/api/gap", api(() => data.getFundingGap()));
app.get("/api/progress", api(() => data.getCampaignProgress()));
app.get("/api/levels", (req, res) => res.json(data.LEVELS));
app.get("/api/inviter/:code", api(async (req) => {
  const { data: d } = await data.sb().from("donors").select("name").eq("referral_code", req.params.code).maybeSingle();
  return { first_name: d ? d.name.split(" ")[0] : null };
}));

app.post("/api/join", api(async (req) => {
  const { name, email, amount, language, filing_status, ref } = req.body || {};
  if (!name || !email || !amount) throw new Error("Name, email and amount are required");
  if (stripe) {
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: email,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: Math.round(Number(amount) * 100),
          recurring: { interval: "month" },
          product_data: { name: "Close the Gap monthly membership (TEST MODE)" },
        },
      }],
      metadata: { name, email, amount: String(amount), language: language || "en", filing_status: filing_status || "single", ref: ref || "" },
      success_url: `${baseUrl(req)}/api/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl(req)}/#join`,
    });
    return { redirect: session.url };
  }
  const r = await data.recordGift({ name, email, amount, language, filing_status, ref, payment_ref: "test-mode-no-stripe" });
  return { redirect: `/me/${r.token}?welcome=1&matched=${r.matched}` };
}));

app.get("/api/stripe/return", async (req, res) => {
  try {
    if (!stripe) throw new Error("Stripe not configured");
    const s = await stripe.checkout.sessions.retrieve(String(req.query.session_id));
    if (s.status !== "complete") throw new Error("Checkout not completed");
    const m = s.metadata;
    const r = await data.recordGift({ ...m, payment_ref: s.id });
    res.redirect(`/me/${r.token}?welcome=1&matched=${r.matched}`);
  } catch (e) {
    console.error(e);
    res.redirect("/?error=checkout");
  }
});

app.get("/api/me/:token", api(async (req) => {
  const d = await data.getDonorDashboard({ token: req.params.token });
  if (!d) throw new Error("Member not found");
  return d;
}));

app.get("/me/:token", (req, res) => res.sendFile(path.join(__dirname, "public", "dashboard.html")));

// ---------- MCP endpoint for staff (Claude custom connector) ----------
// The secret token in the path keeps the tools private (demo-grade access control).
async function handleMcp(req, res) {
  if (!process.env.MCP_TOKEN || req.params.token !== process.env.MCP_TOKEN) return res.status(404).json({ error: "Not found" });
  if (req.method !== "POST") return res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
  const server = buildMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined }); // stateless
  res.on("close", () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
app.all("/mcp/:token", handleMcp);

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Close the Gap running on :${port} (stripe: ${!!stripe})`));
