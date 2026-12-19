// Shared rules, used by the page and the tests.
// A streak survives while workout days are at most MAX_GAP days apart.
export const MAX_GAP = 2;

const dayNumber = (d) => Math.round(Date.parse(d + "T00:00:00Z") / 86400000);
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Counts distinct workout days, so two sessions in one day count once.
export function streakInfo(workouts, today) {
  const days = [...new Set(workouts.map((w) => w.date))].filter((d) => d <= today).sort();
  if (!days.length) return { current: 0, best: 0, last: null, trainedToday: false, daysLeft: 0 };
  let run = 1, best = 1;
  for (let i = 1; i < days.length; i++) {
    run = daysBetween(days[i - 1], days[i]) <= MAX_GAP ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const last = days.at(-1);
  const since = daysBetween(last, today);
  const alive = since <= MAX_GAP;
  return {
    current: alive ? run : 0, best, last,
    trainedToday: since === 0,
    daysLeft: alive ? MAX_GAP - since : 0, // 0 while alive means today is the last day
  };
}
