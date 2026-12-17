// Data helpers shared by the donor website and the MCP server.
import { createClient } from "@supabase/supabase-js";

const EIN = "113344389"; // Make the Road New York
export const TAX_YEAR = 2026;
export const TAX_YEAR_DEADLINE = "2026-12-31";
// IRS: non-itemizers may deduct up to $1,000 (single) / $2,000 (married filing jointly)
// of qualifying cash gifts made in 2026. Source: IRS IR-2026-135 / Publication 6196.
export const NON_ITEMIZER_CAP_CENTS = { single: 100000, joint: 200000 };

// Member tiers (highest qualifying tier wins). Thresholds are prototype choices.
export const TIERS = [
  { id: 0, name: "Supporter", rule: "Any gift", unlocks: "Tote, pins" },
  { id: 1, name: "Sustainer", rule: "Monthly gift", unlocks: "Tees, prints" },
  { id: 2, name: "Champion", rule: "$50+/mo or 3 friends recruited", unlocks: "Hoodie, year patch" },
  { id: 3, name: "Circle", rule: "$100+/mo", unlocks: "Thank-you letter, supporter wall" },
];
export const LEVELS = TIERS; // backwards compatibility

// Members' shop catalog. Prices are prototype suggestions.
export const PRODUCTS = [
  { id: "tee", name: "Juntos tee", note: "Monthly donors only.", price: 35, tier: 1, cat: "Apparel", art: "tee" },
  { id: "tote", name: "Juntos / Together tote", note: "Bilingual canvas tote.", price: 25, tier: 0, cat: "Accessories", art: "tote" },
  { id: "pins", name: "Programs pin set", note: "One pin per program area. Collect them all.", price: 15, tier: 0, cat: "Accessories", art: "pins" },
  { id: "print", name: "Member artist print, 2026", note: "Numbered, one edition a year.", price: 40, tier: 1, cat: "Prints", art: "print" },
  { id: "hoodie", name: "Members hoodie", note: "For Champion-tier donors.", price: 65, tier: 2, cat: "Apparel", art: "hoodie" },
  { id: "patch", name: "Year patch", note: "Free each year you give without a gap.", price: 0, tier: 2, cat: "Accessories", art: "patch" },
  { id: "wall", name: "Circle thank-you print", note: "Signed letter plus your name on this site's supporter wall.", price: 0, tier: 3, cat: "Prints", art: "wall" },
];
// Share of each shop purchase that goes to programs: not set by the nonprofit yet.
export const SHOP_PROGRAM_SHARE = process.env.SHOP_PROGRAM_SHARE || null;

let _sb;
export function sb() {
  if (!_sb) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set");
    _sb = createClient(url, key, { auth: { persistSession: false } });
  }
  return _sb;
}

function must({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// ---------- Live funding gap from ProPublica (real IRS Form 990 data) ----------
let gapCache = { at: 0, value: null };
export async function getFundingGap() {
  if (gapCache.value && Date.now() - gapCache.at < 6 * 3600 * 1000) return gapCache.value;
  const res = await fetch(`https://projects.propublica.org/nonprofits/api/v2/organizations/${EIN}.json`, {
    headers: { "User-Agent": "close-the-gap-hackathon/1.0" },
  });
  if (!res.ok) throw new Error(`ProPublica API returned ${res.status}`);
  const json = await res.json();
  const years = (json.filings_with_data || [])
    .filter((f) => f.totrevenue != null && f.totfuncexpns != null)
    .map((f) => ({ year: f.tax_prd_yr, revenue: f.totrevenue, expenses: f.totfuncexpns }))
    .sort((a, b) => a.year - b.year);
  if (!years.length) throw new Error("No financial data returned by ProPublica");
  const peak = years.reduce((m, y) => (y.revenue > m.revenue ? y : m), years[0]);
  const latest = years[years.length - 1];
  const value = {
    organization: json.organization?.name || "Make the Road New York",
    ein: "11-3344389",
    source: `https://projects.propublica.org/nonprofits/organizations/${EIN}`,
    years: years.slice(-8),
    peak_year: peak.year,
    peak_revenue: peak.revenue,
    latest_year: latest.year,
    latest_revenue: latest.revenue,
    latest_expenses: latest.expenses,
    revenue_drop_from_peak: peak.revenue - latest.revenue,
    latest_operating_gap: Math.max(0, latest.expenses - latest.revenue),
  };
  gapCache = { at: Date.now(), value };
  return value;
}

// ---------- Campaign progress ----------
export async function getCampaignProgress() {
  const donors = must(await sb().from("donors").select("id,status"));
  const gifts = must(await sb().from("gifts").select("donor_id,amount_cents,matched_cents,kind,gift_date"));
  const matches = must(await sb().from("match_challenges").select("*").eq("active", true));
  const active = new Set(donors.filter((d) => d.status === "active").map((d) => d.id));
  // Monthly rate = latest monthly gift per active donor
  const latestMonthly = {};
  for (const g of gifts) {
    if (g.kind !== "monthly" || !active.has(g.donor_id)) continue;
    const cur = latestMonthly[g.donor_id];
    if (!cur || g.gift_date > cur.gift_date) latestMonthly[g.donor_id] = g;
  }
  const monthly = Object.values(latestMonthly).reduce((s, g) => s + g.amount_cents, 0);
  const raised = gifts.reduce((s, g) => s + g.amount_cents + g.matched_cents, 0);
  return {
    members_total: donors.length,
    members_active: active.size,
    monthly_recurring: monthly / 100,
    annualized_recurring: (monthly * 12) / 100,
    raised_to_date_incl_match: raised / 100,
    match_pools: matches.map((m) => ({
      funder: m.funder_name,
      pool: m.pool_cents / 100,
      used: m.used_cents / 100,
      remaining: (m.pool_cents - m.used_cents) / 100,
    })),
  };
}

// ---------- Donor profile (powers the members-only dashboard) ----------
export async function getDonorDashboard(where) {
  let q = sb().from("donors").select("*");
  q = where.token ? q.eq("dashboard_token", where.token) : q.eq("email", where.email.toLowerCase());
  const donor = must(await q.maybeSingle());
  if (!donor) return null;
  const gifts = must(
    await sb().from("gifts").select("*").eq("donor_id", donor.id).order("gift_date", { ascending: false })
  );
  const circle = must(await sb().from("donors").select("id,name,status,created_at").eq("referred_by", donor.id));
  const circleIds = circle.map((c) => c.id);
  let circleMonthly = 0;
  if (circleIds.length) {
    const cg = must(await sb().from("gifts").select("donor_id,amount_cents,kind,gift_date").in("donor_id", circleIds));
    const latest = {};
    for (const g of cg) if (g.kind === "monthly" && (!latest[g.donor_id] || g.gift_date > latest[g.donor_id].gift_date)) latest[g.donor_id] = g;
    circleMonthly = circle.filter((c) => c.status === "active").reduce((s, c) => s + (latest[c.id]?.amount_cents || 0), 0);
  }
  const given = gifts.reduce((s, g) => s + g.amount_cents, 0);
  const matched = gifts.reduce((s, g) => s + g.matched_cents, 0);
  const months = new Set(gifts.filter((g) => g.kind === "monthly").map((g) => g.gift_date.slice(0, 7))).size;
  const lastMonthly = gifts.find((g) => g.kind === "monthly");
  return {
    name: donor.name,
    email: donor.email,
    status: donor.status,
    member_since: donor.created_at,
    referral_code: donor.referral_code,
    monthly_amount: lastMonthly ? lastMonthly.amount_cents / 100 : 0,
    total_given: given / 100,
    total_matched: matched / 100,
    months_giving: months,
    streak: streakMonths(gifts),
    tier: tierFor({ status: donor.status, monthly: lastMonthly ? lastMonthly.amount_cents / 100 : 0, anyGift: gifts.length > 0, recruits: circle.length }),
    tax: taxRoom(donor.filing_status, gifts),
    circle: {
      count: circle.length,
      active: circle.filter((c) => c.status === "active").length,
      monthly_from_circle: circleMonthly / 100,
      members: circle.map((c) => ({ first_name: c.name.split(" ")[0], since: c.created_at })),
    },
    recent_gifts: gifts.slice(0, 6).map((g) => ({ date: g.gift_date, amount: g.amount_cents / 100, matched: g.matched_cents / 100, kind: g.kind })),
    id: donor.id,
  };
}

export function tierFor({ status, monthly, anyGift, recruits }) {
  const activeMonthly = status === "active" && monthly > 0 ? monthly : 0;
  let id = -1;
  if (anyGift) id = 0;
  if (activeMonthly) id = 1;
  if (activeMonthly >= 50 || (activeMonthly && recruits >= 3)) id = 2;
  if (activeMonthly >= 100) id = 3;
  const next =
    id < 0 ? "Make any gift to become a Supporter"
    : id === 0 ? "Start a monthly gift to become a Sustainer"
    : id === 1 ? `Give $50+/mo or recruit ${Math.max(0, 3 - recruits)} more friend(s) to become a Champion`
    : id === 2 ? "Give $100+/mo to join the Circle"
    : null;
  return { id, name: id < 0 ? "Not a member yet" : TIERS[id].name, next };
}

// Consecutive calendar months with a gift, ending this month or last month.
export function streakMonths(gifts) {
  const months = new Set(gifts.map((g) => g.gift_date.slice(0, 7)));
  const d = new Date();
  let key = (x) => `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`;
  if (!months.has(key(d))) d.setUTCMonth(d.getUTCMonth() - 1, 1);
  let n = 0;
  d.setUTCDate(1);
  while (months.has(key(d))) { n++; d.setUTCMonth(d.getUTCMonth() - 1); }
  return n;
}

export function taxRoom(filingStatus, gifts) {
  const inYear = gifts
    .filter((g) => new Date(g.gift_date).getUTCFullYear() === TAX_YEAR)
    .reduce((s, g) => s + g.amount_cents, 0);
  if (filingStatus === "itemizer") {
    return {
      tax_year: TAX_YEAR,
      filing_status: "itemizer",
      given_this_year: inYear / 100,
      note: "Itemizers deduct under the regular rules (in 2026 only the part above 0.5% of AGI counts). The $1,000/$2,000 non-itemizer deduction does not apply.",
    };
  }
  const cap = NON_ITEMIZER_CAP_CENTS[filingStatus] || NON_ITEMIZER_CAP_CENTS.single;
  return {
    tax_year: TAX_YEAR,
    filing_status: filingStatus,
    cap: cap / 100,
    given_this_year: inYear / 100,
    deductible_room_left: Math.max(0, cap - inYear) / 100,
    deadline: TAX_YEAR_DEADLINE,
    note: "Cash gifts only; excess can't be carried forward. Keep receipts. Not tax advice.",
  };
}

// ---------- Recording a gift (with match) ----------
export async function recordGift({ name, email, amount, language, filing_status, ref, payment_ref, kind }) {
  kind = kind === "one_time" ? "one_time" : "monthly";
  email = email.trim().toLowerCase();
  const cents = Math.round(Number(amount) * 100);
  if (!(cents >= 100 && cents <= 100000)) throw new Error("Amount must be between $1 and $1,000");
  let donor = must(await sb().from("donors").select("*").eq("email", email).maybeSingle());
  const isNew = !donor;
  if (isNew) {
    let referred_by = null;
    if (ref) {
      const r = must(await sb().from("donors").select("id").eq("referral_code", ref).maybeSingle());
      referred_by = r?.id || null;
    }
    donor = must(
      await sb()
        .from("donors")
        .insert({ name: name.trim(), email, language: language || "en", filing_status: filing_status || "single", referred_by, status: "active" })
        .select()
        .single()
    );
  } else if (donor.status !== "active") {
    must(await sb().from("donors").update({ status: "active" }).eq("id", donor.id));
  }
  // New members get their first gift matched from the active pool.
  let matched = 0, match_id = null;
  if (isNew) {
    const m = must(await sb().from("match_challenges").select("*").eq("active", true).order("created_at").limit(1).maybeSingle());
    if (m) {
      matched = Math.min(cents, m.pool_cents - m.used_cents);
      if (matched > 0) {
        match_id = m.id;
        must(await sb().from("match_challenges").update({ used_cents: m.used_cents + matched }).eq("id", m.id));
      }
    }
  }
  must(await sb().from("gifts").insert({ donor_id: donor.id, amount_cents: cents, kind, matched_cents: matched, match_id, payment_ref: payment_ref || "test-mode" }));
  return { token: donor.dashboard_token, isNew, matched: matched / 100 };
}

// ---------- Staff analytics (used by MCP tools) ----------
export async function findAtRiskDonors() {
  const donors = must(await sb().from("donors").select("id,name,email,language,status,opened_last_email,created_at"));
  const gifts = must(await sb().from("gifts").select("donor_id,amount_cents,gift_date").order("gift_date", { ascending: false }));
  const last = {};
  for (const g of gifts) if (!last[g.donor_id]) last[g.donor_id] = g;
  const now = Date.now();
  const out = [];
  for (const d of donors) {
    const reasons = [];
    if (d.status === "failed") reasons.push("Card payment failed");
    if (d.status === "paused") reasons.push("Paused their monthly gift");
    if (!d.opened_last_email) reasons.push("Didn't open the last impact email");
    const lg = last[d.id];
    const days = lg ? Math.floor((now - new Date(lg.gift_date)) / 86400000) : null;
    if (d.status === "active" && days !== null && days > 40) reasons.push(`No gift in ${days} days`);
    if (reasons.length)
      out.push({
        donor_id: d.id,
        name: d.name,
        language: d.language,
        status: d.status,
        last_gift: lg ? { amount: lg.amount_cents / 100, days_ago: days } : null,
        reasons,
        risk: d.status === "failed" || d.status === "paused" ? "high" : "medium",
      });
  }
  return out.sort((a, b) => (a.risk === b.risk ? 0 : a.risk === "high" ? -1 : 1));
}

// Giving intake by calendar month (staff dashboard): gift count, dollars, new members, monthly vs one-time.
export async function getIntakeByMonth(months = 6) {
  const gifts = must(await sb().from("gifts").select("donor_id,amount_cents,matched_cents,kind,gift_date"));
  const donors = must(await sb().from("donors").select("id,created_at,status"));
  const key = (d) => d.slice(0, 7);
  const buckets = {};
  const now = new Date();
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    buckets[k] = { month: k, gifts: 0, dollars: 0, matched: 0, monthly_dollars: 0, one_time_dollars: 0, new_members: 0 };
  }
  for (const g of gifts) {
    const b = buckets[key(g.gift_date)];
    if (!b) continue;
    b.gifts++;
    b.dollars += g.amount_cents / 100;
    b.matched += g.matched_cents / 100;
    if (g.kind === "monthly") b.monthly_dollars += g.amount_cents / 100;
    else b.one_time_dollars += g.amount_cents / 100;
  }
  for (const d of donors) {
    const b = buckets[key(d.created_at)];
    if (b) b.new_members++;
  }
  const status = donors.reduce((s, d) => ((s[d.status] = (s[d.status] || 0) + 1), s), {});
  return { months: Object.values(buckets), donor_status: status };
}

export async function topRecruiters(limit = 5) {
  const donors = must(await sb().from("donors").select("id,name,referred_by,status"));
  const counts = {};
  for (const d of donors) if (d.referred_by) (counts[d.referred_by] ||= []).push(d);
  return donors
    .filter((d) => counts[d.id])
    .map((d) => ({ donor_id: d.id, name: d.name, recruited: counts[d.id].length, still_active: counts[d.id].filter((x) => x.status === "active").length }))
    .sort((a, b) => b.recruited - a.recruited)
    .slice(0, limit);
}

export async function saveNudge({ donor_id, reason, language, body }) {
  return must(await sb().from("nudges").insert({ donor_id, reason, language, body }).select("id,status,created_at").single());
}
export async function listNudges(status) {
  let q = sb().from("nudges").select("id,donor_id,reason,language,body,status,created_at,donors(name)").order("created_at", { ascending: false });
  if (status) q = q.eq("status", status);
  return must(await q);
}
export async function approveNudge(id) {
  return must(await sb().from("nudges").update({ status: "approved" }).eq("id", id).select("id,status").single());
}

// ---------- Grants (Grants.gov search2, no key required) ----------
export async function findOpenGrants(keyword, rows = 10) {
  const res = await fetch("https://api.grants.gov/v1/api/search2", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keyword, oppStatuses: "forecasted|posted", rows }),
  });
  if (!res.ok) throw new Error(`Grants.gov returned ${res.status}`);
  const json = await res.json();
  const hits = json?.data?.oppHits || [];
  return {
    total_matches: json?.data?.hitCount ?? hits.length,
    opportunities: hits.map((h) => ({
      opportunity_id: String(h.id),
      number: h.number,
      title: h.title,
      agency: h.agencyName || h.agencyCode,
      status: h.oppStatus,
      open_date: h.openDate,
      close_date: h.closeDate || "not listed",
      url: `https://www.grants.gov/search-results-detail/${h.id}`,
    })),
  };
}
export async function watchGrant(g) {
  return must(
    await sb().from("grant_watch").upsert({ opportunity_id: g.opportunity_id, title: g.title, agency: g.agency, close_date: g.close_date, fit_note: g.fit_note }, { onConflict: "opportunity_id" }).select().single()
  );
}
export async function listWatchedGrants() {
  return must(await sb().from("grant_watch").select("*").order("created_at", { ascending: false }));
}

// ---------- Members' shop orders ----------
export async function placeOrder({ token, items, payment_ref, status }) {
  const me = await getDonorDashboard({ token });
  if (!me) throw new Error("Member not found. Open your member link first.");
  const lines = [];
  for (const it of items || []) {
    const p = PRODUCTS.find((x) => x.id === it.id);
    const qty = Math.max(1, Math.min(10, Math.floor(Number(it.qty) || 1)));
    if (!p) throw new Error("Unknown item");
    if (p.tier > me.tier.id) throw new Error(`${p.name} unlocks at ${TIERS[p.tier].name}`);
    lines.push({ id: p.id, name: p.name, qty: p.price === 0 ? 1 : qty, price: p.price });
  }
  if (!lines.length) throw new Error("Your bag is empty");
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const row = must(await sb().from("orders").insert({ donor_id: me.id, items: lines, total_cents: Math.round(total * 100), status: status || "test", payment_ref: payment_ref || "test-mode" }).select("id,total_cents,status").single());
  return { order_id: row.id, total: row.total_cents / 100, status: row.status, items: lines };
}
export function priceOrder(items, tierId) {
  const lines = (items || []).map((it) => {
    const p = PRODUCTS.find((x) => x.id === it.id);
    if (!p) throw new Error("Unknown item");
    if (p.tier > tierId) throw new Error(`${p.name} unlocks at ${TIERS[p.tier].name}`);
    return { ...p, qty: p.price === 0 ? 1 : Math.max(1, Math.min(10, Math.floor(Number(it.qty) || 1))) };
  });
  return lines;
}
export async function recentOrders(limit = 10) {
  return must(await sb().from("orders").select("id,items,total_cents,status,created_at,donors(name)").order("created_at", { ascending: false }).limit(limit));
}
