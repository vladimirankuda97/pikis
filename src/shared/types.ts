export type SetEntry = { kg: number; reps: number; done: boolean };
export type Exercise = { name: string; sets: SetEntry[] };
export type Workout = { id: string; date: string; name: string; exercises: Exercise[]; finished: boolean };

export type Person = {
  name: string;
  steps: number | null;
  stepsGoal: number;
  weekWorkouts: number;
  workoutsGoal: number;
  paused: boolean;
  workout: { name: string; finished: boolean } | null;
};

export type TodayData = {
  me: Person;
  partner: Person | null;
  weekSteps: number;
  weekGoal: number;
  weightTracked: boolean;
  weightLogged: boolean;
  partnerTrend: number | null;
  /** When my phone last sent steps by itself. */
  syncedAt: number | null;
};

export type SyncState = { connected: boolean; lastAt: number | null };

export type Goals = {
  steps: number;
  workouts: number;
  weightMode: "lose" | "keep" | "none";
  paused: boolean;
  weeklySteps: number;
  hasPartner: boolean;
};

export type LiftProgress = { name: string; first: number; best: number };
export type ProgressData = {
  months: { month: string; me: number | null; partner: number | null }[];
  partnerName: string | null;
  lifts: LiftProgress[];
};

export type Vault = { salt: string; iterations: number; checkIv: string; checkData: string };
export type WeightData = {
  vault: Vault | null;
  entries: { date: string; iv: string; data: string }[];
  shared: boolean;
};
