import type { Exercise } from "./types.ts";

const ex = (name: string, sets: number, reps: number): Exercise => ({
  name,
  sets: Array.from({ length: sets }, () => ({ kg: 0, reps, done: false })),
});

/** Starting points only. After the first time, a workout is copied from the last one with the same name. */
export const templates: Record<string, Exercise[]> = {
  "Krūtinė ir pečiai": [ex("Spaudimas gulint", 3, 8), ex("Spaudimas virš galvos", 3, 8), ex("Tricepsas", 3, 10)],
  "Nugara ir bicepsas": [ex("Vertikali trauka", 3, 10), ex("Horizontali trauka", 3, 10), ex("Bicepsas", 3, 10)],
  Kojos: [ex("Pritūpimai", 3, 8), ex("Rumuniška trauka", 3, 8), ex("Įtūpstai", 3, 10)],
  "Namuose be įrangos": [ex("Atsispaudimai", 3, 10), ex("Pritūpimai be svorio", 3, 15), ex("Dubens kėlimas", 3, 15)],
};
