// Read-only view. This file holds no personal data: the log is read from a private
// repository with a key that each person saves on their own device.
import { streakInfo, localDate, daysBetween } from "./streak.js";

const REPO = { owner: "mmmitev987", name: "Fitness-app" };
const LABELS = { chest: "Chest", back: "Back", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", abs: "Abs", quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", cardio: "Cardio", full: "Full body" };
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};

/* Body figure: front centred on x=50, back on x=150. Paired parts are mirrored. */
const both = (cx, draw) => draw(1, cx) + `<g transform="matrix(-1 0 0 1 ${2 * cx} 0)">${draw(1, cx)}</g>`;
const oval = (dx, y, rx, ry, tilt = 0) => (s, cx) => `<ellipse cx="${cx + s * dx}" cy="${y}" rx="${rx}" ry="${ry}" transform="rotate(${s * tilt} ${cx + s * dx} ${y})" CLS/>`;
const silhouette = (cx) => `<g class="base"><circle cx="${cx}" cy="14" r="9"/><rect x="${cx - 4}" y="20" width="8" height="12"/>
  <path d="M${cx - 18} 31h36l-4 36 3 28h-34l3-28z"/>
  ${both(cx, (s) => `<path d="M${cx + s * 16} 33q10 0 12 14l5 48q-5 4-8 0l-9-44zM${cx + s} 92h${s * 17}l-3 50-3 52h${s * -7}l${s * -4}-52z"/>`)}</g>`;
const PARTS = {
  shoulders: both(50, oval(21, 38, 7, 7)) + both(150, oval(21, 38, 7, 7)),
  chest: both(50, (s, cx) => `<path d="M${cx + s} 36h${s * 12}q4 8 1 16q-8 4 ${s * -13} 0z" CLS/>`),
  biceps: both(50, oval(24, 56, 4.5, 11, -8)),
  triceps: both(150, oval(24, 56, 4.5, 11, -8)),
  abs: `<rect x="42" y="57" width="16" height="32" rx="5" CLS/>`,
  back: both(150, (s, cx) => `<path d="M${cx + s} 33h${s * 13}l${s} 22l${s * -5} 24h${s * -9}z" CLS/>`),
  glutes: both(150, oval(8, 94, 8, 9)),
  quads: both(50, oval(9, 120, 7, 23, -3)),
  hamstrings: both(150, oval(9, 125, 6.5, 20, -3)),
  calves: both(150, oval(8.5, 164, 5, 15)),
};
function figure(opacity) {
  return `<svg class="figure" viewBox="0 0 200 212" role="img" aria-label="Muscles, front and back">${silhouette(50)}${silhouette(150)}
    ${Object.entries(PARTS).map(([m, s]) => `<g data-m="${m}"><title>${LABELS[m]}</title>${s.replaceAll("CLS", 'class="bg"')}${s.replaceAll("CLS", `class="m" fill-opacity="${opacity(m)}"`)}</g>`).join("")}
    <text x="50" y="208">Front</text><text x="150" y="208">Back</text></svg>`;
}


const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
let key = store.get("fit-key"), log = store.get("fit-log"), who = store.get("fit-who"), day = localDate(), shown = "";
const openDays = {};

/* Loading: list the files, then fetch only those this device hasn't seen yet. */
class KeyError extends Error {}
async function github(path, token, query) {
  const r = await fetch("https://api.github.com/" + path, {
    method: query ? "POST" : "GET", cache: "no-store", credentials: "omit",
    headers: { authorization: "Bearer " + token, accept: "application/vnd.github+json" },
    body: query && JSON.stringify({ query }),
  });
  if (r.status === 401) throw new KeyError("GitHub didn't accept this key. It may have expired or been deleted.");
  if (r.status === 404) throw new KeyError("This key can't read the log. Check that it has Contents: Read-only access to the right repository.");
  if (!r.ok) throw new Error(`GitHub returned an error (${r.status}). Try again in a few minutes.`);
  const j = await r.json();
  if (query && !j.data?.repository) throw new Error("GitHub couldn't load the log. Try again in a few minutes.");
  return j;
}
async function fetchLog(token) {
  const { tree } = await github(`repos/${REPO.owner}/${REPO.name}/git/trees/main?recursive=1`, token);
  const ids = new Set(), files = [];
  for (const f of tree) {
    const m = f.path.match(/^data\/(food\/)?([^/]+)\/([^/]+)$/);
    if (!m || f.type !== "blob") continue;
    ids.add(m[2]);
    if (m[3].endsWith(".json")) files.push({ user: m[2], kind: m[1] ? "meals" : "workouts", sha: f.sha });
  }
  const old = log?.blobs ?? {}, blobs = {};
  for (const f of files) if (old[f.sha]) blobs[f.sha] = old[f.sha];
  const missing = [...new Set(files.map((f) => f.sha))].filter((s) => !blobs[s] && /^[0-9a-f]+$/.test(s));
  for (let i = 0; i < missing.length; i += 100) {
    const part = missing.slice(i, i + 100);
    const { data } = await github("graphql", token, `{repository(owner:"${REPO.owner}",name:"${REPO.name}"){${part.map((s, n) => `f${n}:object(oid:"${s}"){...on Blob{text}}`).join("")}}}`);
    part.forEach((s, n) => { try { blobs[s] = JSON.parse(data.repository[`f${n}`].text); } catch {} });
  }
  return { ids: [...ids].sort(), files, blobs, at: Date.now() };
}
const people = () => log.ids.map((id) => {
  const pick = (kind) => log.files.filter((f) => f.user === id && f.kind === kind).map((f) => log.blobs[f.sha]).filter((x) => x?.id && x.date);
  return { id, name: id[0].toUpperCase() + id.slice(1), meals: pick("meals").filter((m) => Number.isFinite(m.calories)), workouts: pick("workouts").filter((w) => Array.isArray(w.muscles)) };
});

const niceDate = (d, today) => {
  const n = daysBetween(d, today);
  if (n === 0) return "Today";
  if (n === 1) return "Yesterday";
  return new Date(d + "T12:00").toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
};
function statusLine(s) {
  if (!s.last) return "No workouts yet";
  if (s.trainedToday) return "Worked out today";
  if (!s.current) return `Streak ended. Last workout was ${daysBetween(s.last, day)} days ago`;
  return s.daysLeft === 0 ? "Last day to keep the streak" : "Not yet today. Streak is safe until tomorrow";
}
function calendar(workouts) {
  const on = new Map();
  for (const w of workouts) on.set(w.date, [...(on.get(w.date) || []), ...w.muscles]);
  const now = new Date(day + "T12:00");
  const start = new Date(now);
  start.setDate(now.getDate() - ((now.getDay() + 6) % 7) - 28);
  const grid = el("div", { className: "cal" }, ...["M", "T", "W", "T", "F", "S", "S"].map((d) => el("span", { className: "wd", textContent: d })));
  for (let i = 0; i < 35; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const key = localDate(d), muscles = on.get(key);
    grid.append(el("span", {
      textContent: d.getDate(),
      className: [muscles && "on", key === day && "now", key > day && "later"].filter(Boolean).join(" "),
      title: muscles ? [...new Set(muscles)].map((m) => LABELS[m]).join(", ") : "",
    }));
  }
  return grid;
}
const byTime = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
const row = (title, meta) => el("li", {}, el("div", { textContent: title }), el("div", { className: "meta", textContent: meta }));
function foodLog(p) {
  const byDay = new Map([[day, []]]);
  for (const m of p.meals) if (m.date <= day && daysBetween(m.date, day) < 7) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
  return el("div", {}, ...[...byDay].sort((a, b) => b[0].localeCompare(a[0])).map(([date, meals]) => {
    const k = p.id + date, total = meals.reduce((n, m) => n + m.calories, 0);
    const d = el("details", { open: openDays[k] ?? date === day }, el("summary", {}, el("span", { textContent: niceDate(date, day) }), el("b", { textContent: total.toLocaleString("en") + " kcal" })));
    d.ontoggle = () => { openDays[k] = d.open; };
    d.append(meals.length
      ? el("ul", { className: "recent" }, ...meals.sort(byTime).map((m) => row(m.food, `${String(m.meal)[0].toUpperCase() + String(m.meal).slice(1)} · ${m.calories.toLocaleString("en")} kcal`)))
      : el("p", { className: "meta", textContent: "No meals logged yet." }));
    return d;
  }));
}
function detail(p) {
  const last = {};
  for (const w of p.workouts) for (const m of w.muscles.includes("full") ? Object.keys(PARTS) : w.muscles)
    if (w.date <= day && (!last[m] || w.date > last[m])) last[m] = w.date;
  const map = el("div");
  map.innerHTML = figure((m) => { const n = last[m] ? daysBetween(last[m], day) : 99; return n <= 1 ? 1 : n <= 3 ? 0.6 : n <= 6 ? 0.3 : 0; });
  const legend = el("div", { className: "key" });
  for (const [o, t] of [[1, "0–1 days"], [.6, "2–3"], [.3, "4–6"], [0, "7+"]]) {
    const sw = el("i"); sw.style.background = `color-mix(in srgb, var(--c) ${o * 100}%, var(--body))`;
    legend.append(el("span", {}, sw, t));
  }
  const recent = [...p.workouts].sort((a, b) => b.date.localeCompare(a.date) || byTime(b, a)).slice(0, 10);
  return [el("h2", { textContent: p.name }),
    el("h3", { textContent: "Food (estimated calories)" }), foodLog(p),
    el("h3", { textContent: "Last 5 weeks" }), calendar(p.workouts),
    el("h3", { textContent: "Days since each muscle was trained" }), map, legend,
    el("h3", { textContent: "Recent workouts" }),
    recent.length ? el("ul", { className: "recent" }, ...recent.map((w) => row(w.muscles.map((m) => LABELS[m] ?? m).join(", "), [niceDate(w.date, day), w.minutes && `${w.minutes} min`, w.note].filter(Boolean).join(" · "))))
      : el("p", { className: "meta", textContent: "Nothing logged yet." })];
}
function render() {
  $("#unlock").hidden = !!key; $("#main").hidden = !key || !log; $("#refresh").hidden = !key;
  if (!key || !log) return;
  $("#updated").textContent = "Updated " + new Date(log.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const now = JSON.stringify([log.files, who, day]);
  if (now === shown) return; // nothing new: keep the scroll position and open days
  shown = now;
  const all = people(), current = Math.max(0, all.findIndex((p) => p.id === who));
  $("#tabs").replaceChildren(...all.map((p, i) => {
    const s = streakInfo(p.workouts, day);
    const b = el("button", { type: "button", onclick: () => { who = p.id; store.set("fit-who", who); render(); } },
      el("strong", { textContent: p.name }), el("b", { textContent: s.current }), el("span", { className: "meta", textContent: s.current === 1 ? "workout day in a row" : "workout days in a row" }),
      el("span", { className: "now", textContent: statusLine(s) }), el("span", { className: "meta", textContent: `Best: ${s.best}` }));
    b.setAttribute("aria-pressed", i === current); b.style.setProperty("--c", `var(--p${i % 2})`);
    return b;
  }));
  if (!all.length) return;
  $("#detail").style.setProperty("--c", `var(--p${current % 2})`);
  $("#detail").replaceChildren(...detail(all[current]));
}

const problem = (m) => { $("#problem").hidden = !m; $("#problem").textContent = m ?? ""; };
function forget(message) {
  key = log = null; shown = "";
  for (const k of ["fit-key", "fit-log", "fit-who"]) localStorage.removeItem(k);
  problem(); $("#keyError").textContent = message ?? ""; render();
}
let busy = false;
async function refresh() {
  day = localDate();
  if (!key || busy) return render();
  busy = true; $("#refresh").textContent = "Updating"; render();
  const used = key;
  try {
    const next = await fetchLog(used);
    if (key !== used) return;
    log = next; store.set("fit-log", log); problem();
  } catch (e) {
    if (key !== used) return;
    if (e instanceof KeyError) forget(e.message);
    else problem(e instanceof TypeError ? (log ? "You're offline. Showing the last saved log." : "Couldn't reach GitHub. Check your connection.") : e.message);
  } finally { busy = false; $("#refresh").textContent = "Refresh"; render(); }
}
$("#unlock").onsubmit = async (e) => {
  e.preventDefault();
  const token = $("#key").value.trim(), b = e.target.querySelector("button");
  if (!token) return;
  b.disabled = true; $("#keyError").textContent = "";
  try {
    log = await fetchLog(token); key = token;
    store.set("fit-key", key); store.set("fit-log", log); $("#key").value = "";
    navigator.storage?.persist?.();
  } catch (x) { $("#keyError").textContent = x instanceof TypeError ? "Couldn't reach GitHub. Check the key and your connection." : x.message; }
  b.disabled = false; render();
};
$("#refresh").onclick = refresh;
$("#forget").onclick = () => { if (confirm("Remove the key and saved log from this device?")) forget(); };
document.addEventListener("visibilitychange", () => document.hidden || refresh());
setInterval(() => document.hidden || refresh(), 60000);
refresh();
