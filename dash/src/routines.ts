/**
 * Your training split: every exercise can belong to one routine (Push / Pull / Legs / Extras), so a workout
 * shows just that day's list in your order. Shared by the dashboard API, the demo, and migration 009.
 *
 * `was` = the exercise already in the library under that name (seeded in 008): it keeps its name and
 * history and only gains the routine tag; everything else is added new.
 */
export const ROUTINES = ["push", "pull", "legs", "extras"] as const;
export type Routine = (typeof ROUTINES)[number];
export const ROUTINE_LABEL: Record<Routine, string> = { push: "Push", pull: "Pull", legs: "Legs", extras: "Extras" };

type Item = { name: string; group: string; equipment: string; was?: string };
export const SPLIT: Record<Routine, Item[]> = {
  push: [
    { name: "Jump Rope", group: "full_body", equipment: "other" },
    { name: "Incline Dumbbell Press", group: "chest", equipment: "dumbbell" },
    { name: "Flat Barbell Bench Press", group: "chest", equipment: "barbell" },
    { name: "Cable Flyes", group: "chest", equipment: "cable" },
    { name: "Machine Chest Fly", group: "chest", equipment: "machine" },
    { name: "Tricep Dips", group: "arms", equipment: "bodyweight" },
    { name: "Close-grip Bench Press", group: "arms", equipment: "barbell" },
    { name: "Overhead Cable Tricep Extension", group: "arms", equipment: "cable" },
    { name: "Skull Crushers", group: "arms", equipment: "barbell" },
    { name: "Tricep Pushdowns", group: "arms", equipment: "cable" },
    { name: "Cable Lateral Raises", group: "shoulders", equipment: "cable", was: "Cable lateral raise" },
  ],
  pull: [
    { name: "Pull-ups", group: "back", equipment: "bodyweight", was: "Pull-up" },
    { name: "V-grip Lat Pulldowns", group: "back", equipment: "cable" },
    { name: "Wide-grip Lat Pulldowns", group: "back", equipment: "cable" },
    { name: "Barbell Bent-over Rows", group: "back", equipment: "barbell", was: "Barbell row" },
    { name: "Machine Rows", group: "back", equipment: "machine" },
    { name: "Straight-arm Pulldowns", group: "back", equipment: "cable", was: "Straight-arm pulldown" },
    { name: "Cable Curls", group: "arms", equipment: "cable" },
    { name: "Incline Dumbbell Curls", group: "arms", equipment: "dumbbell" },
    { name: "Cable Hammer Curls", group: "arms", equipment: "cable" },
    { name: "Single-arm Rear Delt Fly", group: "shoulders", equipment: "cable" },
    { name: "Face Pulls", group: "shoulders", equipment: "cable", was: "Face pull" },
  ],
  legs: [
    { name: "Barbell Squats", group: "legs", equipment: "barbell", was: "Barbell squat" },
    { name: "Walking Lunges", group: "legs", equipment: "dumbbell", was: "Walking lunge" },
    { name: "Bulgarian Split Squats", group: "legs", equipment: "dumbbell", was: "Bulgarian split squat" },
    { name: "Pendulum Squats", group: "legs", equipment: "machine" },
    { name: "Romanian Deadlifts", group: "legs", equipment: "barbell", was: "Romanian deadlift" },
    { name: "Leg Extensions", group: "legs", equipment: "machine", was: "Leg extension" },
    { name: "Leg Curls", group: "legs", equipment: "machine", was: "Lying leg curl" },
    { name: "Calf Raises", group: "legs", equipment: "machine", was: "Standing calf raise" },
    { name: "Front Delt Raises", group: "shoulders", equipment: "dumbbell", was: "Front raise" },
  ],
  extras: [
    { name: "Kettlebell Deficit Deadlifts", group: "back", equipment: "kettlebell" },
    { name: "Kettlebell Swings", group: "full_body", equipment: "kettlebell" },
    { name: "Kettlebell Clean and Press", group: "full_body", equipment: "kettlebell" },
    { name: "Tibialis Raises", group: "legs", equipment: "bodyweight" },
    { name: "Wrist Curls", group: "arms", equipment: "dumbbell" },
    { name: "Reverse Wrist Curls", group: "arms", equipment: "dumbbell" },
    { name: "Push-ups", group: "chest", equipment: "bodyweight" },
    { name: "Pistol Squats", group: "legs", equipment: "bodyweight" },
  ],
};

/** Library name → where it sits: routine and position (100s per routine, in your order). */
export function splitPlan() {
  return ROUTINES.flatMap((r, ri) => SPLIT[r].map((it, i) => ({ ...it, routine: r, libName: it.was ?? it.name, position: (ri + 1) * 100 + i })));
}
