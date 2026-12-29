"use strict";

const STORAGE_KEY = "compareit-apartamente-v1";
const COMPROMISE_EUR = 100;

/* 7 criterii, toate egale, fără ponderi: 6 cu note manuale 1–5 plus
   mp utili interior, notat automat pe scară fixă (vezi mpScore). */
const CRITERIA = [
  { key: "pozitie", label: "Poziție" },
  { key: "compartimentare", label: "Compartimentare" },
  { key: "luminozitate", label: "Luminozitate" },
  { key: "balcon", label: "Balcon / terasă" },
  { key: "etaj", label: "Etaj" },
  { key: "parcare", label: "Parcare" },
];
/* Criterii noi: apartamentele salvate înainte de introducerea lor pornesc
   de la 3 (neutru), până le modifică Alex. */
const DEFAULT_NOTES = { compartimentare: 3, luminozitate: 3 };

let apartments = load();
let formNotes = {};

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}
function saveLocal() { localStorage.setItem(STORAGE_KEY, JSON.stringify(apartments)); }

/* Salvare online (Cloudflare D1 prin /api/compareit): serverul e sursa de
   adevăr, localStorage rămâne cache/fallback offline. */
let syncState = "loading"; // loading | saving | saved | error
function setSync(state, text) {
  syncState = state;
  const el = document.getElementById("sync-status");
  if (!el) return;
  el.textContent = text;
  el.className = "sync-status" + (state === "saved" ? " ok" : state === "error" ? " err" : "");
}
async function pushOnline() {
  setSync("saving", "Se salvează online…");
  try {
    const res = await fetch("/api/compareit", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apartments }),
    });
    if (!res.ok) throw new Error(res.status);
    setSync("saved", "Salvat online ✓");
    return true;
  } catch {
    setSync("error", "Nu s-a putut salva online — datele sunt păstrate pe acest dispozitiv.");
    return false;
  }
}
function save() { saveLocal(); pushOnline(); }

async function loadOnline() {
  try {
    const res = await fetch("/api/compareit", { cache: "no-store" });
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    if (Array.isArray(data.apartments)) {
      // Serverul are date: ele câștigă, identic pe orice dispozitiv.
      apartments = data.apartments;
      saveLocal();
      render();
      setSync("saved", "Salvat online ✓");
    } else if (apartments.length) {
      // Prima deschidere cu date doar locale: migrare automată, o singură dată.
      await pushOnline();
    } else {
      setSync("saved", "Salvat online ✓");
    }
  } catch {
    setSync("error", "Fără conexiune la salvarea online — vezi datele de pe acest dispozitiv.");
  }
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => {
  const editing = document.getElementById("f-id")?.value;
  if (!document.hidden && syncState !== "saving" && !editing) loadOnline();
});

const num = v => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const fmtEur = v => v == null ? "—" :
  Math.round(v).toLocaleString("ro-RO") + " €";
const fmtNum = v => v == null ? "—" :
  Number(v).toLocaleString("ro-RO", { maximumFractionDigits: 2 });
const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Scor automat mp utili interior, scară fixă liniară:
   60 mp = 1, 65 = 2, 70 = 3, 75 = 4, 80+ = 5, sub 60 rămâne 1. */
function mpScore(a) {
  const mp = num(a.mp);
  if (mp == null) return null;
  return Math.min(5, Math.max(1, 1 + (mp - 60) / 5));
}
function noteValue(a, key) {
  const n = a.note?.[key];
  if (n >= 1 && n <= 5) return n;
  return DEFAULT_NOTES[key] ?? null;
}
/* Nota totală = media celor 7 criterii, toate egale. Nota veche de mp
   (note.mp) nu se mai folosește; contează doar numărul de mp. */
function score(a) {
  const values = CRITERIA.map(c => noteValue(a, c.key)).filter(v => v != null);
  const ms = mpScore(a);
  if (ms != null) values.push(ms);
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}
const fmtScore = v => v == null ? "—" :
  v.toLocaleString("ro-RO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function avansTotal(a) {
  const p = num(a.avansPropriu), c = num(a.avansCredit);
  return (p == null && c == null) ? null : (p || 0) + (c || 0);
}
/* Cost lunar efectiv, formula confirmată de Alex:
   rata + (investiție + comision agenție + avans din credit) / 36 luni.
   Avansul din cont propriu nu intră în calculul lunar. */
function costuriInitialeLuna(a) {
  return ((num(a.investitie) || 0) + (num(a.comision) || 0) +
          (num(a.avansCredit) || 0)) / 36;
}
function costEfectiv(a) {
  const rata = num(a.rata);
  return rata == null ? null : rata + costuriInitialeLuna(a);
}
function totalDePlatit(a) {
  const rata = num(a.rata), ani = num(a.perioada);
  if (rata == null || ani == null) return null;
  return (avansTotal(a) || 0) + (num(a.comision) || 0) +
         (num(a.investitie) || 0) + rata * 12 * ani;
}

/* Câștigătorul: nota totală cea mai mare dintre apartamentele al căror cost
   lunar efectiv e cu cel mult 100 €/lună peste minim (exact +100 e în
   limită). Un apartament cu notă mai mare, dar peste limită, nu câștigă. */
function analyze() {
  const items = apartments.map(a => ({
    a, score: score(a), rata: num(a.rata),
    initialMonthly: costuriInitialeLuna(a), effective: costEfectiv(a),
  }));
  const withCost = items.filter(i => i.effective != null);
  const cheapest = withCost.length
    ? withCost.reduce((m, i) => i.effective < m.effective ? i : m) : null;
  for (const i of items) {
    i.diff = (cheapest && i.effective != null) ? i.effective - cheapest.effective : null;
    i.overLimit = i.diff != null && i.diff > COMPROMISE_EUR;
  }
  const scored = items.filter(i => i.score != null);
  const bestScore = scored.length
    ? scored.reduce((m, i) => i.score > m.score ? i : m) : null;
  /* Eligibile: notate și în limita de compromis. Fără niciun cost efectiv
     nu există minim, deci câștigă pur și simplu nota cea mai mare. */
  const eligible = cheapest
    ? scored.filter(i => i.diff != null && i.diff <= COMPROMISE_EUR)
    : scored;
  const winner = eligible.length
    ? eligible.reduce((m, i) => i.score > m.score ? i : m)
    : cheapest || bestScore || items[0] || null;
  const compromise = !!winner && !!cheapest &&
    winner.a.id !== cheapest.a.id &&
    winner.diff != null && winner.diff > 0 && winner.diff <= COMPROMISE_EUR;
  /* Cel mai bun peste limită, dacă nota lui o depășește pe a câștigătorului:
     se afișează explicit de ce nu câștigă. */
  const overLimitBest = bestScore && bestScore.overLimit &&
    (!winner || winner.score == null || bestScore.score > winner.score)
    ? bestScore : null;

  for (const i of items) {
    i.isWinner = !!winner && i.a.id === winner.a.id;
    i.isCheapest = !!cheapest && i.a.id === cheapest.a.id;
    i.higherButOver = !!overLimitBest && i.a.id === overLimitBest.a.id;
  }
  const ordered = [...items].sort((x, y) =>
    (y.isWinner - x.isWinner) ||
    ((y.score ?? -1) - (x.score ?? -1)) ||
    ((x.effective ?? Infinity) - (y.effective ?? Infinity)));
  return { items, ordered, winner, cheapest, bestScore, compromise, overLimitBest };
}

/* ---------- Randare ---------- */

function emptyHtml() {
  return `<div class="empty"><strong>Niciun apartament încă</strong>
    Adaugă primul apartament din tab-ul „Adaugă” și comparația apare aici.</div>`;
}

function render() {
  const { ordered, winner, cheapest, compromise, overLimitBest } = analyze();
  renderBanner(ordered, winner, cheapest, compromise, overLimitBest);
  renderCompare(ordered);
  renderFinance(ordered);
  renderRanking(ordered, compromise);
  renderManage(ordered);
}

function overLimitText(i) {
  return `„${esc(i.a.nume)}” are notă mai mare (${i.score.toFixed(2)} / 5), dar
    +${fmtNum(i.diff)} €/lună cost efectiv peste minim, peste compromisul de ${COMPROMISE_EUR} €,
    deci nu câștigă.`;
}

function renderBanner(ordered, winner, cheapest, compromise, overLimitBest) {
  const el = document.getElementById("winner-banner");
  if (!ordered.length || !winner) { el.innerHTML = ""; return; }
  const w = winner.a;
  let extra = "";
  if (compromise && cheapest) {
    extra = `<p class="compromise">Compromis acceptat: +${fmtNum(winner.diff)} €/lună cost efectiv față de
      „${esc(cheapest.a.nume)}”, în limita de ${COMPROMISE_EUR} €/lună, pentru nota mai mare.</p>`;
  }
  if (overLimitBest) {
    extra += `<p class="compromise">${overLimitText(overLimitBest)}</p>`;
  }
  el.innerHTML = `<div class="banner">
    <h2>Recomandat: ${esc(w.nume)}</h2>
    <p>Notă totală ${winner.score != null ? winner.score.toFixed(2) + " / 5" : "—"}${
      winner.effective != null ? ` · cost efectiv ${fmtNum(winner.effective)} €/lună` : ""}${
      winner.diff != null ? winner.diff === 0 ? " · cost efectiv minim" :
        ` · +${fmtNum(winner.diff)} €/lună față de minim` : ""}</p>
    ${extra}</div>`;
}

/* Tabel autodimensionat: coloana de etichete îngustă, restul împărțit egal,
   ca toate apartamentele (2–4) să încapă pe lățimea telefonului. */
function tableOpen(ordered) {
  const n = ordered.length;
  const labelPct = n <= 1 ? 45 : n === 2 ? 34 : n === 3 ? 28 : 24;
  const colPct = (100 - labelPct) / n;
  const cols = `<col style="width:${labelPct}%">` +
    ordered.map(() => `<col style="width:${colPct}%">`).join("");
  return `<div class="table-scroll"><table class="${n > 4 ? "many" : "fit"}">
    <colgroup>${cols}</colgroup>`;
}
function headRow(ordered) {
  return `<tr><th></th>${ordered.map(i => `
    <th class="${i.isWinner ? "winner" : ""}">${esc(i.a.nume)}
      <span class="sub">${i.score != null ? i.score.toFixed(2) + " / 5" : "Fără note"}</span>
      ${i.isWinner ? '<span class="badge">Câștigător</span>' : ""}
      ${i.higherButOver ? '<span class="badge cheap">Peste compromis</span>' : ""}
      ${i.isCheapest && !i.isWinner ? '<span class="badge cheap">Cost efectiv minim</span>' : ""}
    </th>`).join("")}</tr>`;
}
function editBtn(a) {
  return `<button type="button" class="btn edit" data-edit="${a.id}">Modifică</button>`;
}
function editRow(ordered) {
  return row("", ordered, i => editBtn(i.a), "edit-row");
}
function row(label, ordered, fn, cls = "") {
  return `<tr class="${cls}"><td>${label}</td>${ordered.map(i =>
    `<td class="${i.isWinner ? "winner" : ""}">${fn(i)}</td>`).join("")}</tr>`;
}

function renderCompare(ordered) {
  const el = document.getElementById("compare-wrap");
  if (!ordered.length) { el.innerHTML = emptyHtml(); return; }
  el.innerHTML = `${tableOpen(ordered)}
    <thead>${headRow(ordered)}</thead><tbody>
    ${row("Poziție", ordered, i => esc(i.a.pozitie) || "—")}
    ${row("Mp utili interior", ordered, i => num(i.a.mp) == null ? "—" :
        `${fmtNum(num(i.a.mp))} (scor ${fmtScore(mpScore(i.a))})`)}
    ${row("Balcon / terasă", ordered, i => esc(i.a.balcon) || "—")}
    ${row("Etaj", ordered, i => esc(i.a.etaj) || "—")}
    ${row("Parcare", ordered, i => i.a.parcare === "" || i.a.parcare == null ? "—" :
        i.a.parcare === "0" ? "Fără" : i.a.parcare + (i.a.parcare === "1" ? " loc" : " locuri"))}
    ${CRITERIA.map(c => row(c.label, ordered,
        i => noteValue(i.a, c.key) != null ? noteValue(i.a, c.key) + " / 5" : "—")).join("")}
    ${row("Notă totală", ordered,
        i => i.score != null ? i.score.toFixed(2) + " / 5" : "—", "total")}
    ${row("Rată / lună", ordered,
        i => i.rata != null ? fmtNum(i.rata) + " €" : "—")}
    ${row("Costuri inițiale / lună", ordered,
        i => i.rata != null ? fmtNum(i.initialMonthly) + " €" : "—")}
    ${row("Cost efectiv / lună", ordered,
        i => i.effective != null ? fmtNum(i.effective) + " €" : "—", "total")}
    ${row("Diferență cost efectiv", ordered, i =>
        i.diff == null ? "—" : i.diff === 0
          ? '<span class="diff-zero">minim</span>'
          : `<span class="diff-pos">+${fmtNum(i.diff)} €</span>`)}
    ${editRow(ordered)}
    </tbody></table></div>
    <p class="hint">Cost efectiv / lună = rată + (investiție + comision + avans din credit) / 36 luni.
    Avansul din cont propriu nu intră în calculul lunar.</p>`;
}

function renderFinance(ordered) {
  const el = document.getElementById("finance-wrap");
  if (!ordered.length) { el.innerHTML = emptyHtml(); return; }
  el.innerHTML = `${tableOpen(ordered)}
    <thead>${headRow(ordered)}</thead><tbody>
    ${row("Preț total", ordered, i => fmtEur(num(i.a.pret)))}
    ${row("Avans propriu", ordered, i => fmtEur(num(i.a.avansPropriu)))}
    ${row("Avans credit", ordered, i => fmtEur(num(i.a.avansCredit)))}
    ${row("Avans total", ordered, i => fmtEur(avansTotal(i.a)), "total")}
    ${row("Credit ipotecar", ordered, i => fmtEur(num(i.a.credit)))}
    ${row("Comision", ordered, i => fmtEur(num(i.a.comision)))}
    ${row("Investiție", ordered, i => fmtEur(num(i.a.investitie)))}
    ${row("Dobândă", ordered, i => num(i.a.dobanda) != null ? fmtNum(num(i.a.dobanda)) + " %" : "—")}
    ${row("Perioadă", ordered, i => num(i.a.perioada) != null ? fmtNum(num(i.a.perioada)) + " ani" : "—")}
    ${row("Rată / lună", ordered,
        i => i.rata != null ? fmtNum(i.rata) + " €" : "—")}
    ${row("Costuri inițiale / lună", ordered,
        i => i.rata != null ? fmtNum(i.initialMonthly) + " €" : "—")}
    ${row("Cost efectiv / lună", ordered,
        i => i.effective != null ? fmtNum(i.effective) + " €" : "—", "total")}
    ${row("Diferență cost efectiv", ordered, i =>
        i.diff == null ? "—" : i.diff === 0
          ? '<span class="diff-zero">minim</span>'
          : `<span class="diff-pos">+${fmtNum(i.diff)} €</span>`)}
    ${row("Total estimat", ordered, i => fmtEur(totalDePlatit(i.a)), "total")}
    ${editRow(ordered)}
    </tbody></table></div>
    <p class="hint">Cost efectiv / lună = rată + (investiție + comision + avans din credit) / 36 luni;
    avansul din cont propriu nu intră în calculul lunar. Total estimat = avans total + comision + investiție + rată × 12 × ani.
    Rata e cea estimată pentru primii 5 ani, deci totalul e orientativ.</p>`;
}

function renderRanking(ordered, compromise) {
  const el = document.getElementById("ranking-wrap");
  if (!ordered.length) { el.innerHTML = emptyHtml(); return; }
  el.innerHTML = ordered.map((i, idx) => `
    <article class="rank-card ${i.isWinner ? "winner" : ""}">
      <div class="rank-num">${idx + 1}</div>
      <div class="rank-body">
        <h3>${esc(i.a.nume)} ${i.isWinner ? '<span class="badge">Câștigător</span>' : ""}</h3>
        <p>${[i.a.pozitie, num(i.a.mp) != null ? fmtNum(num(i.a.mp)) + " mp" : "",
              i.a.balcon, i.a.etaj ? "etaj " + i.a.etaj : ""]
              .filter(Boolean).map(esc).join(" · ")}</p>
        <p>${i.rata != null ? "Rată " + fmtNum(i.rata) + " €/lună · costuri inițiale " +
          fmtNum(i.initialMonthly) + " €/lună · <strong>cost efectiv " +
          fmtNum(i.effective) + " €/lună</strong>" : "Fără rată introdusă"}${
          i.diff > 0 ? ` · <span class="diff-pos">+${fmtNum(i.diff)} €/lună</span> față de minim` :
          i.diff === 0 ? " · cost efectiv minim" : ""}</p>
        ${i.isWinner && compromise ? `<p><strong>Compromis în limita de ${COMPROMISE_EUR} €/lună pentru nota mai mare.</strong></p>` : ""}
        ${i.higherButOver ? `<p><strong>Notă mai mare, dar +${fmtNum(i.diff)} €/lună cost efectiv peste minim, peste compromisul de ${COMPROMISE_EUR} €, deci nu câștigă.</strong></p>` : ""}
        <p class="notes-line">${CRITERIA.map(c =>
          `${c.label}: ${noteValue(i.a, c.key) ?? "—"}`).join(" · ")} ·
          Mp utili interior: ${num(i.a.mp) == null ? "—" :
            `${fmtNum(num(i.a.mp))} (scor ${fmtScore(mpScore(i.a))})`}</p>
        ${editBtn(i.a)}
      </div>
      <div class="rank-score">
        <div class="score">${i.score != null ? i.score.toFixed(2) : "—"}</div>
        <div class="of">din 5</div>
      </div>
    </article>`).join("");
}

function renderManage(ordered) {
  const section = document.getElementById("manage-section");
  if (section) section.hidden = !ordered.length;
  const el = document.getElementById("manage-wrap");
  el.innerHTML = ordered.map(i => `
    <div class="manage-card">
      <div class="grow"><h3>${esc(i.a.nume)}</h3>
        <p>${i.score != null ? "Notă " + i.score.toFixed(2) + " / 5" : "Fără note"}${
          i.effective != null ? " · cost efectiv " + fmtNum(i.effective) + " €/lună" : ""}</p></div>
      <div class="manage-actions">
        ${editBtn(i.a)}
        <button type="button" class="btn danger" data-delete="${i.a.id}">Șterge</button>
      </div>
    </div>`).join("");
}

/* Butoanele Modifică/Șterge apar în mai multe tab-uri: un singur handler. */
document.addEventListener("click", e => {
  const edit = e.target.closest("[data-edit]");
  if (edit) { startEdit(edit.dataset.edit); return; }
  const del = e.target.closest("[data-delete]");
  if (del) removeApartment(del.dataset.delete);
});

/* ---------- Formular ---------- */

const FIELDS = ["nume", "pozitie", "mp", "etaj", "balcon", "parcare",
  "pret", "comision", "avansPropriu", "avansCredit", "credit",
  "investitie", "dobanda", "perioada", "rata"];
const FIELD_IDS = {
  nume: "f-nume", pozitie: "f-pozitie", mp: "f-mp", etaj: "f-etaj",
  balcon: "f-balcon", parcare: "f-parcare", pret: "f-pret",
  comision: "f-comision", avansPropriu: "f-avans-propriu",
  avansCredit: "f-avans-credit", credit: "f-credit",
  investitie: "f-investitie", dobanda: "f-dobanda",
  perioada: "f-perioada", rata: "f-rata",
};

function buildNoteFields() {
  const wrap = document.getElementById("notes-fields");
  wrap.innerHTML = CRITERIA.map(c => `
    <div class="note-row">
      <span class="note-label">${c.label}</span>
      <span class="stars" data-criterion="${c.key}">
        ${[1, 2, 3, 4, 5].map(n =>
          `<button type="button" data-note="${n}" aria-label="Nota ${n}">${n}</button>`).join("")}
      </span>
    </div>`).join("");
  wrap.querySelectorAll(".stars").forEach(group => {
    group.querySelectorAll("button").forEach(btn =>
      btn.addEventListener("click", () => {
        const key = group.dataset.criterion, n = Number(btn.dataset.note);
        formNotes[key] = formNotes[key] === n ? null : n;
        paintNotes();
      }));
  });
}
function paintNotes() {
  document.querySelectorAll(".stars").forEach(group => {
    const key = group.dataset.criterion;
    group.querySelectorAll("button").forEach(btn =>
      btn.classList.toggle("on", formNotes[key] === Number(btn.dataset.note)));
  });
}

function resetForm() {
  document.getElementById("apt-form").reset();
  document.getElementById("f-id").value = "";
  formNotes = {};
  paintNotes();
  document.getElementById("form-title").textContent = "Adaugă apartament";
  document.getElementById("save-btn").textContent = "Salvează apartamentul";
  document.getElementById("cancel-edit").hidden = true;
  document.getElementById("form-error").hidden = true;
}

function startEdit(id) {
  const a = apartments.find(x => x.id === id);
  if (!a) return;
  resetForm();
  document.getElementById("f-id").value = a.id;
  for (const f of FIELDS) document.getElementById(FIELD_IDS[f]).value = a[f] ?? "";
  formNotes = { ...DEFAULT_NOTES, ...(a.note || {}) };
  delete formNotes.mp; // nota veche de mp nu se mai folosește
  paintNotes();
  document.getElementById("form-title").textContent = "Modifici: " + a.nume;
  document.getElementById("save-btn").textContent = "Salvează modificările";
  document.getElementById("cancel-edit").hidden = false;
  switchTab("adauga");
  document.getElementById("apt-form").scrollIntoView({ behavior: "smooth", block: "start" });
}

function removeApartment(id) {
  const a = apartments.find(x => x.id === id);
  if (!a) return;
  if (!confirm(`Ștergi apartamentul „${a.nume}”?`)) return;
  apartments = apartments.filter(x => x.id !== id);
  save();
  if (document.getElementById("f-id").value === id) resetForm();
  render();
}

document.getElementById("apt-form").addEventListener("submit", e => {
  e.preventDefault();
  const data = {};
  for (const f of FIELDS) data[f] = document.getElementById(FIELD_IDS[f]).value.trim();
  const err = document.getElementById("form-error");
  if (!data.nume) {
    err.textContent = "Dă un nume apartamentului, ca să-l recunoști în comparație.";
    err.hidden = false;
    return;
  }
  err.hidden = true;
  data.note = { ...formNotes };
  const id = document.getElementById("f-id").value;
  if (id) {
    const idx = apartments.findIndex(x => x.id === id);
    if (idx >= 0) apartments[idx] = { ...apartments[idx], ...data };
  } else {
    apartments.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), ...data });
  }
  save();
  resetForm();
  render();
  switchTab("comparatie");
});
document.getElementById("cancel-edit").addEventListener("click", resetForm);

/* ---------- Tab-uri ---------- */

function switchTab(name) {
  document.querySelectorAll(".tab-panel").forEach(p =>
    p.classList.toggle("active", p.id === "tab-" + name));
  document.querySelectorAll(".bottom-nav button").forEach(b =>
    b.classList.toggle("active", b.dataset.tab === name));
}
document.querySelectorAll(".bottom-nav button").forEach(b =>
  b.addEventListener("click", () => switchTab(b.dataset.tab)));

buildNoteFields();
render();
loadOnline();
