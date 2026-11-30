import { useEffect, useMemo, useState } from "react";
import { Award, BookOpen, Brain, Check, ChevronRight, Droplets, Dumbbell, Flame, Footprints, Lock, Moon, PenLine, Plus, Sparkles, StickyNote, Trophy, Utensils, type LucideIcon } from "lucide-react";
import { Data, allEvents, dayCounter, dayKey, hhmm, todayKey } from "../data";
import type { Goal, Store, Task } from "../store";
import { OWNER } from "../config";
import type { Game, QuestKey } from "./game";
import { Bar, KindDot, Ring, Section, celebrate, greeting } from "./parts";

const QICON: Record<QuestKey, [LucideIcon, string]> = {
  log: [PenLine, "#6C5CF6"], train: [Dumbbell, "#FF6B2C"], protein: [Utensils, "#1FB866"], water: [Droplets, "#0EA5E9"],
  deep: [Brain, "#4F46E5"], read: [BookOpen, "#14B8A6"], sleep: [Moon, "#8B5CF6"], steps: [Footprints, "#EC4899"],
};

export function Home({ data, game, store, go, add, quickLog, notes }: {
  data: Data; game: Game; store: Store; go: (tab: string) => void; add: (prefill?: string) => void; quickLog: (text: string) => Promise<void>; notes: Goal[] | null;
}) {
  const g = game;
  const today = todayKey();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [newTask, setNewTask] = useState("");
  useEffect(() => { store.page(today).then((p) => setTasks(p.tasks)).catch(() => setTasks([])); }, [store, today, data]);
  const keptHere = (t: Task) => !!t.done_at && dayKey(t.done_at) === today;
  const open = (tasks ?? []).filter((t) => !t.done_at);
  const kept = (tasks ?? []).filter(keptHere);

  const toggle = async (t: Task) => {
    const done = !t.done_at;
    setTasks((ts) => ts && ts.map((x) => (x.id === t.id ? { ...x, done_at: done ? new Date().toISOString() : null } : x)));
    try { const r = await store.editTask(t.id, { done }); setTasks((ts) => ts && ts.map((x) => (x.id === t.id ? r.task : x))); if (done) celebrate("Intention kept · +2 XP"); }
    catch { setTasks((ts) => ts && ts.map((x) => (x.id === t.id ? t : x))); }
  };
  const addTask = async () => {
    const text = newTask.trim(); if (!text) return;
    setNewTask("");
    const t = await store.addTask(today, text);
    setTasks((ts) => [...(ts ?? []), t]);
  };

  const questTap = (k: QuestKey) => {
    if (k === "water") return quickLog("drank 500 ml water");
    if (k === "train") return go("gym");
    if (k === "log") return add();
    if (k === "read") return add("read 20 min of ");
    if (k === "deep") return add("deep work 1h on ");
    if (k === "protein") return add("ate ");
    if (k === "sleep") return add("slept 7h, bed at 23:30");
    return undefined;
  };

  const tallies = useMemo(() => dayCounter(data).tallies.filter((t) => ["sets", "protein", "water", "deep", "sleep", "spend"].includes(t.key)), [data]);
  const todayEvents = useMemo(() => allEvents(data).filter((e) => dayKey(e.at) === today), [data, today]);
  const doneQ = g.quests.filter((q) => q.done).length;
  const weekMax = Math.max(60, ...g.week.map((w) => w.xp));
  const weekDelta = g.weekXp - g.lastWeekXp;

  return (
    <div className="space-y-7">
      {/* hero: level, XP, streak */}
      <section className="q-hero q-rise relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_20px_40px_-20px_rgba(108,92,246,.8)] md:p-6">
        <div className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-16 right-16 h-40 w-40 rounded-full bg-white/10" />
        <p className="text-[14px] font-medium text-white/80">{greeting()}, {OWNER.name}</p>
        <div className="mt-3 flex items-center gap-4">
          <Ring pct={g.level.pct} size={84} stroke={8} color="#FFD166" track="rgba(255,255,255,.22)">
            <span className="text-center leading-none"><span className="block text-[10px] font-semibold uppercase tracking-wider text-white/75">Level</span><span className="text-[28px] font-extrabold">{g.level.level}</span></span>
          </Ring>
          <div className="min-w-0 flex-1">
            <div className="text-[22px] font-extrabold leading-tight">{g.level.title}</div>
            <div className="mt-1 text-[13px] text-white/80">{g.level.into.toLocaleString("en-IN")} / {g.level.span.toLocaleString("en-IN")} XP to level {g.level.level + 1}</div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/20"><div className="q-shine h-full rounded-full bg-[#FFD166]" style={{ width: `${g.level.pct * 100}%` }} /></div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <HeroStat icon={<Flame size={16} className="text-[#FFB27A]" />} big={`${g.streak.current}`} small={g.streak.current === 1 ? "day streak" : "day streak"} />
          <HeroStat icon={<Sparkles size={16} className="text-[#FFD166]" />} big={`+${g.todayXp}`} small="XP today" />
          <HeroStat icon={<Trophy size={16} className="text-[#A7F3D0]" />} big={`${doneQ}/${g.quests.length}`} small="quests done" />
        </div>
        {!g.streak.today && g.streak.current > 0 && <p className="mt-3 rounded-xl bg-white/15 px-3 py-2 text-[13px]">Write one thing today to keep your {g.streak.current}-day streak alive.</p>}
      </section>

      {/* daily quests */}
      <Section title="Today's quests" right={<span className="text-[13px] font-medium text-slate">{doneQ === g.quests.length ? "All done. Perfect day! +50" : `+${g.quests.filter((q) => !q.done).reduce((s, q) => s + q.xp, 0)} XP left`}</span>}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {g.quests.map((q) => {
            const [I, c] = QICON[q.key];
            const act = q.key !== "steps";
            return (
              <button key={q.key} onClick={() => questTap(q.key)} disabled={!act}
                className={`card relative flex flex-col items-start gap-2 p-4 text-left transition active:scale-[.98] ${q.done ? "!border-[#1FB866]/40" : ""}`}>
                <div className="flex w-full items-start justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl" style={{ background: c + "1A", color: c }}><I size={20} strokeWidth={2.2} /></span>
                  {q.done
                    ? <span className="q-pop flex h-7 w-7 items-center justify-center rounded-full bg-[#1FB866] text-white"><Check size={16} strokeWidth={3} /></span>
                    : <span className="rounded-full bg-[#F5A524]/15 px-2 py-0.5 text-[12px] font-bold text-[#B7791F]">+{q.xp}</span>}
                </div>
                <div className="text-[15px] font-bold leading-tight text-ink">{q.label}</div>
                <div className="text-[12.5px] text-slate">{q.show}</div>
                <Bar pct={q.pct} color={q.done ? "#1FB866" : c} className="mt-auto h-2 w-full" />
                {act && !q.done && <span className="text-[12px] font-semibold" style={{ color: c }}>{q.key === "water" ? "Tap: +500 ml" : q.key === "train" ? "Open workout" : "Tap to log"}</span>}
              </button>
            );
          })}
        </div>
      </Section>

      <div className="grid gap-7 lg:grid-cols-2">
        {/* intentions */}
        <Section title="To-dos for today" right={<span className="text-[13px] text-slate">{kept.length} of {open.length + kept.length} done</span>}>
          <div className="card divide-y divide-hairline overflow-hidden">
            {tasks == null && <div className="p-4 text-[14px] text-slate">Loading…</div>}
            {[...open, ...kept].map((t) => (
              <button key={t.id} onClick={() => toggle(t)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-raised">
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition ${t.done_at ? "border-[#1FB866] bg-[#1FB866] text-white" : "border-hover"}`}>{t.done_at && <Check size={14} strokeWidth={3} />}</span>
                <span className={`min-w-0 flex-1 text-[15px] ${t.done_at ? "text-slate line-through" : "text-ink"}`}>{t.text}</span>
                {t.day < today && !t.done_at && <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-[11px] text-slate">carried</span>}
              </button>
            ))}
            <form onSubmit={(e) => { e.preventDefault(); addTask(); }} className="flex items-center gap-2 px-3 py-2.5">
              <Plus size={18} className="ml-1 shrink-0 text-apple" />
              <input value={newTask} onChange={(e) => setNewTask(e.target.value)} placeholder="Add a to-do…" className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] text-ink outline-none placeholder:text-slate-dim" />
              {newTask.trim() && <button className="rounded-xl bg-apple px-3 py-1.5 text-[13px] font-semibold text-white">Add</button>}
            </form>
          </div>
        </Section>

        {/* numbers */}
        <Section title="Today in numbers">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {tallies.map((t) => {
              const up = t.now >= t.avg7;
              const val = t.fmt ? t.fmt(t.now) : t.unit === "ml" ? `${(t.now / 1000).toFixed(1)} L` : t.unit === "min" ? `${Math.floor(t.now / 60)}h ${Math.round(t.now % 60)}m` : `${Math.round(t.now)}${t.unit ? " " + t.unit : ""}`;
              return (
                <div key={t.key} className="card p-4">
                  <div className="text-[12.5px] font-semibold text-slate">{t.label}</div>
                  <div className="mt-1 text-[22px] font-extrabold tabular-nums text-ink">{val}</div>
                  {t.avg7 > 0 && <div className={`mt-0.5 text-[12px] font-medium ${t.key === "spend" ? (up ? "text-[#E5484D]" : "text-[#13A35A]") : up ? "text-[#13A35A]" : "text-slate"}`}>{up ? "▲" : "▼"} vs 7-day avg</div>}
                </div>
              );
            })}
          </div>
        </Section>
      </div>

      {/* week XP */}
      <Section title="Your week" right={<span className={`text-[13px] font-semibold ${weekDelta >= 0 ? "text-[#13A35A]" : "text-slate"}`}>{g.weekXp.toLocaleString("en-IN")} XP · {weekDelta >= 0 ? "+" : ""}{weekDelta.toLocaleString("en-IN")} vs last week</span>}>
        <div className="card flex h-[150px] items-end gap-2 p-4">
          {g.week.map((w) => {
            const isToday = w.d === today;
            return (
              <div key={w.d} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className="text-[11px] font-semibold tabular-nums text-slate">{w.xp || ""}</span>
                <div className="w-full max-w-[42px] rounded-xl transition-[height] duration-700" style={{ height: `${Math.max(4, (w.xp / weekMax) * 90)}px`, background: isToday ? "linear-gradient(180deg,#8B5CF6,#6C5CF6)" : "rgb(var(--c-raised))" }} />
                <span className={`text-[12px] ${isToday ? "font-bold text-apple" : "text-slate"}`}>{new Date(w.d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}</span>
              </div>
            );
          })}
        </div>
      </Section>

      <div className="grid gap-7 lg:grid-cols-2">
        {/* timeline */}
        <Section title="Today so far" right={<button onClick={() => go("log")} className="flex items-center gap-0.5 text-[13px] font-semibold text-apple">Open log <ChevronRight size={15} /></button>}>
          <div className="card overflow-hidden">
            {todayEvents.slice(0, 8).map((e) => (
              <div key={e.table + e.id} className="flex items-center gap-3 border-b border-hairline px-4 py-3 last:border-0">
                <KindDot table={e.table === "time_log" && e.tag === "read" ? "read" : e.table} />
                <span className="min-w-0 flex-1 truncate text-[14.5px] text-ink">{e.title}</span>
                <span className="shrink-0 text-[12.5px] tabular-nums text-slate">{hhmm(e.at)}</span>
              </div>
            ))}
            {!todayEvents.length && (
              <button onClick={() => add()} className="flex w-full items-center gap-3 p-4 text-left">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-apple/10 text-apple"><Plus size={20} /></span>
                <span><span className="block text-[15px] font-semibold text-ink">Nothing logged yet today</span><span className="text-[13px] text-slate">Tap to write the first thing</span></span>
              </button>
            )}
          </div>
        </Section>

        {/* badges */}
        <Section title="Badges" right={<span className="text-[13px] text-slate">{g.badges.filter((b) => b.got).length} of {g.badges.length}</span>}>
          <div className="grid grid-cols-3 gap-3">
            {g.badges.map((b) => (
              <div key={b.key} title={b.hint} className={`card flex flex-col items-center gap-1.5 p-3 text-center ${b.got ? "" : "opacity-80"}`}>
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full" style={{ background: b.got ? b.tone : "rgb(var(--c-raised))", color: b.got ? "#fff" : "rgb(var(--c-slate-dim))" }}>
                  {b.got ? <Award size={24} /> : <Lock size={18} />}
                </span>
                <span className="text-[12.5px] font-bold leading-tight text-ink">{b.label}</span>
                {b.got ? <span className="text-[11px] font-semibold" style={{ color: b.tone }}>Earned</span> : <Bar pct={b.now / b.goal} color={b.tone} className="h-1.5 w-full" />}
                {!b.got && <span className="text-[10.5px] tabular-nums text-slate">{b.now}/{b.goal}</span>}
              </div>
            ))}
          </div>
        </Section>
      </div>

      {/* the board, at a glance */}
      <button onClick={() => go("board")} className="card flex w-full items-center gap-3 p-4 text-left">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F5A524]/15 text-[#B7791F]"><StickyNote size={20} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold text-ink">Your board</span>
          <span className="block truncate text-[13px] text-slate">{notes == null ? "…" : `${notes.filter((n) => !n.done).length} notes open · ${data.pins.length} pins`}{notes?.[0] ? ` · “${notes.find((n) => !n.done)?.text ?? notes[0].text}”` : ""}</span>
        </span>
        <ChevronRight size={18} className="text-slate" />
      </button>
    </div>
  );
}

function HeroStat({ icon, big, small }: { icon: React.ReactNode; big: string; small: string }) {
  return (
    <div className="rounded-2xl bg-white/15 px-3 py-2.5 backdrop-blur-sm">
      <div className="flex items-center gap-1.5">{icon}<span className="text-[20px] font-extrabold tabular-nums">{big}</span></div>
      <div className="text-[11.5px] font-medium text-white/80">{small}</div>
    </div>
  );
}
