import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { addDays, START, weekStart } from "../shared/dates.ts";
import { splitGrams } from "../shared/food.ts";
import { SLOT_NAMES, SLOTS, slotAt } from "../shared/types.ts";
import type { CalorieData, CaloriePerson, Macros, Meal, MealDraft, MealSlot, NewMeal, Plan, Profile, Suggestion } from "../shared/types.ts";
import { plural } from "../shared/wins.ts";
import { showNext } from "./History.tsx";
import { api, dayText, errorText, num, parseNum, shortDay, today, useData } from "./lib.ts";
import { shrink } from "./photo.ts";
import { Bar, Card, ErrorText, Line, Loading, Page, Period, PhotoButtons, Segment, Sheet } from "./ui.tsx";

const eatenOn = (d: CaloriePerson["days"][number]) => d.meals.reduce((sum, m) => sum + m.kcal, 0);
const readKcal = (text: string) => {
  const n = parseNum(text);
  return n !== null && n <= 5000 ? Math.round(n) : null;
};

const plus = (a: Macros, b: Macros): Macros => ({ protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fiber: a.fiber + b.fiber });
const NONE: Macros = { protein: 0, carbs: 0, fat: 0, fiber: 0 };
export const shortMacros = (m: Macros) => `B ${m.protein}, A ${m.carbs}, R ${m.fat}, S ${m.fiber} g`;

export const AIMS: { id: keyof Macros; name: string; how: string }[] = [
  { id: "protein", name: "Baltymai", how: "bent" },
  { id: "carbs", name: "Angliavandeniai", how: "apie" },
  { id: "fat", name: "Riebalai", how: "iki" },
  { id: "fiber", name: "Skaidulos", how: "bent" },
];
const MacroRow = ({ of, goals }: { of: Macros; goals?: Macros | null }) => (
  <div className="macros">
    {AIMS.map(({ id, name, how }) => (
      <div key={name}>
        <span className="soft">{name}</span>
        <strong>
          {num(of[id], 0)} <small>g</small>
        </strong>
        {goals && (
          <span className="soft">
            {how} {goals[id]}
          </span>
        )}
      </div>
    ))}
  </div>
);

const readGrams = (text: string) => {
  const n = parseNum(text);
  return n !== null && n >= 1 && n <= 5000 ? Math.round(n) : null;
};

/** `grams`, `mid`, `high` and `macros` are Claude's own guess. `weight` and `kcal` are what's in the boxes. */
type Guess = { name: string; grams: number | null; weight: string; kcal: string; mid: number; high: number; macros: Macros };
/** A bigger or smaller portion has more or less of everything. */
function resize(m: Macros, from: number, to: number): Macros {
  const part = (grams: number) => Math.round(from ? (grams * to) / from : grams);
  return { protein: part(m.protein), carbs: part(m.carbs), fat: part(m.fat), fiber: part(m.fiber) };
}
/** How much bigger or smaller than the guess, by the typed grams. */
const portion = (g: Guess) => (g.grams ? (readGrams(g.weight) ?? g.grams) / g.grams : 1);
const guessed = (g: Guess, which: "mid" | "high") => Math.round(g[which] * portion(g));
const sized = (g: Guess) => resize(g.macros, g.mid, readKcal(g.kcal) ?? g.mid);

const Amount = ({ label, unit, value, onChange }: { label: string; unit: string; value: string; onChange: (v: string) => void }) => (
  <span className="amount">
    <input className="input" aria-label={label} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} onFocus={(e) => e.target.select()} />
    <span aria-hidden="true">{unit}</span>
  </span>
);

const slotNow = () => slotAt(new Date().getHours());
const SlotPick = ({ value, onPick }: { value: MealSlot; onPick: (s: MealSlot) => void }) => (
  <select className="input" aria-label="Valgis" value={value} onChange={(e) => onPick(e.target.value as MealSlot)}>
    {SLOTS.map((s) => (
      <option key={s} value={s}>
        {SLOT_NAMES[s]}
      </option>
    ))}
  </select>
);

/** Corrects how much was eaten. Calories follow the grams, and macros follow the calories. */
function EditMeal({ meal, onClose, onSaved }: { meal: Meal; onClose: () => void; onSaved: () => Promise<void> }) {
  // Older meals have the amount inside their name.
  const old = splitGrams(meal.name);
  const from = meal.grams ?? old.grams;
  const [name, setName] = useState(meal.grams === null ? old.name : meal.name);
  const [weight, setWeight] = useState(from ? String(from) : "");
  const [kcal, setKcal] = useState(String(meal.kcal));
  const [slot, setSlot] = useState(meal.slot);
  const [error, setError] = useState("");
  const now = readKcal(kcal);
  const macros = meal.macros && resize(meal.macros, meal.kcal, now ?? meal.kcal);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Įrašyk, ką valgei.");
    if (weight.trim() && readGrams(weight) === null) return setError("Patikrink gramus.");
    if (now === null) return setError("Patikrink kalorijas.");
    try {
      await api(`/meals/${meal.id}`, "PUT", { name: name.trim(), grams: readGrams(weight), kcal: now, macros, slot });
      await onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <Sheet title="Keisti valgį" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <input className="input" aria-label="Pavadinimas" maxLength={500} value={name} onChange={(e) => setName(e.target.value)} />
        <SlotPick value={slot} onPick={setSlot} />
        <div className="two">
          <Amount
            label="Gramai"
            unit="g"
            value={weight}
            onChange={(w) => {
              setWeight(w);
              const n = readGrams(w);
              if (from && n !== null) setKcal(String(Math.min(5000, Math.round((meal.kcal * n) / from))));
            }}
          />
          <Amount label="Kalorijos" unit="kcal" value={kcal} onChange={setKcal} />
        </div>
        {macros && <MacroRow of={macros} />}
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="btn dark">
          Išsaugoti
        </button>
      </form>
    </Sheet>
  );
}

function ProfileForm({ profile, partner, onSaved }: { profile: Profile | null; partner: string | null; onSaved: () => Promise<void> }) {
  const [height, setHeight] = useState(profile ? String(profile.height) : "");
  const [born, setBorn] = useState(profile ? String(profile.born) : "");
  const [sex, setSex] = useState<Profile["sex"] | "">(profile?.sex ?? "");
  const [error, setError] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const h = parseNum(height);
    const b = parseNum(born);
    if (h === null || h < 130 || h > 220) return setError("Įrašyk ūgį centimetrais, pvz., 175.");
    if (b === null || b < 1920 || b > new Date().getFullYear() - 18) return setError("Įrašyk gimimo metus, pvz., 1997.");
    if (!sex) return setError("Pasirink, pagal kurią formulę skaičiuoti.");
    try {
      await api("/profile", "PUT", { height: Math.round(h), born: b, sex });
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <Card>
      <h2>Kiek sudegini per dieną?</h2>
      <p className="soft">Apytiksliai apskaičiuosiu pagal ūgį, amžių, svorį, žingsnius ir treniruotes.{partner && ` ${partner} matys tavo valgius ir kalorijas, bet ne šiuos duomenis.`}</p>
      <form className="stack" onSubmit={save}>
        <div className="two">
          <label>
            Ūgis, cm
            <input className="input" inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value)} />
          </label>
          <label>
            Gimimo metai
            <input className="input" inputMode="numeric" value={born} onChange={(e) => setBorn(e.target.value)} />
          </label>
        </div>
        <Segment
          label="Formulė"
          value={sex}
          options={[
            ["f", "Moteris"],
            ["m", "Vyras"],
          ]}
          onPick={setSex}
        />
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="btn dark">
          Išsaugoti
        </button>
      </form>
    </Card>
  );
}

/** Remembers whether this person prefers the higher guess. */
const CAREFUL = "pikis-atsargiai";

/** What was typed about a meal, kept until it's saved, in case the phone closes the app while a photo is taken. */
const DRAFT = "pikis-valgis";
const draftAtFirst = () => {
  try {
    return sessionStorage.getItem(DRAFT) ?? "";
  } catch {
    return "";
  }
};

function AddMeal({ day, data, onSaved }: { day: string; data: CalorieData; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(draftAtFirst);
  useEffect(() => {
    try {
      if (name) sessionStorage.setItem(DRAFT, name);
      else sessionStorage.removeItem(DRAFT);
    } catch {
      // Only a convenience.
    }
  }, [name]);
  const [kcal, setKcal] = useState("");
  const [guess, setGuess] = useState<Guess[] | null>(null);
  /** The photo of this meal, kept for estimating again after a correction. */
  const [shot, setShot] = useState<string | null>(null);
  /** Follows the clock until it's picked by hand. */
  const [slot, setSlot] = useState<MealSlot | null>(null);
  const label = slot ?? slotNow();
  const [careful, setCareful] = useState(() => localStorage.getItem(CAREFUL) === "1");
  const [exact, setExact] = useState(!data.aiReady);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const attempt = async (work: () => Promise<void>) => {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const store = (items: NewMeal[]) =>
    attempt(async () => {
      await api("/meals", "POST", { date: day, items, slot: label });
      await onSaved();
      setName("");
      setKcal("");
      setGuess(null);
      setShot(null);
      setSlot(null);
    });
  const estimate = (photo: string | null, text = name) =>
    attempt(async () => {
      const r = await api<MealDraft>("/meals/estimate", "POST", { text, photo });
      setShot(photo);
      setGuess(r.items.map((i) => ({ name: i.name, grams: i.grams, weight: i.grams ? String(i.grams) : "", kcal: String(careful ? i.high : i.kcal), mid: i.kcal, high: i.high, macros: i.macros })));
    });
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Įrašyk, ką valgei.");
    if (kcal.trim()) {
      const n = readKcal(kcal);
      return n === null ? setError("Įrašyk kalorijas skaičiumi, pvz., 350.") : void store([{ name, grams: null, kcal: n, macros: null }]);
    }
    if (!data.aiReady) return setError("Įrašyk ir kalorijas. Kol Claude neprijungtas, pats jų neapskaičiuosiu.");
    void estimate(null);
  };
  const photo = ([file]: File[]) => void shrink(file, 1400).then(estimate, () => setError("Šios nuotraukos atidaryti nepavyko."));

  if (guess) {
    const sum = guess.reduce((s, g) => s + (readKcal(g.kcal) ?? 0), 0);
    return (
      <Card>
        <div className="row">
          <h2>Ar panašu?</h2>
          <SlotPick value={label} onPick={setSlot} />
        </div>
        <p className="soft">Claude spėja iš akies. Pakeitus gramus, kalorijos persiskaičiuoja. Jei suklydo dėl maisto, pataisyk pavadinimą ir spausk Perskaičiuoti.</p>
        <Segment
          label="Koks spėjimas"
          value={careful ? "high" : "mid"}
          options={[
            ["mid", `Vidutiniškai ${num(guess.reduce((s, g) => s + guessed(g, "mid"), 0))}`],
            ["high", `Su atsarga ${num(guess.reduce((s, g) => s + guessed(g, "high"), 0))}`],
          ]}
          onPick={(v) => {
            localStorage.setItem(CAREFUL, v === "high" ? "1" : "");
            setCareful(v === "high");
            setGuess(guess.map((g) => ({ ...g, kcal: String(guessed(g, v)) })));
          }}
        />
        {guess.map((g, i) => {
          const set = (part: Partial<Guess>) => setGuess(guess.map((x, j) => (j === i ? { ...x, ...part } : x)));
          return (
            <div key={i} className="guess">
              <textarea className="input" rows={1} aria-label={`${i + 1} patiekalas`} maxLength={80} value={g.name} onChange={(e) => set({ name: e.target.value })} />
              <Amount
                label={`${i + 1} gramai`}
                unit="g"
                value={g.weight}
                onChange={(weight) => set({ weight, kcal: g.grams && readGrams(weight) !== null ? String(guessed({ ...g, weight }, careful ? "high" : "mid")) : g.kcal })}
              />
              <Amount label={`${i + 1} kalorijos`} unit="kcal" value={g.kcal} onChange={(k) => set({ kcal: k })} />
              <span className="soft">{shortMacros(sized(g))}</span>
            </div>
          );
        })}
        <div className="row">
          <span className="soft">Išvalyk pavadinimą, jei to nevalgei.</span>
          <strong className="big">{num(sum)} kcal</strong>
        </div>
        <MacroRow of={guess.filter((g) => g.name.trim()).map(sized).reduce(plus, NONE)} />
        <button
          type="button"
          className="btn"
          disabled={busy || !guess.some((g) => g.name.trim())}
          onClick={() =>
            void estimate(
              shot,
              guess
                .filter((g) => g.name.trim())
                .map((g) => `${g.name.trim()}${readGrams(g.weight) ? `, ${readGrams(g.weight)} g` : ""}`)
                .join("; ")
                .slice(0, 500),
            )
          }
        >
          {busy ? "Skaičiuoju…" : "Perskaičiuoti"}
        </button>
        <ErrorText>{error}</ErrorText>
        <div className="two">
          <button type="button" className="btn" onClick={() => (setGuess(null), setShot(null), setError(""))}>
            Atšaukti
          </button>
          <button
            type="button"
            className="btn dark"
            disabled={busy}
            onClick={() => {
              const items = guess.filter((g) => g.name.trim()).map((g) => ({ name: g.name.trim(), grams: readGrams(g.weight), kcal: readKcal(g.kcal), macros: sized(g) }));
              if (!items.length || items.some((g) => g.kcal === null)) return setError("Patikrink kalorijų skaičius.");
              void store(items as NewMeal[]);
            }}
          >
            Išsaugoti
          </button>
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <div className="row">
        <h2>Ką valgei?</h2>
        <SlotPick value={label} onPick={setSlot} />
      </div>
      <form className="stack" onSubmit={add}>
        <textarea className="input" aria-label="Ką valgei" rows={3} placeholder="Pvz., 200 g vištienos, 150 g ryžių, šaukštas aliejaus. Kuo tiksliau, tuo geriau." maxLength={500} value={name} onChange={(e) => setName(e.target.value)} />
        {exact && (
          <label>
            Kalorijos
            <input className="input" placeholder="kcal" inputMode="numeric" autoFocus={data.aiReady} value={kcal} onChange={(e) => setKcal(e.target.value)} />
          </label>
        )}
        <div className="inline photo">
          <PhotoButtons take={<Line name="photo" />} disabled={busy || !data.aiReady} onFiles={photo} />
          <button type="submit" className="btn dark" disabled={busy}>
            {busy ? "Palauk…" : data.aiReady && !kcal.trim() ? "Apskaičiuoti" : "Pridėti"}
          </button>
        </div>
        <ErrorText>{error}</ErrorText>
      </form>
      {!data.aiReady && <p className="soft">Kai bus prijungtas Claude, kalorijas apskaičiuosiu iš nuotraukos arba kelių žodžių.</p>}
      {data.often.length > 0 && (
        <>
          <div className="chips">
            {data.often.slice(0, 4).map((m) => (
              <button key={`${m.name} ${m.kcal}`} type="button" className="btn" disabled={busy} onClick={() => void store([m])}>
                + {m.name} <span className="soft">{num(m.kcal)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {!exact && (
        <button type="button" className="link" onClick={() => setExact(true)}>
          Žinau kalorijas
        </button>
      )}
    </Card>
  );
}

/** How to reach the target weight in time, recounted every day. */
function PlanText({ plan: p, mine }: { plan: Plan; mine?: boolean }) {
  const you = (me: string, them: string) => (mine ? me : them);
  if (p.state === "reached") return <p className="plan">Tikslas pasiektas – {num(p.target)} kg! Pikis didžiuojasi.{mine && " Tiksluose gali nusistatyti naują."}</p>;
  if (p.state === "over") return <p className="plan">Data ({shortDay(p.date)}) jau praėjo, iki {num(p.target)} kg liko {num(p.left)} kg.{mine && " Tiksluose nusistatyk naują datą."}</p>;
  return (
    <div className="plan">
      <div className="row">
        <strong>Iki {num(p.target)} kg</strong>
        <span className="soft">
          liko {num(p.left)} kg per {p.days} {plural(p.days, "dieną", "dienas", "dienų")}
        </span>
      </div>
      <p>
        {you("Valgyk", "Valgyti")} apie <strong>{num(p.eat)} kcal</strong> per dieną
        {p.burn > 0 ? (
          <>
            {" "}
            ir {you("sudegink", "sudeginti")} dar apie <strong>{num(p.burn)} kcal</strong>: tai maždaug {num(p.steps)} žingsnių daugiau nei įprastai.
          </>
        ) : (
          "."
        )}
      </p>
      <p className="soft">
        Tempas – {num(p.perWeek)} kg per savaitę.
        {p.perWeek > 1 && " Greitas tempas! Pirmą savaitę padeda vandens netekimas, vėliau gali prireikti daugiau laiko – tai visai normalu."}
      </p>
    </div>
  );
}

/** "Įrašyti į …" */
const INTO: Record<MealSlot, string> = { breakfast: "pusryčius", lunch: "pietus", dinner: "vakarienę", snack: "užkandį" };
/** The most of the day's calories one meal gets. */
const SHARE: Record<MealSlot, number> = { breakfast: 0.3, lunch: 0.38, dinner: 0.45, snack: 0.12 };

/** What's left of today for one meal: its fair share, or less when less is left. */
function budgetFor(person: CaloriePerson, day: string, slot: MealSlot) {
  const d = person.days.find((x) => x.date === day);
  if (!d || person.guide === null || !person.goals) return null;
  const left = person.guide - eatenOn(d);
  const had = d.meals.flatMap((m) => m.macros ?? []).reduce(plus, NONE);
  const kcal = Math.round(Math.min(left, person.guide * SHARE[slot]));
  const part = left > 0 ? Math.min(1, kcal / left) : 0;
  const rest = (id: keyof Macros, max: number) => Math.min(max, Math.max(0, Math.round((person.goals![id] - had[id]) * part)));
  return { left: Math.round(left), kcal, protein: rest("protein", 300), carbs: rest("carbs", 500), fat: rest("fat", 200), fiber: rest("fiber", 100) };
}

/** Three meals that fit what's left of today, each one a tap away from the log. */
function Suggest({ data, day, onSaved }: { data: CalorieData; day: string; onSaved: () => Promise<void> }) {
  const [slot, setSlot] = useState<MealSlot>(slotNow);
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [wish, setWish] = useState("");
  const [open, setOpen] = useState<Suggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const b = budgetFor(data.me, day, slot);
  if (day !== today() || !b) return null;
  const pick = (s: MealSlot) => (setSlot(s), setList(null), setError(""));
  const ask = async () => {
    setBusy(true);
    setError("");
    try {
      const { left: _, ...budget } = b;
      setList(await api<Suggestion[]>("/meals/suggest", "POST", { date: day, slot, wish, ...budget }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async (s: Suggestion) => {
    setBusy(true);
    setError("");
    try {
      await api("/meals", "POST", { date: day, items: s.items, slot });
      setOpen(null);
      setList(null);
      await onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="row">
        <h2>Ką valgyti?</h2>
        <SlotPick value={slot} onPick={pick} />
      </div>
      {b.kcal < 80 ? (
        <p className="soft">Šiandienos kalorijos jau beveik išnaudotos. Jei išalkai – daržovės, arbata ar vanduo.</p>
      ) : (
        <>
          <p className="soft">
            Liko apie {num(Math.max(0, b.left))} kcal. {SLOT_NAMES[slot]}: iki {num(b.kcal)} kcal, bent {b.protein} g baltymų.
          </p>
          <input className="input" aria-label="Ko norisi" placeholder="Ko norisi? Pvz., su vištiena, be varškės" maxLength={200} value={wish} onChange={(e) => setWish(e.target.value)} />
          {list?.map((s) => (
            <button key={s.name} type="button" className="suggestion" onClick={() => setOpen(s)}>
              <span className="row">
                <strong>{s.name}</strong>
                <strong>{num(s.kcal)} kcal</strong>
              </span>
              <span className="soft">{shortMacros(s.macros)}</span>
              <span className="soft">
                {s.why}
                {s.minutes > 0 && ` · ${s.minutes} min.`}
              </span>
            </button>
          ))}
          <button type="button" className="btn" disabled={busy || !data.aiReady} onClick={() => void ask()}>
            {busy && !open ? "Galvoju…" : list ? "Kiti pasiūlymai" : "Pasiūlyk 3 patiekalus"}
          </button>
        </>
      )}
      <ErrorText>{error}</ErrorText>
      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)}>
          <p className="soft">{open.why}</p>
          {open.items.map((i) => (
            <div className="line" key={i.name}>
              <span>
                {i.name}
                {i.grams !== null && `, ${num(i.grams)} g`}
                {i.macros && <span className="soft under">{shortMacros(i.macros)}</span>}
              </span>
              <strong>{num(i.kcal)}</strong>
            </div>
          ))}
          <div className="row">
            <span className="soft">Iš viso</span>
            <strong className="big">{num(open.kcal)} kcal</strong>
          </div>
          <MacroRow of={open.macros} />
          {open.steps.length > 0 && (
            <>
              <h3>Kaip pasigaminti{open.minutes > 0 && ` (${open.minutes} min.)`}</h3>
              <ol className="recipe">
                {open.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </>
          )}
          <button type="button" className="btn dark" disabled={busy} onClick={() => void save(open)}>
            {busy ? "Įrašau…" : `Suvalgiau – įrašyti į ${INTO[slot]}`}
          </button>
          <ErrorText>{error}</ErrorText>
        </Sheet>
      )}
    </Card>
  );
}

/** What one person ate and burned on a day. */
function Summary({ person, day, mine }: { person: CaloriePerson; day: string; mine?: boolean }) {
  const d = person.days.find((x) => x.date === day)!;
  const eaten = eatenOn(d);
  const known = d.meals.flatMap((m) => m.macros ?? []);
  const missing = d.meals.length - known.length;
  return (
    <>
      <div className="row end">
        <div>
          <div className="soft">Suvalgyta</div>
          <strong className="money">
            {num(eaten)} <small>kcal</small>
          </strong>
        </div>
        <div className="soft right">
          {person.guide !== null && (
            <div>
              Tikslas apie <strong>{num(person.guide)}</strong>
            </div>
          )}
          {d.burned !== null && (
            <div>
              {day === today() ? "Sudeginsi" : "Sudeginta"} bent <strong>{num(d.burned)}</strong>
            </div>
          )}
        </div>
      </div>
      {person.guide !== null && <Bar value={eaten} max={person.guide} color={mine ? "var(--me)" : "var(--you)"} label="Suvalgyta dalis nuo tikslo" />}
      {(known.length > 0 || person.goals) && <MacroRow of={known.reduce(plus, NONE)} goals={person.goals} />}
      {known.length > 0 && missing > 0 && <p className="soft">Be {missing} {plural(missing, "valgio", "valgių", "valgių")}, kur įrašytos tik kalorijos.</p>}
    </>
  );
}
const MealText = ({ meal: m }: { meal: Meal }) => (
  <>
    {m.name}
    {m.grams !== null && `, ${num(m.grams)} g`}
    {m.macros && <span className="soft">{shortMacros(m.macros)}</span>}
  </>
);

/** With onChange the meals are mine. */
function Meals({ person, day, aiReady, onChange }: { person: CaloriePerson; day: string; aiReady: boolean; onChange?: () => Promise<void> }) {
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<Meal | null>(null);
  const [error, setError] = useState("");
  const { meals } = person.days.find((x) => x.date === day)!;
  const attempt = async (work: () => Promise<unknown>) => {
    setError("");
    try {
      await work();
      await onChange?.();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const fill = (m: Meal) => {
    setBusy(m.id);
    void attempt(async () => {
      const { items } = await api<MealDraft>("/meals/estimate", "POST", { text: `${m.name.slice(0, 460)}${m.grams ? `, ${m.grams} g` : ""}, ${m.kcal} kcal`, photo: null });
      const sum = items.map((i) => i.macros).reduce(plus, NONE);
      // The calories already written down stay, and the macros follow them.
      await api(`/meals/${m.id}`, "PUT", { macros: resize(sum, items.reduce((s, i) => s + i.kcal, 0), m.kcal) });
    });
  };
  return (
    <>
      {SLOTS.filter((s) => meals.some((m) => m.slot === s)).map((s) => {
        const here = meals.filter((m) => m.slot === s);
        return (
          <details key={s} className="slot-group" open>
            <summary className="slot-head">
              <h3>{SLOT_NAMES[s]}</h3>
              <span className="soft">{num(here.reduce((sum, m) => sum + m.kcal, 0))} kcal</span>
            </summary>
      {here.map((m) => (
        <div key={m.id} className="line meal">
          <span className="grow">
            {onChange ? (
              <button type="button" className="open" aria-label={`Keisti: ${m.name}`} onClick={() => setEditing(m)}>
                <MealText meal={m} />
              </button>
            ) : (
              <MealText meal={m} />
            )}
            {!m.macros && onChange && aiReady && (
              <button type="button" className="link" disabled={busy !== ""} aria-label={`Apskaičiuoti maistines medžiagas: ${m.name}`} onClick={() => fill(m)}>
                {busy === m.id ? "Skaičiuoju…" : "Apskaičiuoti maistines medžiagas"}
              </button>
            )}
          </span>
          <strong>{num(m.kcal)}</strong>
          {onChange && (
            <button type="button" className="link remove" aria-label={`Šalinti: ${m.name}`} onClick={() => void attempt(() => api(`/meals/${m.id}`, "DELETE"))}>
              <Line name="close" />
            </button>
          )}
        </div>
      ))}
          </details>
        );
      })}
      {editing && onChange && <EditMeal key={editing.id} meal={editing} onClose={() => setEditing(null)} onSaved={onChange} />}
      {meals.length === 0 && <p className="soft">Dar nieko neįrašyta.</p>}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

const dayName = (day: string) => (day === today() ? "Šiandien" : day === addDays(today(), -1) ? "Vakar" : dayText(day));

export function CaloriesScreen({ top }: { top: ReactNode }) {
  const now = today();
  const [day, setDay] = useState(now);
  const { data, error, reload } = useData<CalorieData>(`/calories?week=${weekStart(day)}&today=${now}`, 30);
  const [editing, setEditing] = useState(false);
  // While another week loads, the old one is still here.
  if (!data?.me.days.some((d) => d.date === day)) {
    return (
      <Page over="Kiek suvalgom ir sudeginam" title="Maistas">
        {top}
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const { me, partner } = data;
  return (
    <Page over="Kiek suvalgom ir sudeginam" title="Maistas">
      {top}
      {(!me.profile || editing) && (
        <ProfileForm
          profile={me.profile}
          partner={partner?.name ?? null}
          onSaved={async () => {
            await reload();
            setEditing(false);
          }}
        />
      )}
      <Card>
        <Period text={dayName(day)} back="Ankstesnė diena" next="Kita diena" noBack={day <= START} noNext={day >= now} onBack={() => setDay(addDays(day, -1))} onNext={() => setDay(addDays(day, 1))} />
        <Summary person={me} day={day} mine />
        {day === now && me.plan && <PlanText plan={me.plan} mine />}
        {me.profile && !me.hasWeight && (
          <p className="soft">
            Kad apskaičiuočiau sudegintas kalorijas,{" "}
            <a href="#progresas" onClick={() => showNext("kg")}>
              įrašyk svorį
            </a>
            .
          </p>
        )}
      </Card>
      <AddMeal day={day} data={data} onSaved={reload} />
      <Suggest data={data} day={day} onSaved={reload} />
      <Card>
        <div className="row">
          <h2>{day === now ? "Ką valgiau" : `Ką valgiau: ${dayName(day).toLowerCase()}`}</h2>
          <div className="day-arrows">
            <button type="button" className="btn" aria-label="Ankstesnė diena" disabled={day <= START} onClick={() => setDay(addDays(day, -1))}>
              <Line name="back" />
            </button>
            <button type="button" className="btn" aria-label="Kita diena" disabled={day >= now} onClick={() => setDay(addDays(day, 1))}>
              <Line name="next" />
            </button>
          </div>
        </div>
        <Meals person={me} day={day} aiReady={data.aiReady} onChange={reload} />
      </Card>
      {partner && (
        <details className="card">
          <summary>{partner.name}</summary>
          <div className="stack">
            <Summary person={partner} day={day} />
            {day === now && partner.plan && <PlanText plan={partner.plan} />}
            <Meals person={partner} day={day} aiReady={false} />
          </div>
        </details>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="row">
        <a className="link" href="#progresas" onClick={() => showNext("kcal")}>
          Visa savaitė
        </a>
        {me.profile && !editing && (
          <button type="button" className="link" onClick={() => (setEditing(true), scrollTo(0, 0))}>
            Keisti ūgį ir amžių
          </button>
        )}
      </div>
    </Page>
  );
}
