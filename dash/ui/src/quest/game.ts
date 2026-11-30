/**
 * The game layer: nothing new is stored. Quests, XP, levels, streaks and badges are worked out from the
 * rows you already log (the same /api/data the classic look reads), so both looks always agree.
 */
import { Data, allEvents, byDay, dayKey, hourIST, lastDays, todayKey } from "../data";

export type QuestKey = "log" | "train" | "protein" | "water" | "deep" | "read" | "sleep" | "steps";
export type Quest = { key: QuestKey; label: string; now: number; goal: number; unit: string; xp: number; done: boolean; pct: number; show: string };

const prevDay = (k: string) => new Date(Date.parse(k + "T12:00:00Z") - 86400e3).toISOString().slice(0, 10);
const L = (ml: number) => `${(ml / 1000).toFixed(ml % 1000 ? 1 : 0)} L`;
const H = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${Math.round(min % 60)}m` : ""}` : `${Math.round(min)}m`);

export function questBook(d: Data) {
  const entries = new Map(d.daily_counts.map((x) => [x.d, x.n]));
  const sets = byDay(d.strength, (r) => r.sets ?? 1);
  const cardio = byDay(d.cardio, (r) => r.duration_min);
  const protein = byDay(d.meals, (r) => r.protein_g_est);
  const water = byDay(d.water, (r) => r.ml);
  const deep = byDay(d.time_log.filter((r) => r.kind === "deep_work"), (r) => r.duration_min);
  const read = byDay(d.time_log.filter((r) => r.kind === "read"), (r) => r.duration_min ?? 15);   // a pages-only entry counts as 15 min
  const sleep = byDay(d.sleep.filter((r) => !r.is_nap), (r) => r.duration_min);
  const steps = new Map((d.health_log ?? []).filter((h) => h.steps != null).map((h) => [h.date, Number(h.steps)]));

  type Def = [QuestKey, string, number, string, number, (k: string) => number, (n: number) => string];
  const defs: Def[] = [
    ["log", "Write 5 things down", 5, "", 20, (k) => entries.get(k) ?? 0, (n) => `${n} of 5`],
    ["train", "Work out", 12, "sets", 40, (k) => (sets.get(k) ?? 0) + Math.floor((cardio.get(k) ?? 0) / 3), (n) => `${n} of 12 sets`],
    ["protein", "Protein 80 g", 80, "g", 20, (k) => protein.get(k) ?? 0, (n) => `${Math.round(n)} of 80 g`],
    ["water", "Water 2.5 L", 2500, "ml", 15, (k) => water.get(k) ?? 0, (n) => `${L(n)} of 2.5 L`],
    ["deep", "Deep work 2 h", 120, "min", 30, (k) => deep.get(k) ?? 0, (n) => `${H(n)} of 2h`],
    ["read", "Read 20 min", 20, "min", 15, (k) => read.get(k) ?? 0, (n) => `${H(n)} of 20m`],
    ["sleep", "Sleep 7 h", 420, "min", 20, (k) => sleep.get(prevDay(k)) ?? sleep.get(k) ?? 0, (n) => (n ? `${H(n)} last night` : "not logged")],
  ];
  if (steps.size) defs.push(["steps", "8,000 steps", 8000, "steps", 15, (k) => steps.get(k) ?? 0, (n) => `${Math.round(n).toLocaleString("en-IN")} of 8,000`]);

  const on = (k: string): Quest[] => defs.map(([key, label, goal, unit, xp, get, show]) => {
    const now = get(k);
    return { key, label, goal, unit, xp, now, done: now >= goal, pct: Math.min(1, now / goal), show: show(now) };
  });
  /** a day's XP: 2 per entry (up to 20 entries), each quest's reward, +50 when every quest is done */
  const xpOn = (k: string) => {
    const qs = on(k);
    const done = qs.filter((q) => q.done);
    return Math.min(entries.get(k) ?? 0, 20) * 2 + done.reduce((s, q) => s + q.xp, 0) + (done.length === qs.length ? 50 : 0);
  };
  return { on, xpOn };
}

// ---------- levels ----------
const need = (lv: number) => 75 * (lv - 1) * lv;      // L2 150, L3 450, L4 900, L5 1500 … L10 6750
const TITLES = ["Rookie", "Starter", "Regular", "Committed", "Focused", "Disciplined", "Relentless", "Elite", "Master", "Legend"];
export function levelOf(xp: number) {
  let lv = 1;
  while (xp >= need(lv + 1)) lv++;
  const from = need(lv), to = need(lv + 1);
  return { level: lv, from, to, into: xp - from, span: to - from, pct: (xp - from) / (to - from), title: TITLES[Math.min(TITLES.length - 1, Math.floor((lv - 1) / 2))] };
}

// ---------- streaks ----------
export function streaks(d: Data) {
  const written = new Set(d.daily_counts.filter((x) => x.n > 0).map((x) => x.d));
  const today = todayKey();
  let current = 0;
  for (let i = 0; i < 400; i++) {
    const k = new Date(Date.parse(today + "T12:00:00Z") - i * 86400e3).toISOString().slice(0, 10);
    if (written.has(k)) current++;
    else if (i > 0) break;            // today not written yet doesn't break it
  }
  let best = 0, run = 0, last = "";
  for (const k of [...written].sort()) {
    run = last && Date.parse(k + "T12:00:00Z") - Date.parse(last + "T12:00:00Z") === 86400e3 ? run + 1 : 1;
    best = Math.max(best, run); last = k;
  }
  return { current, best: Math.max(best, current), today: written.has(today) };
}

// ---------- the whole picture ----------
export type Badge = { key: string; label: string; hint: string; now: number; goal: number; got: boolean; tone: string };
export function gameOf(d: Data, windowDays = 90) {
  const book = questBook(d);
  const days = lastDays(windowDays);
  const xpByDay = days.map((k) => ({ d: k, xp: book.xpOn(k) }));
  const total = xpByDay.reduce((s, x) => s + x.xp, 0);
  const lvl = levelOf(total);
  const today = todayKey();
  const quests = book.on(today);
  const st = streaks(d);
  const week = xpByDay.slice(-7), lastWeek = xpByDay.slice(-14, -7);

  // badges: progress you can see, earned from the rows in this window
  const sets = d.strength.reduce((s, r) => s + (r.sets ?? 1), 0);
  const reads = d.time_log.filter((r) => r.kind === "read").length;
  const deepH = d.time_log.filter((r) => r.kind === "deep_work").reduce((s, r) => s + (r.duration_min ?? 0), 0) / 60;
  const wet = [...byDay(d.water, (r) => r.ml)].filter(([, v]) => v >= 2500).length;
  const early = new Set(allEvents(d).filter((e) => hourIST(e.at) < 7 && hourIST(e.at) >= 4).map((e) => dayKey(e.at))).size;
  const perfect = days.filter((k) => { const q = book.on(k); return q.every((x) => x.done); }).length;
  const b = (key: string, label: string, hint: string, now: number, goal: number, tone: string): Badge => ({ key, label, hint, now: Math.min(now, goal), goal, got: now >= goal, tone });
  const badges: Badge[] = [
    b("week", "7-day streak", "write something 7 days in a row", st.best, 7, "#FF6B2C"),
    b("month", "30-day streak", "30 days in a row", st.best, 30, "#F5A524"),
    b("iron", "Iron 100", "100 sets logged", sets, 100, "#6C5CF6"),
    b("deep", "Deep diver", "20 hours of deep work", Math.floor(deepH), 20, "#4F46E5"),
    b("book", "Bookworm", "10 reading sessions", reads, 10, "#14B8A6"),
    b("water", "Hydrated", "2.5 L on 5 days", wet, 5, "#0EA5E9"),
    b("early", "Early bird", "log before 7 am on 5 days", early, 5, "#EC4899"),
    b("perfect", "Perfect day", "every quest done in one day", perfect, 1, "#1FB866"),
    b("pins", "Collector", "10 pins on your board", d.pins.length, 10, "#8B5CF6"),
  ];
  return {
    xp: total, level: lvl, quests, todayXp: book.xpOn(today), streak: st,
    week, weekXp: week.reduce((s, x) => s + x.xp, 0), lastWeekXp: lastWeek.reduce((s, x) => s + x.xp, 0),
    badges, windowDays,
  };
}
export type Game = ReturnType<typeof gameOf>;
