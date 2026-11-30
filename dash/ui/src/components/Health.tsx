import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Dumbbell, Lock, Minus, Pencil, Plus, Search, Timer, Trash2, X } from "lucide-react";
import { Card } from "./ui";
import { SelectBar, SelectButton, Tick, confirmDialog, plural, useLongPress, useSelection } from "./select";
import { VaultUnlock } from "./VaultUI";
import { useVault } from "../vault";
import type { Data, HealthRow } from "../data";
import { EQUIPMENT, GROUPS, GROUP_LABEL, ROUTINES, ROUTINE_LABEL, type Exercise, type GymData, type GymSet, type GymStore, history } from "../gym";

const istDay = (ms = Date.now()) => new Date(ms + 19800e3).toISOString().slice(0, 10);
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const kg = (w: number | null | undefined) => (w == null ? "BW" : `${Number.isInteger(w) ? w : w.toFixed(1)}`);
const ago = (day?: string) => {
  if (!day) return "";
  const d = Math.round((Date.parse(istDay()) - Date.parse(day)) / 86400e3);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d}d ago`;
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/* ================= Health: Apple Health today + the gym ================= */
export function Health({ data, gym }: { data: Data | null; gym: GymStore }) {
  const [g, setG] = useState<GymData | null>(null);
  const [err, setErr] = useState("");
  const load = () => gym.load().then((d) => { setG(d); setErr(""); }).catch((e) => setErr((e as Error).message));
  useEffect(() => { load(); }, [gym]);

  return (
    <div className="space-y-6">
      <TodayVitals data={data} />
      {err && <Card className="p-6 text-[14px] text-apple">{err}</Card>}
      {!g && !err && <div className="card h-64 animate-pulse" />}
      {g && <Gym data={g} gym={gym} reload={load} />}
    </div>
  );
}

export function TodayVitals({ data }: { data: Data | null }) {
  const v = useVault();
  const [unlocking, setUnlocking] = useState(false);
  const rows = data?.health_log ?? [];
  const today = rows.find((r) => r.date === istDay()) ?? rows[0];
  const sealed = rows.some((r: any) => r.enc && (r.steps == null && r.sleep_minutes == null));
  const cells: [string, string, string][] = [
    ["Steps", today?.steps != null ? today.steps.toLocaleString("en-IN") : "—", ""],
    ["Exercise", today?.exercise_minutes != null ? String(today.exercise_minutes) : "—", "min"],
    ["Sleep", today?.sleep_minutes != null ? `${Math.floor(today.sleep_minutes / 60)}h ${today.sleep_minutes % 60}m` : "—", ""],
    ["Active", today?.active_cal != null ? Math.round(today.active_cal).toLocaleString("en-IN") : "—", "kcal"],
    ["Resting HR", today?.heart_rate_avg != null ? String(Math.round(today.heart_rate_avg)) : "—", "bpm"],
    ["Weight", today?.weight_kg != null ? String(today.weight_kg) : "—", "kg"],
  ];
  return (
    <section>
      <div className="mb-2 flex items-end justify-between">
        <div><div className="eyebrow">Apple Health</div><h2 className="mt-1 font-serif text-[24px] leading-none text-ink">{today ? (today.date === istDay() ? "Today" : `Last sync · ${today.date}`) : "No sync yet"}</h2></div>
        {sealed && v.status === "locked" && <button className="btn !py-1.5" onClick={() => setUnlocking(true)}><Lock size={13} />Unlock to see</button>}
      </div>
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-hairline sm:grid-cols-3 lg:grid-cols-6">
        {cells.map(([label, val, unit]) => (
          <div key={label} className="border-b border-r border-hairline p-4 last:border-r-0">
            <div className={`font-mono text-[22px] leading-none tabular-nums ${sealed && v.status === "locked" ? "text-slate-dim blur-[3px]" : "text-ink"}`}>{val}{val !== "—" && unit && <span className="ml-1 text-[11px] text-slate">{unit}</span>}</div>
            <div className="mt-1.5 text-[12px] text-slate">{label}</div>
          </div>
        ))}
      </div>
      {unlocking && (
        <div className="safe-pad fixed inset-0 z-[90] flex items-center justify-center bg-black/70 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && setUnlocking(false)}>
          <VaultUnlock what="Apple Health numbers" onOpen={() => setUnlocking(false)} />
        </div>
      )}
    </section>
  );
}

/* ---------- Cardio quick-log ---------- */
const CARDIO_ACTIVITIES = ["Run", "Walk", "Jump rope", "Cycle", "Swim", "HIIT", "Row", "Hike", "Sport", "Other"] as const;
type CardioActivity = typeof CARDIO_ACTIVITIES[number];

function CardioLog({ onLogged }: { onLogged: () => void }) {
  const [activity, setActivity] = useState<CardioActivity>("Run");
  const [duration, setDuration] = useState("");
  const [distance, setDistance] = useState("");
  const [rpe, setRpe] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const durationRef = useRef<HTMLInputElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dur = parseFloat(duration);
    if (!dur || dur < 1) return setErr("Duration required (minutes).");
    setBusy(true); setErr("");
    // Build a natural-language string Gemini can parse into the cardio table
    const dist = parseFloat(distance);
    const r = parseInt(rpe);
    const parts: string[] = [`${activity.toLowerCase()}`];
    if (dist > 0) parts.push(`${dist} km`);
    parts.push(`${dur} min`);
    if (r > 0 && r <= 10) parts.push(`rpe ${r}`);
    if (note.trim()) parts.push(note.trim());
    try {
      const res = await fetch("/api/capture", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: parts.join(" ") }) });
      if (!res.ok) throw new Error(await res.text());
      setDone(true); setDuration(""); setDistance(""); setRpe(""); setNote(""); onLogged();
      setTimeout(() => setDone(false), 2500);
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Card className="p-5">
      <div className="eyebrow mb-3">Log a cardio / timed workout</div>
      <form onSubmit={submit} className="space-y-3">
        <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {CARDIO_ACTIVITIES.map((a) => (
            <button key={a} type="button" onClick={() => setActivity(a)}
              className={`chip !px-3 !py-1.5 shrink-0 ${activity === a ? "!border-apple/60 !text-ink" : ""}`}>{a}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-widest text-slate">Duration (min) *</label>
            <input ref={durationRef} className="field font-mono" inputMode="decimal" placeholder="30" value={duration}
              onChange={(e) => setDuration(e.target.value)} required />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-widest text-slate">Distance (km)</label>
            <input className="field font-mono" inputMode="decimal" placeholder="optional" value={distance}
              onChange={(e) => setDistance(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-widest text-slate">RPE (1–10)</label>
            <input className="field font-mono" inputMode="numeric" placeholder="optional" value={rpe}
              onChange={(e) => setRpe(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[10.5px] uppercase tracking-widest text-slate">Note</label>
            <input className="field" placeholder="optional" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        {err && <p className="text-[13px] text-apple">{err}</p>}
        <button disabled={busy} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-apple/60 bg-apple/15 text-[15px] font-semibold text-ink active:scale-[.99] disabled:opacity-50">
          <Activity size={16} />
          {done ? "Logged ✓" : busy ? "Logging…" : `Log ${activity}`}
        </button>
        <p className="text-[11px] text-slate-dim">Goes to your notebook and nightly summary via AI. Runs, jumps, cycles — anything timed.</p>
      </form>
    </Card>
  );
}

function Gym({ data, gym, reload }: { data: GymData; gym: GymStore; reload: () => void }) {
  const hist = useMemo(() => history(data.sets), [data.sets]);
  const active = data.exercises.filter((e) => !e.archived);
  const lastGroup = data.today.at(-1)?.muscle_group ?? data.sets[0]?.muscle_group ?? "back";
  const [tab, setTab] = useState<"strength" | "cardio">("strength");
  const [group, setGroup] = useState<string>(() => sessionStorage.getItem("ryuk.gym.group") || lastGroup || "back");
  useEffect(() => { sessionStorage.setItem("ryuk.gym.group", group); }, [group]);
  const [picked, setPicked] = useState<Exercise | null>(null);
  const [editing, setEditing] = useState<Exercise | "new" | null>(null);

  // Session timer — persists through page refreshes via sessionStorage
  const [sessionStart, setSessionStart] = useState<number | null>(() => {
    const s = sessionStorage.getItem("ryuk.workout.sessionStart");
    return s ? Number(s) : null;
  });
  const [elapsed, setElapsed] = useState(sessionStart ? Math.floor((Date.now() - sessionStart) / 1000) : 0);
  const [endingSession, setEndingSession] = useState(false);
  useEffect(() => {
    if (!sessionStart) return;
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - sessionStart) / 1000)), 1000);
    return () => clearInterval(t);
  }, [sessionStart]);

  const startSession = () => {
    const t = Date.now();
    setSessionStart(t); setElapsed(0);
    sessionStorage.setItem("ryuk.workout.sessionStart", String(t));
  };
  const endSession = async () => {
    if (!sessionStart) return;
    setEndingSession(true);
    const durMin = Math.max(1, Math.round((Date.now() - sessionStart) / 60e3));
    const totalSets = data.today.length;
    setSessionStart(null); setElapsed(0);
    sessionStorage.removeItem("ryuk.workout.sessionStart");
    // Log the session summary so it appears on the Page and in /today
    if (totalSets > 0 || durMin >= 5) {
      const exList = [...new Set(data.today.map((s) => s.exercise))].slice(0, 4).join(", ");
      const text = exList
        ? `workout session done, ${durMin} min, ${totalSets} sets — ${exList}`
        : `workout session done, ${durMin} min`;
      await fetch("/api/capture", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => {});
    }
    setEndingSession(false);
    reload();
  };
  const fmtElapsed = (s: number) => s < 3600
    ? `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
    : `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;

  // "r:push" etc. = a routine (your order); otherwise a muscle group
  const shown = active.filter((e) => group === "all" || (group.startsWith("r:") ? e.routine === group.slice(2) : e.muscle_group === group))
    .sort((a, b) => (group.startsWith("r:") ? (a.position ?? 0) - (b.position ?? 0) : 0));
  const groups = GROUPS.filter((g) => active.some((e) => e.muscle_group === g));
  const routines = ROUTINES.filter((r) => active.some((e) => e.routine === r));

  // this week (Mon–Sun, IST): sessions and sets per group
  const week = useMemo(() => {
    const d = new Date(Date.now() + 19800e3), dow = (d.getUTCDay() + 6) % 7;
    const start = new Date(Date.parse(`${istDay(Date.now() - dow * 86400e3)}T00:00:00+05:30`)).toISOString();
    const ws = data.sets.filter((s) => s.logged_at >= start);
    const days = new Set(ws.map((s) => istDay(Date.parse(s.logged_at))));
    const by = new Map<string, number>();
    for (const s of ws) by.set(s.muscle_group ?? "other", (by.get(s.muscle_group ?? "other") ?? 0) + (s.sets ?? 1));
    return { sessions: days.size, sets: ws.reduce((n, s) => n + (s.sets ?? 1), 0), volume: ws.reduce((n, s) => n + (s.volume_kg ?? 0), 0), by: [...by].sort((a, b) => b[1] - a[1]) };
  }, [data.sets]);

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><div className="eyebrow">Workout Mode</div><h2 className="mt-1 font-serif text-[24px] leading-none text-ink">{sessionStart ? "Session in progress" : tab === "strength" ? "Tap an exercise, log the set" : "Log a timed workout"}</h2></div>
        {!sessionStart && tab === "strength" && <div className="flex items-center gap-4 font-mono text-[11.5px] text-slate">
          <span><b className="text-ink">{week.sessions}</b> sessions this week</span>
          <span><b className="text-ink">{week.sets}</b> sets</span>
        </div>}
      </div>

      {/* Session banner — shown while a session is active */}
      {sessionStart ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-apple/40 bg-apple/[.07] px-4 py-3">
          <div className="flex items-center gap-3">
            <Timer size={18} className="shrink-0 text-apple" />
            <div>
              <div className="font-mono text-[22px] tabular-nums text-ink">{fmtElapsed(elapsed)}</div>
              <div className="mt-0.5 text-[11.5px] text-slate">{data.today.length > 0 ? `${data.today.length} set${data.today.length !== 1 ? "s" : ""} logged` : "Session started"}</div>
            </div>
          </div>
          <button onClick={endSession} disabled={endingSession}
            className="rounded-xl border border-apple/50 bg-apple/15 px-4 py-2 text-[14px] font-semibold text-ink active:scale-95 disabled:opacity-50">
            {endingSession ? "Saving…" : "End Session"}
          </button>
        </div>
      ) : (
        <button onClick={startSession}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-apple/40 py-3 text-[14px] font-medium text-slate transition hover:border-apple/70 hover:text-ink active:scale-[.99]">
          <Timer size={15} />Start Session
        </button>
      )}

      {/* Strength / Cardio tab switch */}
      <div className="flex gap-2">
        <button onClick={() => setTab("strength")}
          className={`flex items-center gap-1.5 rounded-xl border px-4 py-2 text-[14px] font-medium transition ${tab === "strength" ? "border-apple/60 bg-apple/10 text-ink" : "border-hairline text-slate hover:text-ink"}`}>
          <Dumbbell size={14} />Strength
        </button>
        <button onClick={() => setTab("cardio")}
          className={`flex items-center gap-1.5 rounded-xl border px-4 py-2 text-[14px] font-medium transition ${tab === "cardio" ? "border-apple/60 bg-apple/10 text-ink" : "border-hairline text-slate hover:text-ink"}`}>
          <Activity size={14} />Cardio / Timed
        </button>
      </div>

      {tab === "cardio" && <CardioLog onLogged={reload} />}

      {tab === "strength" && <>
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
        {routines.map((r) => (
          <button key={r} onClick={() => setGroup("r:" + r)} className={`chip !px-3 !py-1.5 ${group === "r:" + r ? "!border-apple/60 !bg-apple/10 !text-ink" : "!border-apple/25"}`}>{ROUTINE_LABEL[r]} day</button>
        ))}
        {routines.length > 0 && <span className="mx-1 w-px shrink-0 bg-hairline" aria-hidden />}
        {[...groups, "all"].map((gk) => (
          <button key={gk} onClick={() => setGroup(gk)} className={`chip !px-3 !py-1.5 ${group === gk ? "!border-apple/60 !text-ink" : ""}`}>
            {gk === "all" ? "All" : GROUP_LABEL[gk]} <span className="text-slate-dim">{week.by.find(([k]) => k === gk)?.[1] ?? ""}</span>
          </button>
        ))}
        <button onClick={() => setEditing("new")} className="chip !px-3 !py-1.5 !border-dashed"><Plus size={11} className="inline" /> Exercise</button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {shown.map((e) => {
          const h = hist.get(e.name.toLowerCase());
          const todayN = data.today.filter((s) => s.exercise.toLowerCase() === e.name.toLowerCase()).length;
          const goalPct = e.goal_weight_kg && h?.best?.weight_kg ? Math.min(100, (h.best.weight_kg / e.goal_weight_kg) * 100) : null;
          return (
            <div key={e.id} className={`card group relative p-0 ${todayN ? "!border-apple/50" : ""}`}>
              <button onClick={() => setPicked(e)} className="block w-full p-4 text-left">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[15px] leading-tight text-ink">{e.name}</span>
                  {todayN > 0 && <span className="shrink-0 rounded-full bg-apple/15 px-2 py-0.5 font-mono text-[10.5px] text-apple">{todayN} today</span>}
                </div>
                <div className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-slate-dim">{e.equipment ?? ""}</div>
                <div className="mt-3 space-y-0.5 font-mono text-[12px] tabular-nums">
                  <div className="text-slate">last <span className="text-ink">{h?.last ? `${kg(h.last.weight_kg)} × ${h.last.reps}` : "—"}</span> <span className="text-slate-dim">{ago(h?.lastDay)}</span></div>
                  <div className="text-slate">best <span className="text-ink">{h?.best ? `${kg(h.best.weight_kg)} × ${h.best.reps}` : "—"}</span>{e.goal_weight_kg ? <span className="text-slate-dim"> · goal {kg(e.goal_weight_kg)}{e.goal_reps ? ` × ${e.goal_reps}` : ""}</span> : null}</div>
                </div>
                {goalPct != null && <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-hairline"><div className={`h-full rounded-full ${goalPct >= 100 ? "bg-[#8fbf9a]" : "bg-apple/80"}`} style={{ width: `${goalPct}%` }} /></div>}
              </button>
              <button onClick={() => setEditing(e)} aria-label={`Edit ${e.name}`} className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-lg text-slate-dim opacity-70 hover:bg-raised hover:text-ink md:opacity-0 md:group-hover:opacity-100"><Pencil size={13} /></button>
            </div>
          );
        })}
        {!shown.length && <p className="col-span-full py-6 text-[14px] text-slate">Nothing here yet. Add an exercise.</p>}
      </div>

      <TodaySession sets={data.today} gym={gym} reload={reload} />
      </>}

      {picked && <QuickSet exercise={picked} sets={data.sets} today={data.today} gym={gym} onLogged={reload} onClose={() => setPicked(null)} />}
      {editing && <ExerciseForm initial={editing === "new" ? null : editing} gym={gym} onSaved={() => { setEditing(null); reload(); }} onClose={() => setEditing(null)} />}
    </section>
  );
}

export function TodaySession({ sets, gym, reload }: { sets: GymSet[]; gym: GymStore; reload: () => void }) {
  const sel = useSelection<number>();
  const lp = useLongPress();
  const [busy, setBusy] = useState(false);
  if (!sets.length) return null;
  const byEx = new Map<string, GymSet[]>();
  for (const s of sets) byEx.set(s.exercise, [...(byEx.get(s.exercise) ?? []), s]);
  const ids = sets.map((s) => s.id);
  const del = async (pick: number[], what?: string) => {
    if (!pick.length) return;
    if (!(await confirmDialog({ title: what ? `Delete ${what}?` : `Delete ${plural(pick.length, "set")}?`, body: "Its line on today's page goes too." }))) return;
    setBusy(true);
    try { await gym.deleteSet(pick); } finally { setBusy(false); sel.stop(); reload(); }
  };
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="eyebrow">Today's session</div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-slate">{sets.length} sets · {hhmm(sets[0].logged_at)}–{hhmm(sets.at(-1)!.logged_at)}</span>
          <SelectButton on={sel.on} onClick={() => (sel.on ? sel.stop() : sel.start())} />
        </div>
      </div>
      <ul className="mt-3 divide-y divide-hairline">
        {[...byEx].map(([name, ss]) => (
          <li key={name} className="py-2.5">
            {sel.on
              ? <button type="button" className="flex items-center gap-2 text-[14.5px] text-ink" onClick={() => { const mine = ss.map((s) => s.id); const all = mine.every((i) => sel.has(i)); mine.forEach((i) => sel.has(i) === all && sel.toggle(i)); }}><Tick on={ss.every((s) => sel.has(s.id))} />{name}</button>
              : <div className="text-[14.5px] text-ink">{name}</div>}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ss.map((s) => (
                <span key={s.id} {...lp(() => (sel.on ? sel.toggle(s.id) : sel.start(s.id)))} onClick={sel.on ? () => sel.toggle(s.id) : undefined}
                  className={`group inline-flex select-none items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[11.5px] tabular-nums text-ink [-webkit-touch-callout:none] ${sel.on ? "cursor-pointer" : ""} ${sel.has(s.id) ? "border-apple/70 bg-apple/10" : "border-hairline"}`}>
                  {sel.on && <Tick on={sel.has(s.id)} className="!h-[14px] !w-[14px]" />}
                  {kg(s.weight_kg)}×{s.reps}
                  <span className="text-slate-dim">{hhmm(s.logged_at)}{s.rest_sec ? ` · ${mmss(s.rest_sec)} rest` : ""}</span>
                  {!sel.on && <button aria-label="Delete this set" onClick={() => del([s.id], `${name} ${kg(s.weight_kg)}×${s.reps}`)} className="text-slate-dim hover:text-apple"><X size={11} /></button>}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {sel.on && <SelectBar count={sel.picked(ids).length} total={ids.length} onAll={() => sel.all(ids)} onCancel={sel.stop} onDelete={() => del(sel.picked(ids))} busy={busy} />}
    </Card>
  );
}

/* ---------- one-tap set logging: steppers, a rest timer, back-dating ---------- */
function Stepper({ label, value, onChange, step, min, unit, allowNull }: { label: string; value: number | null; onChange: (v: number | null) => void; step: number; min: number; unit?: string; allowNull?: boolean }) {
  const bump = (d: number) => onChange(Math.max(min, Math.round(((value ?? 0) + d) * 100) / 100));
  return (
    <div>
      <div className="mb-1.5 text-center font-mono text-[10.5px] uppercase tracking-[0.16em] text-slate">{label}</div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => bump(-step)} aria-label={`less ${label}`} className="flex h-14 w-14 items-center justify-center rounded-xl border border-hairline text-ink active:scale-95"><Minus size={18} /></button>
        <input inputMode="decimal" value={value ?? ""} placeholder={allowNull ? "BW" : "0"} onChange={(e) => { const t = e.target.value.replace(/[^\d.]/g, ""); onChange(t === "" ? (allowNull ? null : min) : Number(t)); }}
          className="h-14 w-full min-w-0 rounded-xl border border-hairline bg-canvas text-center font-mono text-[26px] tabular-nums text-ink outline-none focus:border-apple/60" aria-label={label} />
        <button type="button" onClick={() => bump(step)} aria-label={`more ${label}`} className="flex h-14 w-14 items-center justify-center rounded-xl border border-hairline text-ink active:scale-95"><Plus size={18} /></button>
      </div>
      {unit && <div className="mt-1 text-center text-[11px] text-slate-dim">{unit}</div>}
    </div>
  );
}

export function QuickSet({ exercise, sets, today, gym, onLogged, onClose }: { exercise: Exercise; sets: GymSet[]; today: GymSet[]; gym: GymStore; onLogged: () => void; onClose: () => void }) {
  const mine = today.filter((s) => s.exercise.toLowerCase() === exercise.name.toLowerCase());
  const lastAny = sets.find((s) => s.exercise.toLowerCase() === exercise.name.toLowerCase());
  const bodyweight = exercise.equipment === "bodyweight";
  const [w, setW] = useState<number | null>(mine.at(-1)?.weight_kg ?? exercise.default_weight_kg ?? lastAny?.weight_kg ?? (bodyweight ? null : 20));
  const [reps, setReps] = useState<number | null>(mine.at(-1)?.reps ?? exercise.default_reps ?? lastAny?.reps ?? 10);
  const [earlier, setEarlier] = useState(0);
  const [logged, setLogged] = useState<GymSet[]>([]);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const lastAt = (logged.at(-1) ?? mine.at(-1))?.logged_at;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const rest = lastAt ? Math.max(0, Math.round((now - Date.parse(lastAt)) / 1000)) : null;
  const step = exercise.equipment === "dumbbell" ? 1 : 2.5;

  const log = async () => {
    if (!reps || reps < 1) return setErr("Reps?");
    setBusy(true); setErr("");
    try {
      const s = await gym.logSet({ exercise_id: exercise.id, weight_kg: bodyweight && !w ? null : w, reps, at: earlier ? new Date(Date.now() - earlier * 60e3).toISOString() : undefined });
      setLogged((l) => [...l, s]); setEarlier(0); onLogged();
      navigator.vibrate?.(15);
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  const all = [...mine, ...logged];
  return (
    <div className="safe-pad fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={`Log ${exercise.name}`} className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="eyebrow">{GROUP_LABEL[exercise.muscle_group] ?? exercise.muscle_group} · {exercise.equipment}</div>
            <h3 className="mt-1 font-serif text-[24px] leading-tight text-ink">{exercise.name}</h3>
          </div>
          <button onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-slate hover:text-ink"><X size={16} /></button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Stepper label="kg" value={w} onChange={setW} step={step} min={0} allowNull={bodyweight} unit={bodyweight ? "empty = bodyweight" : `± ${step} kg`} />
          <Stepper label="reps" value={reps} onChange={(v) => setReps(v == null ? null : Math.round(v))} step={1} min={1} />
        </div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate">
            <Timer size={13} />{rest != null && rest < 3600 ? <span className={rest > 180 ? "text-apple" : "text-ink"}>rest {mmss(rest)}</span> : <span>first set</span>}
          </div>
          <select value={earlier} onChange={(e) => setEarlier(Number(e.target.value))} className="rounded-lg border border-hairline bg-canvas px-2 py-1 font-mono text-[11.5px] text-slate" aria-label="When">
            <option value={0}>now</option><option value={2}>2 min ago</option><option value={5}>5 min ago</option><option value={10}>10 min ago</option><option value={20}>20 min ago</option><option value={45}>45 min ago</option>
          </select>
        </div>
        {err && <p className="mt-2 text-[13px] text-apple">{err}</p>}
        <button onClick={log} disabled={busy} className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-apple/60 bg-apple/15 text-[16px] font-semibold text-ink active:scale-[.99] disabled:opacity-50">
          <Dumbbell size={17} />{busy ? "Logging…" : `Log set ${all.length + 1}`}
        </button>
        {all.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {all.map((s, i) => <span key={s.id} className={`rounded-lg border px-2 py-1 font-mono text-[11.5px] tabular-nums ${i >= mine.length ? "border-apple/50 text-ink" : "border-hairline text-slate"}`}>{i + 1}: {kg(s.weight_kg)}×{s.reps}</span>)}
          </div>
        )}
        <p className="mt-3 text-[11.5px] text-slate-dim">Logged straight to your notebook (no AI). It shows on the Page, in /today and the nightly summary.</p>
      </div>
    </div>
  );
}

/* ---------- add / edit an exercise ---------- */
export function ExerciseForm({ initial, gym, onSaved, onClose }: { initial: Exercise | null; gym: GymStore; onSaved: () => void; onClose: () => void }) {
  const [v, setV] = useState({
    name: initial?.name ?? "", muscle_group: initial?.muscle_group ?? "back", equipment: initial?.equipment ?? "machine", routine: initial?.routine ?? "",
    default_weight_kg: initial?.default_weight_kg ?? "", default_reps: initial?.default_reps ?? 10, goal_weight_kg: initial?.goal_weight_kg ?? "", goal_reps: initial?.goal_reps ?? "",
  } as Record<string, any>);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const num = (x: any) => (x === "" || x == null ? null : Number(x));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const body = { name: v.name, muscle_group: v.muscle_group, equipment: v.equipment, routine: v.routine || null, default_weight_kg: num(v.default_weight_kg), default_reps: num(v.default_reps), goal_weight_kg: num(v.goal_weight_kg), goal_reps: num(v.goal_reps) };
    try { initial ? await gym.editExercise(initial.id, body) : await gym.addExercise(body); onSaved(); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <div className="safe-pad fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={save} className="w-full max-w-md space-y-2 rounded-2xl border border-hairline bg-surface p-5" role="dialog" aria-label={initial ? `Edit ${initial.name}` : "Add an exercise"}>
        <div className="mb-2 flex items-center justify-between"><h3 className="font-serif text-[22px] text-ink">{initial ? "Edit exercise" : "Add an exercise"}</h3><button type="button" onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-slate hover:text-ink"><X size={16} /></button></div>
        <input className="field" autoFocus={!initial} placeholder="Name, e.g. Incline dumbbell press" maxLength={60} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-2">
          <select className="field" value={v.muscle_group} onChange={(e) => setV({ ...v, muscle_group: e.target.value })}>{GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABEL[g]}</option>)}</select>
          <select className="field" value={v.equipment ?? ""} onChange={(e) => setV({ ...v, equipment: e.target.value })}>{EQUIPMENT.map((q) => <option key={q} value={q}>{q}</option>)}</select>
        </div>
        <select className="field" aria-label="Routine" value={v.routine} onChange={(e) => setV({ ...v, routine: e.target.value })}>
          <option value="">Not in a routine</option>{ROUTINES.map((r) => <option key={r} value={r}>{ROUTINE_LABEL[r]} day</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input className="field font-mono" inputMode="decimal" placeholder="Usual kg" value={v.default_weight_kg} onChange={(e) => setV({ ...v, default_weight_kg: e.target.value })} />
          <input className="field font-mono" inputMode="numeric" placeholder="Usual reps" value={v.default_reps} onChange={(e) => setV({ ...v, default_reps: e.target.value })} />
          <input className="field font-mono" inputMode="decimal" placeholder="Goal kg" value={v.goal_weight_kg} onChange={(e) => setV({ ...v, goal_weight_kg: e.target.value })} />
          <input className="field font-mono" inputMode="numeric" placeholder="Goal reps" value={v.goal_reps} onChange={(e) => setV({ ...v, goal_reps: e.target.value })} />
        </div>
        {err && <p className="text-[13px] text-apple">{err}</p>}
        <div className="flex items-center justify-between gap-2 pt-1">
          {initial ? <button type="button" className="btn !text-apple" onClick={async () => { if (await confirmDialog({ title: `Hide ${initial.name}?`, body: "It leaves the list. Every set you logged with it stays.", confirm: "Hide" })) { await gym.editExercise(initial.id, { archived: 1 }); onSaved(); } }}><Trash2 size={14} />Hide</button> : <span />}
          <button disabled={busy} className="btn min-h-[44px] !border-apple/50 px-5">{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------- for the Page: log a set without leaving the notebook ---------- */
export function QuickSetButton({ gym, onLogged }: { gym: GymStore; onLogged: () => void }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<GymData | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Exercise | null>(null);
  const start = async () => { setOpen(true); setData(await gym.load()); };
  const recent = useMemo(() => {
    if (!data) return [];
    const order = [...new Set(data.sets.map((s) => s.exercise.toLowerCase()))];
    const ex = data.exercises.filter((e) => !e.archived);
    const rank = (e: Exercise) => { const i = order.indexOf(e.name.toLowerCase()); return i < 0 ? 999 : i; };
    return ex.filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => rank(a) - rank(b));
  }, [data, q]);
  return (<>
    <button type="button" onClick={start} className="flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(40,30,20,.35)] px-2.5 font-mono text-[11.5px] text-[#3b3226] hover:bg-[rgba(0,0,0,.05)]" aria-label="Log a gym set">
      <Dumbbell size={13} />set
    </button>
    {open && !picked && (
      <div className="safe-pad fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
        <div className="flex max-h-full w-full max-w-md flex-col rounded-2xl border border-hairline bg-surface p-5">
          <div className="flex items-center justify-between"><h3 className="font-serif text-[22px] text-ink">Which exercise?</h3><button onClick={() => setOpen(false)} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-slate hover:text-ink"><X size={16} /></button></div>
          <label className="relative mt-2 block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate" /><input autoFocus className="field !pl-9" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <ul className="mt-3 min-h-0 flex-1 overflow-y-auto divide-y divide-hairline">
            {!data && <li className="py-3 text-[13px] text-slate">Loading…</li>}
            {recent.map((e) => <li key={e.id}><button onClick={() => setPicked(e)} className="flex w-full items-center justify-between py-3 text-left text-[15px] text-ink hover:text-apple"><span>{e.name}</span><span className="font-mono text-[10.5px] uppercase text-slate-dim">{GROUP_LABEL[e.muscle_group]}</span></button></li>)}
          </ul>
        </div>
      </div>
    )}
    {open && picked && data && <QuickSet exercise={picked} sets={data.sets} today={data.today} gym={gym} onLogged={onLogged} onClose={() => { setPicked(null); setOpen(false); }} />}
  </>);
}

export type { HealthRow };
