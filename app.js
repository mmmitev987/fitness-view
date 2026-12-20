// Read-only view. This file holds no personal data: the log is read from a private
// repository with a key that each person saves on their own device.
import { streakInfo, localDate, daysBetween } from "./streak.js";
import { goalFor, progress, describe } from "./goals.js";
import { exerciseHistory, changeText, setsText } from "./exercises.js";

const REPO = { owner: "mmmitev987", name: "Fitness-app" };
const LABELS = { chest: "Chest", back: "Back", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms", abs: "Abs", quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", cardio: "Cardio", full: "Full body" };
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
  forearms: both(50, oval(27, 80, 3.8, 11.5, -8)) + both(150, oval(27, 80, 3.8, 11.5, -8)),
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
    if (f.path === "data/goals.json") files.push({ kind: "goals", sha: f.sha });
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
  const goals = log.blobs[log.files.find((f) => f.kind === "goals")?.sha]?.[id] ?? [];
  return { id, goals, name: id[0].toUpperCase() + id.slice(1), meals: pick("meals").filter((m) => Number.isFinite(m.calories)), workouts: pick("workouts").filter((w) => Array.isArray(w.muscles)) };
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
let selected = null, back = 0; // the day being viewed (null = today), and 5-week steps into the past
const viewed = () => selected ?? day;
const kcal = (n) => n.toLocaleString("en") + " kcal";
const MACROS = [["protein", "Protein"], ["fat", "Fat"], ["carbs", "Carbs"]];
const hasMacros = (m) => MACROS.every(([k]) => Number.isFinite(m[k]));
function macroTotals(meals) {
  const known = meals.filter(hasMacros), missing = meals.length - known.length;
  if (!known.length) return [];
  const out = [el("dl", { className: "macros" }, ...MACROS.map(([k, label]) =>
    el("div", {}, el("dt", { textContent: label }), el("dd", { textContent: `${Math.round(known.reduce((n, m) => n + m[k], 0))} g` }))))];
  if (missing) out.push(el("p", { className: "meta", textContent: `Protein, fat and carbs don't include ${missing} item${missing === 1 ? "" : "s"} logged without them.` }));
  return out;
}
const longDate = (d) => new Date(d + "T12:00").toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });
function calendar(p) {
  const on = new Map(), ate = new Map();
  for (const w of p.workouts) on.set(w.date, [...(on.get(w.date) ?? []), ...w.muscles]);
  for (const m of p.meals ?? []) ate.set(m.date, [...(ate.get(m.date) ?? []), m]);
  const start = new Date(day + "T12:00");
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 28 - back * 35);
  const grid = el("div", { className: "cal" }, ...["M", "T", "W", "T", "F", "S", "S"].map((d) => el("span", { className: "wd", textContent: d })));
  const end = new Date(start); end.setDate(start.getDate() + 34);
  for (let i = 0; i < 35; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const date = localDate(d), muscles = on.get(date);
    const goals = progress(goalFor(p.goals, date), ate.get(date) ?? []);
    const b = el("button", {
      type: "button", textContent: d.getDate(), disabled: date > day,
      className: [muscles && "on", date === day && "now", date > day && "later"].filter(Boolean).join(" "),
      onclick: () => { selected = date === day ? null : date; render(); },
    });
    b.setAttribute("aria-label", [longDate(date), muscles && "worked out", ate.has(date) && "food logged", ...goals.map((g) => `${g.label} ${g.hit ? "on target" : "not on target"}`)].filter(Boolean).join(", "));
    if (goals.length) b.append(el("span", { className: "dots" }, ...goals.map(goalDot)));
    b.setAttribute("aria-pressed", date === viewed());
    grid.append(b);
  }
  const short = (d) => d.toLocaleDateString("en", { day: "numeric", month: "short" });
  const step = (text, label, by, disabled) => {
    const b = el("button", { type: "button", textContent: text, disabled, onclick: () => { back += by; render(); } });
    b.setAttribute("aria-label", label);
    return b;
  };
  return el("div", {}, el("div", { className: "calnav" }, step("\u2039", "Earlier", 1, false),
    el("span", { textContent: `${short(start)} \u2013 ${short(end)}` }), step("\u203a", "Later", -1, back === 0)), grid,
    el("p", { className: "meta calkey" }, "Bold and coloured: worked out. Dots: calories on the left, protein on the right. ", goalDot({ hit: true }), " on target ", goalDot({ hit: false }), " not on target"));
}
const goalDot = (g) => el("i", { className: g.hit ? "dot hit" : "dot" });
const goalRows = (goals, isToday) => goals.length ? [el("div", { className: "goals" }, ...goals.map((g) => el("div", {}, goalDot(g),
  el("span", { textContent: `${g.label}: ${describe(g, isToday)}` }),
  el("span", { className: "meta", textContent: g.range }))))] : [];
/* Progress per exercise: one line over time, with every session's sets listed below it. */
const chosen = {}; // the exercise being viewed, per person
const shortDate = (d) => new Date(d + "T12:00").toLocaleDateString("en", { day: "numeric", month: "short" });
function chart(x) {
  const pts = x.points, W = 340, H = 160, L = 34, R = 14, T = 14, B = 24;
  const values = pts.map((p) => p.value), lo = Math.min(...values), hi = Math.max(...values);
  const raw = Math.max(hi - lo, hi * 0.1, 1) / 2, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * mag).find((n) => n >= raw);
  const y0 = Math.max(0, Math.floor(lo / step) * step), y1 = Math.max(Math.ceil(hi / step) * step, y0 + step);
  const span = daysBetween(pts[0].date, pts.at(-1).date);
  const px = (p) => L + 6 + (daysBetween(pts[0].date, p.date) / span) * (W - L - R - 6), py = (v) => T + ((y1 - v) / (y1 - y0)) * (H - T - B);
  const ticks = []; for (let v = y0; v <= y1 + step / 1e6; v += step) ticks.push(Math.round(v * 100) / 100);
  const box = el("div", { className: "chart" }), read = el("p", { className: "meta readout" });
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${x.label} over time. Every value is in the list below.">
    ${ticks.map((v) => `<line class="gridline" x1="${L}" x2="${W - R}" y1="${py(v)}" y2="${py(v)}"/><text x="${L - 6}" y="${py(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    <text x="${L + 6}" y="${H - 6}">${shortDate(pts[0].date)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${shortDate(pts.at(-1).date)}</text>
    <line class="cross" y1="${T}" y2="${H - B}"/><polyline points="${pts.map((p) => `${px(p)},${py(p.value)}`).join(" ")}"/>
    ${pts.map((p) => `<circle cx="${px(p)}" cy="${py(p.value)}" r="4.5"/>`).join("")}</svg>`;
  const show = (i) => {
    const p = pts[i], cross = box.querySelector(".cross");
    cross.setAttribute("x1", px(p)); cross.setAttribute("x2", px(p));
    box.querySelectorAll("circle").forEach((c, n) => c.setAttribute("r", n === i ? 6 : 4.5));
    read.textContent = `${shortDate(p.date)}: ${p.value} ${x.unit}`;
  };
  const svg = box.firstElementChild;
  svg.onpointermove = svg.onpointerdown = (e) => {
    const r = svg.getBoundingClientRect(), at = ((e.clientX - r.left) / r.width) * W;
    show(pts.reduce((best, p, i) => Math.abs(px(p) - at) < Math.abs(px(pts[best]) - at) ? i : best, 0));
  };
  show(pts.length - 1);
  return el("div", {}, read, box);
}
function exerciseView(p) {
  const all = exerciseHistory(p.workouts);
  if (!all.length) return el("p", { className: "meta", textContent: "No exercises logged yet. Tell Claude what you did, such as \u201cbicep curls: 12 kg \u00d7 10, 14 kg \u00d7 8\u201d." });
  const x = all.find((e) => e.key === chosen[p.id]) ?? all[0];
  const select = el("select", { onchange: () => { chosen[p.id] = select.value; render(); } }, ...all.map((e) => el("option", { value: e.key, textContent: e.name, selected: e === x })));
  select.setAttribute("aria-label", "Exercise");
  return el("div", { className: "exercise" }, select, el("p", { className: "change", textContent: changeText(x) }),
    x.points.length > 1 ? chart(x) : el("p", { className: "meta", textContent: x.points.length ? "The chart appears after you log this on a second day." : "" }),
    x.unit === "kg" && x.label === "Estimated max" ? el("p", { className: "meta", textContent: "The most you could probably lift once, worked out from your weight and reps." }) : "",
    el("ul", { className: "recent" }, ...x.sessions.slice(-8).reverse().map((s) => el("li", {},
      el("div", {}, el("div", { textContent: setsText(s.sets) }), el("div", { className: "meta", textContent: niceDate(s.date, day) })),
      el("span", { className: "kcal", textContent: s.value === null ? "" : `${s.value} ${x.unit}` })))));
}
function dayView(p) {
  const date = viewed(), byAdded = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
  const meals = (p.meals ?? []).filter((m) => m.date === date).sort(byAdded);
  const workouts = p.workouts.filter((w) => w.date === date).sort(byAdded);
  const none = (textContent) => el("p", { className: "meta", textContent });
  const title = el("div", { className: "daytitle" }, el("h3", { textContent: date === day ? "Today" : longDate(date) }));
  if (date !== day) title.append(el("button", { type: "button", textContent: "Back to today", onclick: () => { selected = null; back = 0; render(); } }));
  const block = (name, value, content) => [el("div", { className: "total" }, el("span", { textContent: name }), el("b", { textContent: value })), content];
  return el("div", { className: "day" }, title,
    ...block("Workout", "", workouts.length ? el("ul", { className: "recent" }, ...workouts.map((w) => {
      const li = el("li", {}, el("div", {}, el("div", { textContent: w.muscles.map((m) => LABELS[m] ?? m).join(", ") }),
        el("div", { className: "meta", textContent: [w.minutes && `${w.minutes} min`, w.note].filter(Boolean).join(" \u00b7 ") }),
        ...(w.exercises ?? []).map((e) => el("div", { className: "sets" }, el("b", { textContent: e.name }), ` ${setsText(e.sets)}`))));
      return li;
    })) : none("No workout logged.")),
    ...block("Food, estimated", meals.length ? kcal(meals.reduce((n, m) => n + m.calories, 0)) : "", meals.length ? el("div", {}, ...goalRows(progress(goalFor(p.goals, date), meals), date === day), ...macroTotals(meals), el("ul", { className: "recent" }, ...meals.map((m) => {
      const li = el("li", {}, el("div", {}, el("div", { textContent: m.food }), hasMacros(m) ? el("div", { className: "meta", textContent: MACROS.map(([k, label]) => `${label} ${Math.round(m[k])}\u00a0g`).join(" \u00b7 ") }) : ""), el("span", { className: "kcal", textContent: kcal(m.calories) }));
      return li;
    }))) : none("No food logged.")));
}
const byTime = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
const row = (title, meta) => el("li", {}, el("div", { textContent: title }), el("div", { className: "meta", textContent: meta }));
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
    calendar(p), dayView(p),
    el("h3", { textContent: "Exercise progress" }), exerciseView(p),
    el("h3", { textContent: "Days since each muscle was trained" }), map, legend,
    el("h3", { textContent: "Recent workouts" }),
    recent.length ? el("ul", { className: "recent" }, ...recent.map((w) => row(w.muscles.map((m) => LABELS[m] ?? m).join(", "), [niceDate(w.date, day), w.minutes && `${w.minutes} min`, w.note].filter(Boolean).join(" · "))))
      : el("p", { className: "meta", textContent: "Nothing logged yet." })];
}
function render() {
  $("#unlock").hidden = !!key; $("#main").hidden = !key || !log; $("#refresh").hidden = !key;
  if (!key || !log) return;
  $("#updated").textContent = "Updated " + new Date(log.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const now = JSON.stringify([log.files, who, day, selected, back, chosen]);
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
