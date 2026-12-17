// Shared helpers: header, session, formatting, product art.
const CTG = (() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const usd = (n) => "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: n % 1 ? 2 : 0, minimumFractionDigits: n % 1 ? 2 : 0 });
  const usdM = (n) => "$" + (n / 1e6).toFixed(1) + "M";
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  const token = () => store.get("ctg_token", null);
  const lang = () => (store.get("ctg_lang", null) || (navigator.language || "en").slice(0, 2)) === "es" ? "es" : "en";
  const L = (en, es) => (lang() === "es" ? es : en);
  // Swap static text: any element with data-es gets its Spanish text when lang is es.
  function translate(root = document) {
    if (lang() !== "es") return;
    root.querySelectorAll("[data-es]").forEach((el) => { el.textContent = el.dataset.es; });
    root.querySelectorAll("[data-es-ph]").forEach((el) => { el.placeholder = el.dataset.esPh; });
    document.documentElement.lang = "es";
  }
  const setToken = (t) => store.set("ctg_token", t);
  const api = async (url, body) => {
    const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    const j = await r.json().catch(() => ({ error: "Bad response" }));
    if (!r.ok || j.error) throw new Error(j.error || "Request failed");
    return j;
  };

  function header(active) {
    const t = token();
    const links = [
      ["impact", "/", L("Live impact", "Impacto en vivo")],
      ["shop", "/shop", L("Members' shop", "Tienda de miembros")],
      ...(t ? [["me", "/me/" + t, L("My dashboard", "Mi panel")]] : []),
      ["give", "/give", L("Give monthly", "Dona mensual")],
    ];
    document.body.insertAdjacentHTML("afterbegin", `
      <div class="note">${L("Hackathon prototype · test mode, no real charges · independent project, not affiliated with or endorsed by Make the Road New York", "Prototipo de hackathon · modo de prueba, sin cargos reales · proyecto independiente, sin afiliación ni respaldo de Make the Road New York")}</div>
      <header class="site"><div class="wrap">
        <a class="logo" href="/"><b>CLOSE THE GAP</b><span>${L("for Make the Road NY", "para Make the Road NY")}</span></a>
        <nav class="nav">${links.map(([k, h, l]) => `<a href="${h}" class="${k === "give" ? "cta" : ""} ${k === active ? "on" : ""}">${l}</a>`).join("")}<button type="button" class="langbtn" id="langBtn" aria-label="${L("Cambiar a español", "Switch to English")}">${L("ES", "EN")}</button></nav>
      </div></header>`);
    document.body.insertAdjacentHTML("beforeend", `<footer><div class="wrap">${L(
      `Financial data: IRS Form 990 filings via <a href="https://projects.propublica.org/nonprofits/organizations/113344389" target="_blank" rel="noopener">ProPublica Nonprofit Explorer</a> (EIN 11-3344389), loaded live. Tax notes follow the IRS 2026 non-itemizer deduction ($1,000 single, $2,000 married filing jointly); not tax advice. Perks are optional; choosing one may reduce your deductible amount. Shop purchases are not tax-deductible donations. Points are recognition only and have no cash value. To give to Make the Road directly, visit <a href="https://maketheroadny.org/ways-to-give/" target="_blank" rel="noopener">maketheroadny.org</a>.`,
      `Datos financieros: declaraciones del IRS (Formulario 990) vía <a href="https://projects.propublica.org/nonprofits/organizations/113344389" target="_blank" rel="noopener">ProPublica Nonprofit Explorer</a> (EIN 11-3344389), cargadas en vivo. Las notas de impuestos siguen la deducción 2026 para quienes no detallan ($1,000 individual, $2,000 casados declarando juntos); no es asesoría fiscal. Los obsequios son opcionales; elegir uno puede reducir tu monto deducible. Las compras en la tienda no son donaciones deducibles. Los puntos son solo un reconocimiento y no tienen valor en efectivo. Para donar directamente a Make the Road, visita <a href="https://maketheroadny.org/ways-to-give/" target="_blank" rel="noopener">maketheroadny.org</a>.`)}</div></footer>`);
    document.getElementById("langBtn").onclick = () => { store.set("ctg_lang", lang() === "es" ? "en" : "es"); location.reload(); };
    translate();
  }

  // Simple product illustrations (inline SVG).
  const ART = {
    tee: `<svg viewBox="0 0 200 150"><path d="M62 30 L82 22 Q100 34 118 22 L138 30 L162 52 L146 68 L136 60 L136 128 L64 128 L64 60 L54 68 L38 52 Z" fill="#ffc53d" stroke="#111418" stroke-width="3" stroke-linejoin="round"/><text x="100" y="86" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="900" font-size="16" fill="#111418">JUNTOS</text></svg>`,
    tote: `<svg viewBox="0 0 200 150"><path d="M78 46 Q78 18 100 18 Q122 18 122 46" fill="none" stroke="#111418" stroke-width="4"/><rect x="58" y="44" width="84" height="94" rx="3" fill="#fffdf6" stroke="#111418" stroke-width="3"/><text x="100" y="88" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="900" font-size="15" fill="#111418">JUNTOS</text><line x1="72" y1="96" x2="128" y2="96" stroke="#c8321f" stroke-width="3"/><text x="100" y="112" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="800" font-size="10" fill="#111418">TOGETHER</text></svg>`,
    pins: `<svg viewBox="0 0 200 150"><rect x="34" y="26" width="132" height="100" rx="6" fill="#fffdf6" stroke="#111418" stroke-width="3"/><text x="100" y="46" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="900" font-size="10" fill="#111418">PROGRAM PINS</text>${["#c8321f", "#ffc53d", "#0e7c78", "#6d4bb3", "#111418", "#e8836a", "#3d8b3d"].map((c, i) => `<circle cx="${58 + (i % 4) * 28}" cy="${i < 4 ? 72 : 102}" r="11" fill="${c}" stroke="#111418" stroke-width="2"/>`).join("")}</svg>`,
    print: `<svg viewBox="0 0 200 150"><rect x="62" y="12" width="76" height="126" fill="#fff" stroke="#111418" stroke-width="5"/><rect x="70" y="20" width="60" height="96" fill="#ffc53d"/><circle cx="100" cy="52" r="14" fill="#e8836a"/><path d="M92 116 L98 66 L102 66 L108 116 Z" fill="#111418"/><path d="M100 72 L100 110" stroke="#ffc53d" stroke-width="2" stroke-dasharray="5 4"/><text x="100" y="131" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="700" font-size="8" fill="#111418">2026 EDITION</text></svg>`,
    hoodie: `<svg viewBox="0 0 200 150"><path d="M74 34 Q100 4 126 34 L156 52 L162 112 L146 114 L142 70 L138 138 L62 138 L58 70 L54 114 L38 112 L44 52 Z" fill="#9aa1ab" stroke="#111418" stroke-width="3" stroke-linejoin="round"/><path d="M84 36 Q100 52 116 36" fill="none" stroke="#111418" stroke-width="3"/><text x="100" y="88" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="900" font-size="15" fill="#ffc53d">MEMBER</text><rect x="78" y="104" width="44" height="18" rx="3" fill="none" stroke="#111418" stroke-width="2"/></svg>`,
    patch: `<svg viewBox="0 0 200 150"><circle cx="100" cy="75" r="56" fill="#e8836a" stroke="#111418" stroke-width="3"/><circle cx="100" cy="75" r="46" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/><text x="100" y="64" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="700" font-size="8" fill="#fff">CLOSE THE GAP</text><text x="100" y="86" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="900" font-size="22" fill="#fff">YEAR 2</text><text x="100" y="100" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="700" font-size="8" fill="#fff">2026 · 2027</text></svg>`,
    wall: `<svg viewBox="0 0 200 150"><rect x="46" y="18" width="108" height="116" rx="4" fill="#111418"/><rect x="56" y="28" width="88" height="96" fill="#fffdf6"/><text x="100" y="50" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="900" font-size="11" fill="#111418">THANK YOU</text>${[64, 76, 88, 100].map((y) => `<line x1="68" x2="132" y1="${y}" y2="${y}" stroke="#d8d2c4" stroke-width="3"/>`).join("")}<text x="100" y="116" text-anchor="middle" font-family="Archivo, Arial Black, Arial, sans-serif" font-weight="800" font-size="9" fill="#0e7c78">CIRCLE MEMBER</text></svg>`,
  };
  return { esc, usd, usdM, store, token, setToken, api, header, ART, lang, L, translate };
})();
