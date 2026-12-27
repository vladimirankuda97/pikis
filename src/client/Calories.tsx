import { type ChangeEvent, type FormEvent, type ReactNode, useRef, useState } from "react";
import { addDays, START, weekStart } from "../shared/dates.ts";
import type { CalorieData, CaloriePerson, Macros, Meal, MealDraft, NewMeal, Profile } from "../shared/types.ts";
import { plural } from "../shared/wins.ts";
import { showNext } from "./History.tsx";
import { api, dayText, errorText, num, parseNum, today, useData } from "./lib.ts";
import { shrink } from "./photo.ts";
import { Bar, Card, ErrorText, Line, Loading, Page, Period, Segment } from "./ui.tsx";

const eatenOn = (d: CaloriePerson["days"][number]) => d.meals.reduce((sum, m) => sum + m.kcal, 0);
const readKcal = (text: string) => {
  const n = parseNum(text);
  return n !== null && n <= 5000 ? Math.round(n) : null;
};

const plus = (a: Macros, b: Macros): Macros => ({ protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fiber: a.fiber + b.fiber });
const NONE: Macros = { protein: 0, carbs: 0, fat: 0, fiber: 0 };
const short = (m: Macros) => `Baltymai ${m.protein}, angliav. ${m.carbs}, riebalai ${m.fat}, skaidulos ${m.fiber} g`;

const MacroRow = ({ of, goal }: { of: Macros; goal?: number | null }) => (
  <div className="macros">
    {([["Baltymai", of.protein], ["Angliavandeniai", of.carbs], ["Riebalai", of.fat], ["Skaidulos", of.fiber]] as const).map(([name, grams]) => (
      <div key={name}>
        <span className="soft">{name}</span>
        <strong>
          {num(grams, 0)} <small>g</small>
        </strong>
        {goal && name === "Baltymai" && <span className="soft">iš {goal}</span>}
      </div>
    ))}
  </div>
);

type Guess = { name: string; kcal: string; mid: number; high: number; macros: Macros };
/** A bigger or smaller portion has more or less of everything. */
function resize(m: Macros, from: number, to: number): Macros {
  const part = (grams: number) => Math.round(from ? (grams * to) / from : grams);
  return { protein: part(m.protein), carbs: part(m.carbs), fat: part(m.fat), fiber: part(m.fiber) };
}
const sized = (g: Guess) => resize(g.macros, g.mid, readKcal(g.kcal) ?? g.mid);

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

function AddMeal({ day, data, onSaved }: { day: string; data: CalorieData; onSaved: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [guess, setGuess] = useState<Guess[] | null>(null);
  const [careful, setCareful] = useState(() => localStorage.getItem(CAREFUL) === "1");
  const [exact, setExact] = useState(!data.aiReady);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const camera = useRef<HTMLInputElement>(null);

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
      await api("/meals", "POST", { date: day, items });
      await onSaved();
      setName("");
      setKcal("");
      setGuess(null);
    });
  const estimate = (photo: string | null) =>
    attempt(async () => {
      const r = await api<MealDraft>("/meals/estimate", "POST", { text: name, photo });
      setGuess(r.items.map((i) => ({ name: i.name, kcal: String(careful ? i.high : i.kcal), mid: i.kcal, high: i.high, macros: i.macros })));
    });
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Įrašyk, ką valgei.");
    if (kcal.trim()) {
      const n = readKcal(kcal);
      return n === null ? setError("Įrašyk kalorijas skaičiumi, pvz., 350.") : void store([{ name, kcal: n, macros: null }]);
    }
    if (!data.aiReady) return setError("Įrašyk ir kalorijas. Kol Claude neprijungtas, pats jų neapskaičiuosiu.");
    void estimate(null);
  };
  const photo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void shrink(file, 1400).then(estimate, () => setError("Šios nuotraukos atidaryti nepavyko."));
  };

  if (guess) {
    const sum = guess.reduce((s, g) => s + (readKcal(g.kcal) ?? 0), 0);
    return (
      <Card>
        <h2>Ar panašu?</h2>
        <p className="soft">Claude spėja iš akies. Pataisyk, jei porcija buvo kitokia.</p>
        <Segment
          label="Koks spėjimas"
          value={careful ? "high" : "mid"}
          options={[
            ["mid", `Vidutiniškai ${num(guess.reduce((s, g) => s + g.mid, 0))}`],
            ["high", `Su atsarga ${num(guess.reduce((s, g) => s + g.high, 0))}`],
          ]}
          onPick={(v) => {
            localStorage.setItem(CAREFUL, v === "high" ? "1" : "");
            setCareful(v === "high");
            setGuess(guess.map((g) => ({ ...g, kcal: String(g[v]) })));
          }}
        />
        {guess.map((g, i) => (
          <div key={i} className="guess">
            <textarea className="input" rows={2} aria-label={`${i + 1} patiekalas`} maxLength={80} value={g.name} onChange={(e) => setGuess(guess.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input className="input num" aria-label={`${i + 1} kalorijos`} inputMode="numeric" value={g.kcal} onChange={(e) => setGuess(guess.map((x, j) => (j === i ? { ...x, kcal: e.target.value } : x)))} />
            <span className="soft">{short(sized(g))}</span>
          </div>
        ))}
        <div className="row">
          <span className="soft">Išvalyk pavadinimą, jei to nevalgei.</span>
          <strong className="big">{num(sum)} kcal</strong>
        </div>
        <MacroRow of={guess.filter((g) => g.name.trim()).map(sized).reduce(plus, NONE)} />
        <ErrorText>{error}</ErrorText>
        <div className="two">
          <button type="button" className="btn" onClick={() => (setGuess(null), setError(""))}>
            Atšaukti
          </button>
          <button
            type="button"
            className="btn dark"
            disabled={busy}
            onClick={() => {
              const items = guess.filter((g) => g.name.trim()).map((g) => ({ name: g.name.trim(), kcal: readKcal(g.kcal), macros: sized(g) }));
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
      <h2>Ką valgei?</h2>
      <form className="stack" onSubmit={add}>
        <textarea className="input" aria-label="Ką valgei" rows={3} placeholder="Pvz., 200 g vištienos, 150 g ryžių, šaukštas aliejaus. Kuo tiksliau, tuo geriau." maxLength={500} value={name} onChange={(e) => setName(e.target.value)} />
        {exact && (
          <label>
            Kalorijos
            <input className="input" placeholder="kcal" inputMode="numeric" autoFocus={data.aiReady} value={kcal} onChange={(e) => setKcal(e.target.value)} />
          </label>
        )}
        <input ref={camera} hidden type="file" accept="image/*" onChange={photo} />
        <div className="inline photo">
          <button type="button" className="btn" aria-label="Nuotrauka" disabled={busy || !data.aiReady} onClick={() => camera.current?.click()}>
            <Line name="photo" />
          </button>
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
      {known.length > 0 && <MacroRow of={known.reduce(plus, NONE)} goal={person.proteinGoal} />}
      {known.length > 0 && missing > 0 && <p className="soft">Be {missing} {plural(missing, "valgio", "valgių", "valgių")}, kur įrašytos tik kalorijos.</p>}
    </>
  );
}
/** Tapping a meal shows everything that's in it. With onChange the meals are mine. */
function Meals({ person, day, aiReady, onChange }: { person: CaloriePerson; day: string; aiReady: boolean; onChange?: () => Promise<void> }) {
  const [open, setOpen] = useState("");
  const [busy, setBusy] = useState("");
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
      const { items } = await api<MealDraft>("/meals/estimate", "POST", { text: `${m.name.slice(0, 480)}, ${m.kcal} kcal`, photo: null });
      const sum = items.map((i) => i.macros).reduce(plus, NONE);
      // The calories already written down stay, and the macros follow them.
      await api(`/meals/${m.id}`, "PUT", { macros: resize(sum, items.reduce((s, i) => s + i.kcal, 0), m.kcal) });
      setOpen(m.id);
    });
  };
  return (
    <>
      {meals.map((m) => (
        <div key={m.id} className="line meal">
          {m.macros ? (
            <button type="button" className="grow" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? "" : m.id)}>
              {m.name}
              <span className="soft">Baltymai {m.macros.protein} g</span>
            </button>
          ) : (
            <span className="grow">
              {m.name}
              {onChange && aiReady && (
                <button type="button" className="link" disabled={busy !== ""} aria-label={`Apskaičiuoti baltymus: ${m.name}`} onClick={() => fill(m)}>
                  {busy === m.id ? "Skaičiuoju…" : "Apskaičiuoti baltymus"}
                </button>
              )}
            </span>
          )}
          <strong>{num(m.kcal)}</strong>
          {onChange && (
            <button type="button" className="link remove" aria-label={`Šalinti: ${m.name}`} onClick={() => void attempt(() => api(`/meals/${m.id}`, "DELETE"))}>
              <Line name="close" />
            </button>
          )}
          {open === m.id && m.macros && <MacroRow of={m.macros} />}
        </div>
      ))}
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
      <Card>
        <h2>Ką valgiau</h2>
        <Meals person={me} day={day} aiReady={data.aiReady} onChange={reload} />
      </Card>
      {partner && (
        <Card>
          <h2 className="name">
            <i style={{ background: "var(--you)" }} />
            {partner.name}
          </h2>
          <Summary person={partner} day={day} />
          <Meals person={partner} day={day} aiReady={false} />
        </Card>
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
