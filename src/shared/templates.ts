import type { Exercise } from "./types.ts";

const ex = (name: string, sets: number, reps: number): Exercise => ({
  name,
  sets: Array.from({ length: sets }, () => ({ kg: 0, reps, done: false })),
});

/** What the plan says about an exercise, found by its name. */
export type Guide = {
  part: string;
  muscles: string;
  plan: string;
  /** Held for seconds instead of counted. */
  timed?: boolean;
  /** Each side separately. */
  sides?: boolean;
  /** Only with one's own weight, so there are no kilograms. */
  own?: boolean;
};
export const guides: Record<string, Guide> = {
  "Goblet Squat": { part: "Kojos", plan: "3 × 10", muscles: "keturgalviai, sėdmenys, korpusas" },
  "Dumbbell Floor Press": { part: "Krūtinė", plan: "3 × 10", muscles: "krūtinė, tricepsas, pečiai" },
  "One-Arm Dumbbell Row": { part: "Nugara", plan: "3 × 10 kiekvienai rankai", muscles: "platieji, viršutinė nugara, bicepsas", sides: true },
  "Dumbbell Shoulder Press": { part: "Pečiai", plan: "3 × 10", muscles: "pečiai, tricepsas" },
  "Dumbbell Lateral Raise": { part: "Pečiai", plan: "2 × 12", muscles: "šoniniai pečiai" },
  "Dumbbell Bicep Curl": { part: "Rankos", plan: "2 × 12", muscles: "bicepsas, dilbiai" },
  "Dumbbell Skull Crushers": { part: "Rankos", plan: "2 × 10–12", muscles: "tricepsas" },
  "Front Plank": { part: "Korpusas", plan: "2 × 30 s", muscles: "korpusas, apatinė nugara", timed: true, own: true },
  "Reverse Lunges": { part: "Kojos", plan: "3 × 8 kiekvienai kojai", muscles: "sėdmenys, keturgalviai, pusiausvyra", sides: true },
  "Romanian Deadlift": { part: "Kojos", plan: "3 × 10", muscles: "užpakalinė šlaunų dalis, sėdmenys, apatinė nugara" },
  "Push-Ups": { part: "Krūtinė", plan: "3 serijos", muscles: "krūtinė, tricepsas, korpusas", own: true },
  "Bent-Over Dumbbell Row": { part: "Nugara", plan: "3 × 10", muscles: "platieji, viršutinė nugara, bicepsas" },
  "Dumbbell Front Raise": { part: "Pečiai", plan: "2 × 12", muscles: "priekiniai pečiai" },
  "Dumbbell Hammer Curl": { part: "Rankos", plan: "2 × 12", muscles: "bicepsas, dilbiai" },
  "Close-Grip Dumbbell Floor Press": { part: "Rankos", plan: "2 × 10–12", muscles: "tricepsas, krūtinė" },
  "Dumbbell Around the World": { part: "Pečiai", plan: "2 × 10", muscles: "pečiai, viršutinė nugara" },
  "Hammer Curl to Overhead Press": { part: "Rankos ir pečiai", plan: "2 × 10", muscles: "bicepsas, dilbiai, pečiai" },
  "Dumbbell Tricep Kickback": { part: "Rankos", plan: "2 × 10", muscles: "tricepsas" },
  "Overhead Tricep Extension": { part: "Rankos", plan: "2 × 10", muscles: "tricepsas" },
  "Side Plank": { part: "Korpusas", plan: "2 × 20 s kiekvienai pusei", muscles: "šoninis presas, korpusas", timed: true, sides: true, own: true },
};

/** These take turns. */
export const PLAN = ["Treniruotė A", "Treniruotė B"];
/** `done` are the names of finished workouts, newest first. */
export const nextInPlan = (done: string[]) => PLAN[(PLAN.indexOf(done.find((n) => PLAN.includes(n)) ?? "") + 1) % PLAN.length];

/** Starting points only. After the first time, a workout is copied from the last one with the same name. */
export const templates: Record<string, Exercise[]> = {
  "Treniruotė A": [
    ex("Goblet Squat", 3, 10),
    ex("Dumbbell Floor Press", 3, 10),
    ex("One-Arm Dumbbell Row", 3, 10),
    ex("Dumbbell Shoulder Press", 3, 10),
    ex("Dumbbell Lateral Raise", 2, 12),
    ex("Dumbbell Bicep Curl", 2, 12),
    ex("Dumbbell Skull Crushers", 2, 10),
    ex("Front Plank", 2, 30),
  ],
  "Treniruotė B": [
    ex("Reverse Lunges", 3, 8),
    ex("Romanian Deadlift", 3, 10),
    ex("Push-Ups", 3, 10),
    ex("Bent-Over Dumbbell Row", 3, 10),
    ex("Dumbbell Front Raise", 2, 12),
    ex("Dumbbell Hammer Curl", 2, 12),
    ex("Close-Grip Dumbbell Floor Press", 2, 10),
    ex("Side Plank", 2, 20),
  ],
  "Krūtinė ir pečiai": [ex("Spaudimas gulint", 3, 8), ex("Spaudimas virš galvos", 3, 8), ex("Tricepsas", 3, 10)],
  "Nugara ir bicepsas": [ex("Vertikali trauka", 3, 10), ex("Horizontali trauka", 3, 10), ex("Bicepsas", 3, 10)],
  Kojos: [ex("Pritūpimai", 3, 8), ex("Rumuniška trauka", 3, 8), ex("Įtūpstai", 3, 10)],
  "Namuose be įrangos": [ex("Atsispaudimai", 3, 10), ex("Pritūpimai be svorio", 3, 15), ex("Dubens kėlimas", 3, 15)],
};
