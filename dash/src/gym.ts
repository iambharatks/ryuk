/**
 * Gym: your exercise library and one-tap set logging. Plain code, no Gemini: a set is written straight into
 * `strength` (with a matching notebook line in `messages`, so it shows on the Page, in /today and the nightly summary).
 *
 *   GET    /api/gym                 → { exercises, sets: last 120 days of strength rows, today }
 *   POST   /api/gym/exercise        → add one to the library
 *   PATCH  /api/gym/exercise        → rename, regroup, routine (push|pull|legs|extras), defaults, goal, archive, order
 *   POST   /api/gym/set             → { exercise_id, weight_kg, reps, sets?, at?, rpe? }
 *   DELETE /api/gym/set             → { id } (the strength row, and its notebook line if nothing else hangs off it)
 */
import { idsOf, json } from "./extra";
import { ROUTINES } from "./routines";

type Env = { DB: D1Database };
export const GROUPS = ["back", "legs", "shoulders", "chest", "arms", "core", "full_body"];
export const EQUIPMENT = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "kettlebell", "band", "other"];
const REST_WINDOW_MS = 15 * 60e3;   // a set within 15 min of the last one of the same exercise → rest time is recorded

const istDay = (ms = Date.now()) => new Date(ms + 19800e3).toISOString().slice(0, 10);
const num = (v: unknown, lo: number, hi: number): number | null | undefined => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : undefined;
};
const kg = (w: number | null) => (w == null ? "" : `${Number.isInteger(w) ? w : w.toFixed(1)}kg `);

export async function gymData(env: Env) {
  const since = new Date(Date.now() - 120 * 86400e3).toISOString();
  const startOfToday = new Date(Date.parse(`${istDay()}T00:00:00+05:30`)).toISOString();
  const [ex, sets] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM exercises ORDER BY archived, position IS NULL, position, name`),
    env.DB.prepare(`SELECT id, message_id, logged_at, exercise, muscle_group, equipment, sets, reps, weight_kg, volume_kg, rpe, rest_sec
                    FROM strength WHERE logged_at >= ? ORDER BY logged_at DESC LIMIT 4000`).bind(since),
  ]);
  const all = sets.results as any[];
  return json({ exercises: ex.results, sets: all, today: all.filter((s) => s.logged_at >= startOfToday).reverse(), groups: GROUPS, equipment: EQUIPMENT, routines: ROUTINES });
}

function cleanExercise(b: any, partial: boolean): { ok: true; v: Record<string, unknown> } | { ok: false; error: string } {
  const v: Record<string, unknown> = {};
  if (!partial || b?.name !== undefined) {
    const name = String(b?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (name.length < 2) return { ok: false, error: "an exercise needs a name" };
    v.name = name;
  }
  if (!partial || b?.muscle_group !== undefined) {
    if (!GROUPS.includes(b?.muscle_group)) return { ok: false, error: `muscle group must be one of ${GROUPS.join(", ")}` };
    v.muscle_group = b.muscle_group;
  }
  if (b?.equipment !== undefined) {
    if (b.equipment !== null && !EQUIPMENT.includes(b.equipment)) return { ok: false, error: "unknown equipment" };
    v.equipment = b.equipment;
  }
  for (const [k, lo, hi] of [["default_weight_kg", 0, 1000], ["goal_weight_kg", 0, 1000], ["default_reps", 1, 200], ["goal_reps", 1, 200]] as const) {
    const n = num(b?.[k], lo, hi);
    if (b?.[k] !== undefined && n === undefined) return { ok: false, error: `${k} is out of range` };
    if (n !== undefined) v[k] = k.endsWith("reps") && n != null ? Math.round(n) : n;
  }
  if (b?.routine !== undefined) {
    if (b.routine !== null && !(ROUTINES as readonly string[]).includes(b.routine)) return { ok: false, error: `routine must be one of ${ROUTINES.join(", ")}` };
    v.routine = b.routine;
  }
  if (b?.archived !== undefined) v.archived = b.archived ? 1 : 0;
  if (b?.position !== undefined) { if (!Number.isInteger(b.position)) return { ok: false, error: "position must be a whole number" }; v.position = b.position; }
  return { ok: true, v };
}

export async function addExercise(env: Env, b: any) {
  const c = cleanExercise(b, false);
  if (!c.ok) return json({ error: c.error }, 400);
  if (await env.DB.prepare(`SELECT 1 FROM exercises WHERE name = ? COLLATE NOCASE`).bind(c.v.name).first()) return json({ error: "you already have that one" }, 409);
  const pos = await env.DB.prepare(`SELECT COALESCE(MAX(position), 0) + 1 AS p FROM exercises`).first<{ p: number }>();
  const cols = Object.keys(c.v);
  const row = await env.DB.prepare(`INSERT INTO exercises (${cols.join(", ")}, position) VALUES (${cols.map(() => "?").join(", ")}, ?) RETURNING *`)
    .bind(...cols.map((k) => c.v[k]), (c.v.position as number) ?? pos?.p ?? 1).first();
  return json({ exercise: row });
}

export async function editExercise(env: Env, b: any) {
  if (!Number.isInteger(b?.id)) return json({ error: "bad id" }, 400);
  const c = cleanExercise(b, true);
  if (!c.ok) return json({ error: c.error }, 400);
  const cols = Object.keys(c.v);
  if (!cols.length) return json({ error: "nothing to change" }, 400);
  const row = await env.DB.prepare(`UPDATE exercises SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE id = ? RETURNING *`).bind(...cols.map((k) => c.v[k]), b.id).first();
  return row ? json({ exercise: row }) : json({ error: "not found" }, 404);
}

export async function logSet(env: Env, b: any) {
  if (!Number.isInteger(b?.exercise_id)) return json({ error: "pick an exercise" }, 400);
  const ex = await env.DB.prepare(`SELECT * FROM exercises WHERE id = ?`).bind(b.exercise_id).first<any>();
  if (!ex) return json({ error: "exercise not found" }, 404);
  const reps = num(b?.reps, 1, 200), weight = num(b?.weight_kg ?? null, 0, 1000), sets = num(b?.sets ?? 1, 1, 20), rpe = num(b?.rpe ?? null, 1, 10);
  if (reps == null || reps === undefined) return json({ error: "reps must be 1–200" }, 400);
  if (weight === undefined || sets == null || sets === undefined || rpe === undefined) return json({ error: "weight, sets or effort out of range" }, 400);
  const now = Date.now();
  const atMs = b?.at == null ? now : Date.parse(String(b.at));
  if (!Number.isFinite(atMs) || atMs > now + 5 * 60e3 || now - atMs > 7 * 86400e3) return json({ error: "time must be within the last 7 days" }, 400);
  const at = new Date(atMs).toISOString();
  const r = Math.round(reps), s = Math.round(sets);

  // rest: gap since the previous set of the same exercise, if it was within 15 minutes
  const prev = await env.DB.prepare(`SELECT logged_at FROM strength WHERE exercise = ? COLLATE NOCASE AND logged_at < ? AND logged_at >= ? ORDER BY logged_at DESC LIMIT 1`)
    .bind(ex.name, at, new Date(atMs - REST_WINDOW_MS).toISOString()).first<{ logged_at: string }>();
  const rest = prev ? Math.round((atMs - Date.parse(prev.logged_at)) / 1000) : null;

  const text = `${ex.name} ${kg(weight)}× ${r}${s > 1 ? ` × ${s} sets` : ""}`;
  const msg = await env.DB.prepare(`INSERT INTO messages (tg_message_id, received_at, text, status, model) VALUES (NULL, ?, ?, 'auto', 'gym') RETURNING id`).bind(at, text).first<{ id: number }>();
  const row = await env.DB.prepare(
    `INSERT INTO strength (message_id, logged_at, exercise, muscle_group, equipment, sets, reps, weight_kg, volume_kg, rpe, rest_sec, summary)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id, message_id, logged_at, exercise, muscle_group, equipment, sets, reps, weight_kg, volume_kg, rpe, rest_sec`,
  ).bind(msg!.id, at, ex.name, ex.muscle_group, ex.equipment, s, r, weight, weight == null ? null : Math.round(s * r * weight * 100) / 100, rpe, rest, text).first();
  // next time, the same weight and reps are already filled in
  await env.DB.prepare(`UPDATE exercises SET default_weight_kg = ?, default_reps = ? WHERE id = ?`).bind(weight, r, ex.id).run();
  return json({ set: row });
}

export async function deleteSet(env: Env, b: any) {
  const ids = idsOf(b);
  if (!ids) return json({ error: "bad id" }, 400);
  let deleted = 0;
  for (const id of ids) {
    const row = await env.DB.prepare(`SELECT message_id FROM strength WHERE id = ?`).bind(id).first<{ message_id: number | null }>();
    if (!row) continue;
    await env.DB.prepare(`DELETE FROM strength WHERE id = ?`).bind(id).run();
    deleted++;
    if (row.message_id != null) {
      // the notebook line goes too, but only if it was a one-tap set with nothing else parsed from it
      await env.DB.prepare(`DELETE FROM messages WHERE id = ? AND model = 'gym' AND NOT EXISTS (SELECT 1 FROM strength WHERE message_id = ?)`).bind(row.message_id, row.message_id).run();
    }
  }
  return deleted || ids.length > 1 ? json({ ok: true, deleted }) : json({ error: "not found" }, 404);
}
