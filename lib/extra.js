// Programs, points, live feed, reports and member preferences.
import { sb, getDonorDashboard, PRODUCTS, TIERS } from "./data.js";

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// Make the Road NY's seven program areas (maketheroadny.org/our-programs).
// Facts are only included where Make the Road published them; source noted.
export const PROGRAMS = [
  { id: "legal", en: "Legal Services", es: "Servicios Legales",
    d_en: "Free and low-cost legal help with immigration, housing and workplace cases, plus impact lawsuits and policy work.",
    d_es: "Ayuda legal gratuita o de bajo costo en casos de inmigración, vivienda y trabajo, además de demandas de impacto y trabajo de políticas.",
    fact_en: "24,298 New Yorkers benefited from its legal services in FY2024.", fact_es: "24,298 neoyorquinos se beneficiaron de sus servicios legales en el año fiscal 2024.",
    src: "https://iola.org/all-documents/grantees/administration-of-justice/2024/396-make-the-road-2024" },
  { id: "health", en: "Health Access", es: "Acceso a la Salud",
    d_en: "Helps immigrant New Yorkers get affordable, quality health care and navigate the health system.",
    d_es: "Ayuda a inmigrantes a obtener atención médica asequible y de calidad y a navegar el sistema de salud.",
    fact_en: "Each year it enrolls 3,500 people in health insurance.", fact_es: "Cada año inscribe a 3,500 personas en seguro médico.",
    src: "https://maketheroadny.org/program/health-access" },
  { id: "literacy", en: "Adult Literacy", es: "Alfabetización de Adultos",
    d_en: "English, computer and citizenship classes that open doors to better jobs and civic life.",
    d_es: "Clases de inglés, computación y ciudadanía que abren puertas a mejores empleos y a la vida cívica.",
    fact_en: "English, computer, citizenship and health-career classes for over 1,300 adults a year.", fact_es: "Clases de inglés, computación, ciudadanía y carreras de salud para más de 1,300 adultos al año.",
    src: "https://maketheroadny.org/howwework_adulted.php" },
  { id: "youth", en: "Youth & School Programs", es: "Programas Juveniles",
    d_en: "Develops young people into critical thinkers and leaders, in and after school.",
    d_es: "Forma a jóvenes como pensadores críticos y líderes, dentro y fuera de la escuela.",
    fact_en: null, fact_es: null, src: "https://maketheroadny.org/our-programs/" },
  { id: "organizing", en: "Community Organizing", es: "Organización Comunitaria",
    d_en: "Members mobilize to speak out, lobby and win changes for their communities.",
    d_es: "Los miembros se movilizan para alzar la voz, abogar y lograr cambios para sus comunidades.",
    fact_en: null, fact_es: null, src: "https://maketheroadny.org/our-programs/" },
  { id: "civic", en: "Civic Engagement", es: "Participación Cívica",
    d_en: "Nonpartisan voter registration and education, and help with naturalization.",
    d_es: "Registro y educación de votantes sin afiliación partidista, y ayuda con la naturalización.",
    fact_en: null, fact_es: null, src: "https://maketheroadny.org/our-programs/" },
  { id: "leadership", en: "Leadership Development", es: "Desarrollo de Liderazgo",
    d_en: "Builds members' confidence and skills to lead in their communities.",
    d_es: "Desarrolla la confianza y las habilidades de los miembros para liderar en sus comunidades.",
    fact_en: null, fact_es: null, src: "https://maketheroadny.org/our-programs/" },
];
const progName = (id, lang) => { const p = PROGRAMS.find((x) => x.id === id); return p ? p[lang] : lang === "es" ? "donde más se necesite" : "where it's needed most"; };

// ---------- points (recognition only, no cash value) ----------
export function pointsFor({ total_given, streak, skips }) {
  const base = Math.floor(total_given);
  const streakBonus = streak >= 12 ? 400 : streak >= 6 ? 150 : streak >= 3 ? 50 : 0;
  const skipBonus = skips * 100;
  return { total: base + streakBonus + skipBonus, base, streakBonus, skipBonus };
}

function progressToNext(me) {
  const t = me.tier.id, m = me.status === "active" ? me.monthly_amount : 0, r = me.circle.count;
  if (t < 0) return { next: "Supporter", pct: 0 };
  if (t === 0) return { next: "Sustainer", pct: 0 };
  if (t === 1) return { next: "Champion", pct: Math.round(Math.min(1, Math.max(m / 50, r / 3)) * 100) };
  if (t === 2) return { next: "Circle", pct: Math.round(Math.min(1, m / 100) * 100) };
  return { next: null, pct: 100 };
}

export async function getMember(token) {
  const me = await getDonorDashboard({ token });
  if (!me) return null;
  const orders = must(await sb().from("orders").select("kind,items,created_at").eq("donor_id", me.id));
  const skipped = orders.filter((o) => o.kind === "skip").flatMap((o) => o.items.map((i) => i.id));
  const gifts = must(await sb().from("gifts").select("program,amount_cents").eq("donor_id", me.id));
  const byProgram = {};
  for (const g of gifts) byProgram[g.program] = (byProgram[g.program] || 0) + g.amount_cents / 100;
  const donor = must(await sb().from("donors").select("report_emails").eq("id", me.id).single());
  return {
    ...me,
    points: pointsFor({ total_given: me.total_given, streak: me.streak, skips: skipped.length }),
    skipped,
    progress: progressToNext(me),
    by_program: byProgram,
    report_emails: donor.report_emails,
  };
}

export async function skipPerk(token, itemId) {
  const me = await getMember(token);
  if (!me) throw new Error("Member not found");
  const p = PRODUCTS.find((x) => x.id === itemId);
  if (!p) throw new Error("Unknown item");
  if (p.tier > me.tier.id) throw new Error(`${p.name} unlocks at ${TIERS[p.tier].name}`);
  if (me.skipped.includes(itemId)) throw new Error("You already sent this one to the mission");
  must(await sb().from("orders").insert({ donor_id: me.id, kind: "skip", items: [{ id: p.id, name: p.name, qty: 1, price: 0 }], total_cents: 0, status: "test", payment_ref: "skip" }));
  return { ok: true, points_added: 100 };
}

export async function setReportEmails(token, on) {
  const me = await getDonorDashboard({ token });
  if (!me) throw new Error("Member not found");
  must(await sb().from("donors").update({ report_emails: !!on }).eq("id", me.id));
  return { report_emails: !!on };
}

// ---------- live, anonymized campaign feed ----------
export async function getFeed(range = "now") {
  const days = range === "month" ? 31 : range === "week" ? 7 : 3;
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const donors = must(await sb().from("donors").select("id,created_at,referred_by,language").gte("created_at", since));
  const gifts = must(await sb().from("gifts").select("amount_cents,matched_cents,kind,program,gift_date").gte("gift_date", since).order("gift_date", { ascending: false }).limit(60));
  const orders = must(await sb().from("orders").select("kind,items,created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(30));
  const ev = [];
  for (const d of donors) ev.push({ tag: "member", at: d.created_at,
    en: d.referred_by ? "A new member joined through a friend's invite" : "A new member joined",
    es: d.referred_by ? "Un nuevo miembro se unió por invitación de un amigo" : "Un nuevo miembro se unió" });
  for (const g of gifts) {
    const amt = "$" + g.amount_cents / 100;
    ev.push({ tag: g.program, at: g.gift_date,
      en: `A ${g.kind === "monthly" ? "monthly" : "one-time"} gift of ${amt} went to ${progName(g.program, "en")}${g.matched_cents ? " and was matched" : ""}`,
      es: `Una donación ${g.kind === "monthly" ? "mensual" : "única"} de ${amt} fue a ${progName(g.program, "es")}${g.matched_cents ? " y se igualó" : ""}` });
  }
  for (const o of orders) ev.push(o.kind === "skip"
    ? { tag: "mission", at: o.created_at, en: "A member skipped their perk and sent it to the mission", es: "Un miembro renunció a su obsequio y lo envió a la misión" }
    : { tag: "shop", at: o.created_at, en: "A member picked up gear from the members' shop", es: "Un miembro recogió artículos de la tienda de miembros" });
  return ev.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12);
}

// ---------- reports built from live data ----------
export async function getReports() {
  const since = new Date(Date.now() - 120 * 864e5).toISOString();
  const gifts = must(await sb().from("gifts").select("amount_cents,matched_cents,gift_date").gte("gift_date", since));
  const donors = must(await sb().from("donors").select("created_at").gte("created_at", since));
  const sum = (from, to) => {
    const g = gifts.filter((x) => x.gift_date >= from && x.gift_date < to);
    return { gifts: g.length, given: g.reduce((s, x) => s + x.amount_cents, 0) / 100, matched: g.reduce((s, x) => s + x.matched_cents, 0) / 100, new_members: donors.filter((d) => d.created_at >= from && d.created_at < to).length };
  };
  const now = new Date();
  const out = [];
  const mon = new Date(now); mon.setUTCHours(0, 0, 0, 0); mon.setUTCDate(mon.getUTCDate() - ((mon.getUTCDay() + 6) % 7));
  for (let i = 0; i < 2; i++) {
    const a = new Date(mon); a.setUTCDate(a.getUTCDate() - 7 * i);
    const b = new Date(a); b.setUTCDate(b.getUTCDate() + 7);
    out.push({ kind: "week", start: a.toISOString(), end: b.toISOString(), ...sum(a.toISOString(), b.toISOString()) });
  }
  for (let i = 1; i <= 2; i++) {
    const a = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const b = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1));
    out.push({ kind: "month", start: a.toISOString(), end: b.toISOString(), ...sum(a.toISOString(), b.toISOString()) });
  }
  return out;
}

export async function getMonthStats() {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const g = must(await sb().from("gifts").select("amount_cents").gte("gift_date", from));
  return { gifts_this_month: g.length, given_this_month: g.reduce((s, x) => s + x.amount_cents, 0) / 100 };
}
