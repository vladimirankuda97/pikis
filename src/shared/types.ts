import type { Category } from "./food.ts";

export type SetEntry = { kg: number; reps: number; done: boolean };
export type Exercise = { name: string; sets: SetEntry[] };
export const INTENSITIES = ["light", "moderate", "hard"] as const;
export type Intensity = (typeof INTENSITIES)[number];
export type Effort = { minutes: number | null; intensity: Intensity | null };
export type Workout = Effort & { id: string; date: string; name: string; exercises: Exercise[]; finished: boolean; startedAt: number | null };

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
  /** Not due today, listed only while editing. */
  laterTasks: Task[];
  /** What I asked the partner to do. */
  given: { id: string; name: string; every: number; done: boolean }[];
  /** When my phone last sent steps by itself. */
  syncedAt: number | null;
};

export const PARTS = ["", "morning", "day", "evening"] as const;
export type DayPart = (typeof PARTS)[number];
export type Task = {
  id: string;
  name: string;
  /** Days between, counted from the last time. 0 is once. */
  every: number;
  part: DayPart;
  /** Also ticked by a workout finished in the app. */
  gym: boolean;
  /** Moved to this day. */
  notBefore: string | null;
  /** The partner asked for it. */
  asked: boolean;
  done: boolean;
};

export type SyncState = { connected: boolean; lastAt: number | null };

export type Goals = {
  steps: number;
  workouts: number;
  weightMode: "lose" | "keep" | "none";
  /** A weight to reach by a date, only when losing. Both or neither. */
  targetKg: number | null;
  targetDate: string | null;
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

/** Seen from the person who is looking. */
export type EventWho = "me" | "partner" | "both";
/** Decides the icon. */
export type EventKind = "" | "birthday" | "fun" | "work";
export type CalendarEvent = {
  id: string;
  title: string;
  date: string;
  /** Last day, when it's more than one. */
  endDate: string | null;
  /** "18:30", or null for the whole day. */
  time: string | null;
  repeat: "none" | "week" | "month" | "year";
  note: string;
  who: EventWho;
  kind: EventKind;
};
export type CalendarData = { events: CalendarEvent[]; partner: string | null };

export type ReceiptItem = { name: string; category: Category; cents: number };
export type Receipt = { id: string; date: string; shop: string; items: ReceiptItem[] };
/** What Claude read from a photo, before the person has checked it. */
export type ReceiptDraft = { date: string | null; shop: string; total: number | null; items: ReceiptItem[] };
/** Money is in cents. */
export type FoodData = { budget: number; receipts: Receipt[]; aiReady: boolean };

export type Profile = { height: number; born: number; sex: "m" | "f" };
/** Grams. Null when only the calories are known. */
export type Macros = { protein: number; carbs: number; fat: number; fiber: number };
/** Drinks are counted in grams too: a millilitre is close enough. */
export type NewMeal = { name: string; grams: number | null; kcal: number; macros: Macros | null };
export const SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealSlot = (typeof SLOTS)[number];
export const SLOT_NAMES: Record<MealSlot, string> = { breakfast: "Pusryčiai", lunch: "Pietūs", dinner: "Vakarienė", snack: "Užkandis" };
/** What a meal eaten at this hour is called, until someone says otherwise. */
export const slotAt = (hour: number): MealSlot => (hour < 12 ? "breakfast" : hour < 17 ? "lunch" : "dinner");
export type Meal = NewMeal & { id: string; slot: MealSlot };
export type CaloriePerson = {
  name: string;
  /** Only sent to its owner. */
  profile: Profile | null;
  hasWeight: boolean;
  /** Rough daily intake that fits the weight goal. */
  guide: number | null;
  /** Daily grams that fit the guide. */
  goals: Macros | null;
  /** The way to the target weight, when there is one. */
  plan: Plan | null;
  days: { date: string; burned: number | null; meals: Meal[] }[];
};
/**
 * `eat` is the daily intake that fits the target (it is also the guide). When eating less than that would be too little,
 * `burn` is what has to be burned on top of a usual day, and `steps` how many extra steps that is.
 */
export type Plan = { target: number; date: string; kg: number; left: number; days: number; perWeek: number; eat: number; burn: number; steps: number; state: "on" | "reached" | "over" };
export type CalorieData = { me: CaloriePerson; partner: CaloriePerson | null; often: NewMeal[]; aiReady: boolean };
/** `high` is the most it could realistically be. The grams and macros belong to `kcal`. */
/** A meal Claude suggests for what's left of the day; `items` can be saved as they are. */
/** `steps` is a short recipe, `minutes` how long it takes. */
export type Suggestion = { name: string; why: string; kcal: number; macros: Macros; items: NewMeal[]; minutes: number; steps: string[] };
export type MealDraft = { items: { name: string; grams: number | null; kcal: number; high: number; macros: Macros }[] };
/** `eaten` is null on days without meals written down. */
export type CalorieDay = { date: string; eaten: number | null; burned: number | null; macros: Macros | null };
export type CalorieHistory = { me: CalorieDay[]; partner: CalorieDay[]; goals: { me: Macros | null; partner: Macros | null } };

/** One list for both people. Bought things stay crossed out for a day. */
export type ShoppingItem = { id: string; name: string; bought: boolean };
