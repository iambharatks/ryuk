import { useEffect, useMemo, useState } from "react";
import { Dumbbell, Minus, Plus, Search } from "lucide-react";
import type { Data } from "../data";
import { GROUPS, GROUP_LABEL, ROUTINES, ROUTINE_LABEL, type Exercise, type GymData, type GymStore, type Routine, history } from "../gym";
import { Section, Sheet, celebrate } from "./parts";

const istDay = () => new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
const kg = (w: number | null | undefined) => (w == null ? "BW" : `${Number.isInteger(w) ? w : w.toFixed(1)}`);
const ago = (day?: string) => {
  if (!day) return "";
  const d = Math.round((Date.parse(istDay()) - Date.parse(day)) / 86400e3);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d}d ago`;
};

export function Workout({ gym, data, flash }: { gym: GymStore; data: Data | null; flash: (m: string) => void }) {
  const [g, setG] = useState<GymData | null>(null);
  const [err, setErr] = useState("");
  const load = () => gym.load().then(setG).catch((e: any) => setErr(e.message));
  useEffect(() => { load(); }, [gym]);

  const [mode, setMode] = useState<"routine" | "muscle">("routine");
  const [routine, setRoutine] = useState<Routine>("push");
  const [group, setGroup] = useState("back");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Exercise | null>(null);

  const hist = useMemo(() => g ? history(g.sets) : new Map() as ReturnType<typeof history>, [g?.sets]);
  const active = (g?.exercises ?? []).filter((e) => !e.archived);

  const filtered = useMemo(() => {
    if (search) return active.filter((e) => e.name.toLowerCase().includes(search.toLowerCase()));
    if (mode === "routine") return active.filter((e) => e.routine === routine);
    return active.filter((e) => e.muscle_group === group);
  }, [active, mode, routine, group, search]);

  return (
    <div className="space-y-5">
      <Section title="Workout">
        <div className="relative mb-4">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search exercises…"
            className="field w-full border border-hairline py-3 pl-10 pr-3 text-[15px] text-ink outline-none placeholder:text-slate-dim focus:border-apple" />
        </div>

        {!search && (
          <div className="mb-4 flex gap-2">
            <button onClick={() => setMode("routine")} className={`chip flex-1 border text-center ${mode === "routine" ? "border-apple bg-apple/10 text-apple" : "border-hairline text-slate"}`}>By routine</button>
            <button onClick={() => setMode("muscle")} className={`chip flex-1 border text-center ${mode === "muscle" ? "border-apple bg-apple/10 text-apple" : "border-hairline text-slate"}`}>By muscle</button>
          </div>
        )}

        {!search && mode === "routine" && (
          <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
            {ROUTINES.map((r) => (
              <button key={r} onClick={() => setRoutine(r)} className={`chip shrink-0 border ${routine === r ? "border-apple bg-apple/10 text-apple" : "border-hairline text-slate"}`}>{ROUTINE_LABEL[r]}</button>
            ))}
          </div>
        )}
        {!search && mode === "muscle" && (
          <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
            {GROUPS.map((gr) => (
              <button key={gr} onClick={() => setGroup(gr)} className={`chip shrink-0 border ${group === gr ? "border-apple bg-apple/10 text-apple" : "border-hairline text-slate"}`}>{GROUP_LABEL[gr]}</button>
            ))}
          </div>
        )}

        <div className="card divide-y divide-hairline overflow-hidden">
          {!g && <div className="p-4 text-[14px] text-slate">Loading…</div>}
          {err && <div className="p-4 text-[14px] text-apple">{err}</div>}
          {g && !filtered.length && <div className="p-4 text-[14px] text-slate">No exercises here yet</div>}
          {filtered.map((ex) => {
            const h = hist.get(ex.name.toLowerCase());
            return (
              <button key={ex.id} onClick={() => setPicked(ex)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-raised">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-apple/10 text-apple"><Dumbbell size={18} /></span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-ink">{ex.name}</div>
                  <div className="text-[12.5px] text-slate">
                    {h?.last ? `${kg(h.last.weight_kg)} kg × ${h.last.reps} · ${ago(h.lastDay)}` : (ex.default_weight_kg != null ? `${kg(ex.default_weight_kg)} kg × ${ex.default_reps ?? "?"}` : ex.muscle_group)}
                  </div>
                </div>
                <Plus size={18} className="shrink-0 text-apple" />
              </button>
            );
          })}
        </div>
      </Section>

      {g && g.today.length > 0 && (
        <Section title="Today's sets" right={<span className="text-[13px] text-slate">{g.today.length} sets</span>}>
          <div className="card divide-y divide-hairline overflow-hidden">
            {g.today.map((s) => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                <Dumbbell size={16} className="shrink-0 text-apple" />
                <span className="min-w-0 flex-1 text-[14px] text-ink">{s.exercise}</span>
                <span className="shrink-0 font-mono text-[13px] tabular-nums text-slate">{kg(s.weight_kg)} × {s.reps}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {picked && g && (
        <QuickSet exercise={picked} gym={gym} hist={hist} onClose={() => setPicked(null)} onDone={(s) => {
          setG((gd) => gd && ({ ...gd, sets: [...gd.sets, s], today: [...gd.today, s] }));
          celebrate("+10 XP · set logged");
          flash(`${s.exercise} ${kg(s.weight_kg)} × ${s.reps}`);
        }} />
      )}
    </div>
  );
}

function QuickSet({ exercise: ex, gym, hist, onClose, onDone }: {
  exercise: Exercise; gym: GymStore; hist: ReturnType<typeof history>; onClose: () => void; onDone: (s: any) => void;
}) {
  const h = hist.get(ex.name.toLowerCase());
  const [w, setW] = useState(() => h?.last?.weight_kg ?? ex.default_weight_kg ?? 0);
  const [r, setR] = useState(() => h?.last?.reps ?? ex.default_reps ?? 10);
  const [saving, setSaving] = useState(false);

  const bump = (field: "w" | "r", delta: number) => {
    if (field === "w") setW((v) => Math.max(0, +(v + delta).toFixed(1)));
    else setR((v) => Math.max(1, v + delta));
  };

  const save = async () => {
    setSaving(true);
    try {
      const s = await gym.logSet({ exercise_id: ex.id, weight_kg: w || null, reps: r });
      onDone(s);
      onClose();
    } catch { setSaving(false); }
  };

  return (
    <Sheet title={ex.name} onClose={onClose} footer={
      <button onClick={save} disabled={saving} className="btn w-full !rounded-2xl bg-apple py-3.5 text-[15px] font-bold text-white active:bg-apple-dim disabled:opacity-50">
        {saving ? "Saving…" : `Log ${kg(w)} × ${r}`}
      </button>
    }>
      <div className="space-y-6 py-2">
        <Stepper label="Weight (kg)" value={w} fmt={(v) => kg(v)} onMinus={() => bump("w", -2.5)} onPlus={() => bump("w", 2.5)} />
        <Stepper label="Reps" value={r} fmt={String} onMinus={() => bump("r", -1)} onPlus={() => bump("r", 1)} />
        {h?.last && (
          <div className="rounded-2xl bg-raised p-3.5 text-[13px] text-slate">
            <span className="font-semibold text-ink">Last: </span>{kg(h.last.weight_kg)} kg × {h.last.reps} · {ago(h.lastDay)}
            {h.best && h.best !== h.last && <><br /><span className="font-semibold text-ink">Best: </span>{kg(h.best.weight_kg)} kg × {h.best.reps}</>}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function Stepper({ label, value, fmt, onMinus, onPlus }: { label: string; value: number; fmt: (n: number) => string; onMinus: () => void; onPlus: () => void }) {
  return (
    <div>
      <div className="mb-2 text-[13px] font-semibold text-slate">{label}</div>
      <div className="flex items-center gap-4">
        <button onClick={onMinus} className="flex h-12 w-12 items-center justify-center rounded-2xl bg-raised text-ink active:bg-hover"><Minus size={20} /></button>
        <span className="min-w-[60px] text-center font-mono text-[28px] font-extrabold tabular-nums text-ink">{fmt(value)}</span>
        <button onClick={onPlus} className="flex h-12 w-12 items-center justify-center rounded-2xl bg-raised text-ink active:bg-hover"><Plus size={20} /></button>
      </div>
    </div>
  );
}
