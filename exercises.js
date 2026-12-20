// Exercises and sets, shared by the apps and the commands.
const SET = [
  [/^(\d+(?:\.\d+)?)\s*(?:kg)?\s*[x×*]\s*(\d+)$/i, (m) => ({ kg: Number(m[1]), reps: Number(m[2]) })],
  [/^bw\s*[x×*]\s*(\d+)$/i, (m) => ({ kg: 0, reps: Number(m[1]) })],
  [/^(\d+)\s*s$/i, (m) => ({ seconds: Number(m[1]) })],
  [/^(\d+(?:\.\d+)?)\s*(?:kg)?$/i, (m) => ({ kg: Number(m[1]), reps: null })],
];
// "12x10, 14x8" = 12 kg for 10 reps, then 14 kg for 8. "bwx12" = bodyweight, "60s" = a timed hold.
export function parseExercise(name, text, needReps = false) {
  const clean = String(name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!exerciseKey(clean)) throw new Error("Each exercise needs a name.");
  const help = `Write the sets for ${clean} like 12x10, 14x8 (kilos x reps). Use a dot for half kilos, such as 12.5x10.`;
  const parts = String(text ?? "").split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > 30) throw new Error(help);
  const sets = parts.map((part) => {
    for (const [pattern, read] of SET) { const m = part.match(pattern); if (m) return read(m); }
    throw new Error(help);
  });
  const noReps = sets.filter((s) => s.reps === null).length;
  // Mixing both is usually a decimal comma ("12,5x10"), which would be saved wrongly.
  if (noReps && (needReps || noReps < sets.length)) throw new Error(help);
  if (sets.some((s) => s.kg > 1000 || s.reps === 0 || s.reps > 1000 || s.seconds === 0 || s.seconds > 36000)) throw new Error(help);
  return { name: clean[0].toUpperCase() + clean.slice(1), sets };
}
// "Biceps curls" and "bicep curl" are the same exercise.
export const exerciseKey = (name) => name.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map((w) => w.replace(/s$/, "")).join(" ");
const setText = (s) => s.seconds ? `${s.seconds} s` : s.reps === null ? `${s.kg} kg` : s.kg ? `${s.kg} kg \u00d7 ${s.reps}` : `${s.reps} reps`;
export const setsText = (sets) => sets.map(setText).join(", ");

// Weight and reps combined into one number (Epley formula), so more reps also count as progress.
const estimatedMax = (s) => s.kg && s.reps ? (s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30)) : null;
const MEASURES = [
  { label: "Estimated max", unit: "kg", of: estimatedMax },
  { label: "Most reps", unit: "reps", of: (s) => s.reps || null },
  { label: "Longest hold", unit: "s", of: (s) => s.seconds || null },
  { label: "Heaviest set", unit: "kg", of: (s) => s.kg || null },
];
// One entry per exercise, most recently trained first, with a value per day where it can be worked out.
export function exerciseHistory(workouts) {
  const all = new Map();
  for (const w of [...workouts].sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt)))
    for (const e of w.exercises ?? []) {
      const key = exerciseKey(e.name), x = all.get(key) ?? { key, sessions: [] };
      x.name ??= e.name;
      const day = x.sessions.find((s) => s.date === w.date);
      day ? day.sets.push(...e.sets) : x.sessions.push({ date: w.date, sets: [...e.sets] });
      all.set(key, x);
    }
  for (const x of all.values()) {
    const sets = x.sessions.flatMap((s) => s.sets);
    const measure = MEASURES.find((m) => sets.some((s) => m.of(s) !== null && (m.unit !== "reps" || !s.kg))) ?? MEASURES[3];
    Object.assign(x, { label: measure.label, unit: measure.unit });
    for (const s of x.sessions) {
      const values = s.sets.map(measure.of).filter((v) => v !== null && v !== undefined);
      s.value = values.length ? Math.round(Math.max(...values) * 10) / 10 : null;
    }
    x.points = x.sessions.filter((s) => s.value !== null);
  }
  return [...all.values()].sort((a, b) => b.sessions.at(-1).date.localeCompare(a.sessions.at(-1).date) || a.name.localeCompare(b.name));
}
export function changeText(x) {
  if (!x.points.length) return "";
  const last = x.points.at(-1), previous = x.points.at(-2), now = `${x.label}: ${last.value} ${x.unit}`;
  if (!previous) return now;
  const diff = Math.round((last.value - previous.value) * 10) / 10;
  const record = last.value > Math.max(...x.points.slice(0, -1).map((p) => p.value));
  return `${now}, ${diff ? `${diff > 0 ? "up" : "down"} ${Math.abs(diff)} ${x.unit} from` : "same as"} last time${record ? ". New best!" : ""}`;
}
