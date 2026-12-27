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
  /** This week. */
  weightLogged: boolean;
  tasks: Task[];
  /** When my phone last sent steps by itself. */
  syncedAt: number | null;
};

export type Task = { id: string; name: string; daily: boolean; done: boolean };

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
export type ProgressData = { lifts: LiftProgress[] };

export type StepDays = Record<string, number>;
export type StepPerson = { name: string; goal: number; days: StepDays };
/** `first` is the oldest day either person has. */
export type StepHistory = { me: StepPerson; partner: StepPerson | null; first: string | null };

export type Measure = "kg" | "waist" | "hips";
export type BodyEntry = { date: string } & Record<Measure, number | null>;
export type BodyPerson = { name: string; tracking: boolean; entries: BodyEntry[] };
export type BodyData = { me: BodyPerson; partner: BodyPerson | null };
