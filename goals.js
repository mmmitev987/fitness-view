// Daily goals, shared by the apps and the commands. Each goal applies from its
// `from` date until the next one, so changing a goal doesn't rewrite past days.
export function goalFor(list, date) {
  if (!list?.length) return null;
  const sorted = [...list].sort((a, b) => a.from.localeCompare(b.from));
  return sorted.filter((g) => g.from <= date).at(-1) ?? sorted[0];
}
// Calories only have an upper limit: anything up to goal + range is fine.
// Protein only has a lower limit: anything from goal - range up is fine.
// Returns calories then protein, or nothing when there is no goal or no food that day.
export function progress(goal, meals) {
  if (!goal || !meals.length) return [];
  return [["calories", "Calories", "kcal"], ["protein", "Protein", "g"]].map(([key, label, unit]) => {
    const total = Math.round(meals.reduce((n, m) => n + (m[key] ?? 0), 0));
    const target = goal[key], within = goal[key + "Within"], diff = total - target;
    const isMin = key === "protein", edge = isMin ? target - within : target + within;
    const range = `Goal ${target.toLocaleString("en")} ${unit}, ${isMin ? "min" : "max"} ${edge.toLocaleString("en")}`;
    return { key, label, unit, total, target, within, diff, range, hit: isMin ? diff >= -within : diff <= within };
  });
}
export function describe(p, isToday) {
  const n = `${Math.abs(p.diff).toLocaleString("en")} ${p.unit}`;
  if (Math.abs(p.diff) <= p.within) return "On target";
  if (p.diff > 0) return `${n} over`;
  return isToday ? `${n} to go` : `${n} under`;
}
