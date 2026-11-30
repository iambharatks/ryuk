/**
 * Gym: your exercise library and one-tap sets. API client (dash/src/gym.ts) and an in-memory demo with the same shape.
 */
export type Exercise = {
  id: number; name: string; muscle_group: string; equipment: string | null;
  default_weight_kg: number | null; default_reps: number | null; goal_weight_kg: number | null; goal_reps: number | null;
  position: number | null; archived: number; routine?: string | null;
};
export type GymSet = {
  id: number; message_id: number | null; logged_at: string; exercise: string; muscle_group: string | null; equipment: string | null;
  sets: number | null; reps: number | null; weight_kg: number | null; volume_kg: number | null; rpe: number | null; rest_sec: number | null;
};
export type GymData = { exercises: Exercise[]; sets: GymSet[]; today: GymSet[] };
export type NewSet = { exercise_id: number; weight_kg: number | null; reps: number; sets?: number; at?: string };

export interface GymStore {
  demo: boolean;
  load(): Promise<GymData>;
  logSet(s: NewSet): Promise<GymSet>;
  deleteSet(id: number | number[]): Promise<void>;
  addExercise(e: Partial<Exercise>): Promise<Exercise>;
  editExercise(id: number, e: Partial<Exercise>): Promise<Exercise>;
}

export const GROUPS = ["back", "legs", "shoulders", "chest", "arms", "core", "full_body"] as const;
export const GROUP_LABEL: Record<string, string> = { back: "Back", legs: "Legs", shoulders: "Shoulders", chest: "Chest", arms: "Arms", core: "Core", full_body: "Full body" };
export const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "other"] as const;
export { ROUTINES, ROUTINE_LABEL, type Routine } from "../../src/routines";

/** Per exercise: the last session's top set, the best set ever logged here, and when. */
export function history(sets: GymSet[]) {
  const out = new Map<string, { last?: GymSet; lastDay?: string; best?: GymSet; sessions: Set<string> }>();
  for (const s of [...sets].sort((a, b) => a.logged_at.localeCompare(b.logged_at))) {
    const k = s.exercise.toLowerCase();
    const e = out.get(k) ?? { sessions: new Set<string>() };
    const day = new Date(Date.parse(s.logged_at) + 19800e3).toISOString().slice(0, 10);
    e.sessions.add(day);
    e.last = s; e.lastDay = day;
    if (!e.best || (s.weight_kg ?? 0) > (e.best.weight_kg ?? 0) || ((s.weight_kg ?? 0) === (e.best.weight_kg ?? 0) && (s.reps ?? 0) > (e.best.reps ?? 0))) e.best = s;
    out.set(k, e);
  }
  return out;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: body !== undefined ? { "content-type": "application/json" } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out as T;
}

export function apiGym(): GymStore {
  return {
    demo: false,
    load: () => call("GET", "/api/gym"),
    logSet: async (s) => (await call<{ set: GymSet }>("POST", "/api/gym/set", s)).set,
    deleteSet: async (id) => { await call("DELETE", "/api/gym/set", Array.isArray(id) ? { ids: id } : { id }); },
    addExercise: async (e) => (await call<{ exercise: Exercise }>("POST", "/api/gym/exercise", e)).exercise,
    editExercise: async (id, e) => (await call<{ exercise: Exercise }>("PATCH", "/api/gym/exercise", { id, ...e })).exercise,
  };
}

// ---------- demo ----------
import { splitPlan } from "../../src/routines";
const SEED: [string, string, string, number | null, number][] = [
  ["Lat pulldown", "back", "cable", 45, 10], ["Pull-up", "back", "bodyweight", null, 8], ["Seated cable row", "back", "cable", 45, 10],
  ["Barbell row", "back", "barbell", 50, 8], ["One-arm dumbbell row", "back", "dumbbell", 20, 10], ["Deadlift", "back", "barbell", 80, 5],
  ["Barbell squat", "legs", "barbell", 70, 8], ["Leg press", "legs", "machine", 120, 10], ["Romanian deadlift", "legs", "barbell", 60, 8],
  ["Leg extension", "legs", "machine", 35, 12], ["Lying leg curl", "legs", "machine", 30, 12], ["Standing calf raise", "legs", "machine", 40, 15],
  ["Overhead press", "shoulders", "barbell", 35, 8], ["Seated dumbbell press", "shoulders", "dumbbell", 16, 10], ["Lateral raise", "shoulders", "dumbbell", 8, 15],
  ["Rear delt fly", "shoulders", "dumbbell", 6, 15], ["Face pull", "shoulders", "cable", 20, 15], ["Dumbbell shrug", "shoulders", "dumbbell", 24, 12],
];

export function demoGym(): GymStore {
  let id = 1, sid = 1;
  const exercises: Exercise[] = SEED.map(([name, muscle_group, equipment, w, r], i) => ({
    id: id++, name, muscle_group, equipment, default_weight_kg: w, default_reps: r,
    goal_weight_kg: w == null ? null : Math.round(w * 1.25 / 2.5) * 2.5, goal_reps: r, position: i, archived: 0, routine: null as string | null,
  }));
  // your split, as migration 009 lays it out: existing ones gain a routine, the rest are added
  for (const p of splitPlan()) {
    const have = exercises.find((e) => e.name.toLowerCase() === p.libName.toLowerCase());
    if (have) Object.assign(have, { routine: p.routine, position: p.position });
    else exercises.push({ id: id++, name: p.name, muscle_group: p.group, equipment: p.equipment, default_weight_kg: null, default_reps: 10, goal_weight_kg: null, goal_reps: null, position: p.position, archived: 0, routine: p.routine });
  }
  const sets: GymSet[] = [];
  const at = (daysAgo: number, mins: number) => new Date(Date.now() - daysAgo * 86400e3 - mins * 60e3).toISOString();
  const add = (ex: Exercise, daysAgo: number, mins: number, w: number | null, r: number, rest: number | null) =>
    sets.push({ id: sid++, message_id: null, logged_at: at(daysAgo, mins), exercise: ex.name, muscle_group: ex.muscle_group, equipment: ex.equipment,
      sets: 1, reps: r, weight_kg: w, volume_kg: w == null ? null : w * r, rpe: null, rest_sec: rest });
  const plan: Record<number, string> = { 1: "back", 3: "legs", 5: "shoulders", 8: "back", 10: "legs", 12: "shoulders" };
  for (const [ago, group] of Object.entries(plan)) {
    let m = 70;
    for (const ex of exercises.filter((e) => e.muscle_group === group).slice(0, 4)) {
      for (let k = 0; k < 3; k++) { add(ex, Number(ago), m, ex.default_weight_kg == null ? null : ex.default_weight_kg + k * 2.5 - (Number(ago) > 6 ? 2.5 : 0), (ex.default_reps ?? 8) - k, k ? 120 : null); m -= 3; }
    }
  }
  // today: two sets of lat pulldown so far
  const lat = exercises[0];
  add(lat, 0, 9, 47.5, 10, null); add(lat, 0, 6, 50, 9, 160);
  const today = () => sets.filter((s) => Date.now() - Date.parse(s.logged_at) < (Date.now() + 19800e3) % 86400e3).sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
  return {
    demo: true,
    load: async () => clone({ exercises: [...exercises].sort((a, b) => a.archived - b.archived || (a.position ?? 0) - (b.position ?? 0)), sets: [...sets].sort((a, b) => b.logged_at.localeCompare(a.logged_at)), today: today() }),
    logSet: async (s) => {
      const ex = exercises.find((e) => e.id === s.exercise_id)!;
      const atIso = s.at ?? new Date().toISOString();
      const prev = sets.filter((x) => x.exercise === ex.name && x.logged_at < atIso && Date.parse(atIso) - Date.parse(x.logged_at) < 15 * 60e3).sort((a, b) => b.logged_at.localeCompare(a.logged_at))[0];
      const row: GymSet = { id: sid++, message_id: null, logged_at: atIso, exercise: ex.name, muscle_group: ex.muscle_group, equipment: ex.equipment, sets: s.sets ?? 1, reps: s.reps,
        weight_kg: s.weight_kg, volume_kg: s.weight_kg == null ? null : s.weight_kg * s.reps * (s.sets ?? 1), rpe: null, rest_sec: prev ? Math.round((Date.parse(atIso) - Date.parse(prev.logged_at)) / 1000) : null };
      sets.push(row); ex.default_weight_kg = s.weight_kg; ex.default_reps = s.reps;
      return clone(row);
    },
    deleteSet: async (i) => { for (const id of [i].flat()) { const k = sets.findIndex((s) => s.id === id); if (k >= 0) sets.splice(k, 1); } },
    addExercise: async (e) => {
      if (exercises.some((x) => x.name.toLowerCase() === String(e.name ?? "").toLowerCase())) throw new Error("you already have that one");
      const ex: Exercise = { id: id++, name: String(e.name), muscle_group: e.muscle_group ?? "full_body", equipment: e.equipment ?? null, default_weight_kg: e.default_weight_kg ?? null,
        default_reps: e.default_reps ?? 10, goal_weight_kg: e.goal_weight_kg ?? null, goal_reps: e.goal_reps ?? null, position: exercises.length, archived: 0 };
      exercises.push(ex); return clone(ex);
    },
    editExercise: async (i, e) => { const ex = exercises.find((x) => x.id === i)!; Object.assign(ex, e, e.archived !== undefined ? { archived: e.archived ? 1 : 0 } : {}); return clone(ex); },
  };
}
