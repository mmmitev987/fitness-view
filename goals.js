// Daily goals, shared by the apps and the commands. Each goal applies from its
// `from` date until the next one, so changing a goal doesn't rewrite past days.
export function goalFor(list, date) {
  if (!list?.length) return null;
  const sorted = [...list].sort((a, b) => a.from.localeCompare(b.from));
  return sorted.filter((g) => g.from <= date).at(-1) ?? sorted[0];
}
// Returns calories then protein, or nothing when there is no goal or no food that day.
export function progress(goal, meals) {
  if (!goal || !meals.length) return [];
  return [["calories", "Calories", "kcal"], ["protein", "Protein", "g"]].map(([key, label, unit]) => {
    const total = Math.round(meals.reduce((n, m) => n + (m[key] ?? 0), 0));
    const target = goal[key], within = goal[key + "Within"], diff = total - target;
    return { key, label, unit, total, target, within, diff, hit: Math.abs(diff) <= within };
  });
}
export function describe(p, isToday) {
  const n = `${Math.abs(p.diff).toLocaleString("en")} ${p.unit}`;
  return p.hit ? "On target" : p.diff > 0 ? `${n} over` : isToday ? `${n} to go` : `${n} under`;
}
