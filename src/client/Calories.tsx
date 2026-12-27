import { type ChangeEvent, type FormEvent, type ReactNode, useRef, useState } from "react";
import { addDays, START, weekStart } from "../shared/dates.ts";
import type { CalorieData, CaloriePerson, MealDraft, Profile } from "../shared/types.ts";
import { showNext, title } from "./History.tsx";
import { api, dayText, errorText, num, parseNum, today, useData } from "./lib.ts";
import { shrink } from "./photo.ts";
import { Bar, Card, ErrorText, Loading, Page, Segment, Who } from "./ui.tsx";

const WEEKDAYS = ["Pr", "An", "Tr", "Kt", "Pn", "Št", "Sk"];
const eatenOn = (d: CaloriePerson["days"][number]) => d.meals.reduce((sum, m) => sum + m.kcal, 0);
const readKcal = (text: string) => {
  const n = parseNum(text);
  return n !== null && n <= 5000 ? Math.round(n) : null;
};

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
  const [guess, setGuess] = useState<{ name: string; kcal: string; mid: number; high: number }[] | null>(null);
  const [careful, setCareful] = useState(() => localStorage.getItem(CAREFUL) === "1");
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
  const store = (items: { name: string; kcal: number }[]) =>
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
      setGuess(r.items.map((i) => ({ name: i.name, kcal: String(careful ? i.high : i.kcal), mid: i.kcal, high: i.high })));
    });
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Įrašyk, ką valgei.");
    if (kcal.trim()) {
      const n = readKcal(kcal);
      return n === null ? setError("Įrašyk kalorijas skaičiumi, pvz., 350.") : void store([{ name, kcal: n }]);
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
        <div className="quiet">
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
        </div>
        {guess.map((g, i) => (
          <div key={i} className="guess">
            <textarea className="input" rows={2} aria-label={`${i + 1} patiekalas`} maxLength={80} value={g.name} onChange={(e) => setGuess(guess.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input className="input num" aria-label={`${i + 1} kalorijos`} inputMode="numeric" value={g.kcal} onChange={(e) => setGuess(guess.map((x, j) => (j === i ? { ...x, kcal: e.target.value } : x)))} />
          </div>
        ))}
        <div className="row">
          <span className="soft">Išvalyk pavadinimą, jei to nevalgei.</span>
          <strong className="big">{num(sum)} kcal</strong>
        </div>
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
              const items = guess.filter((g) => g.name.trim()).map((g) => ({ name: g.name.trim(), kcal: readKcal(g.kcal) }));
              if (!items.length || items.some((g) => g.kcal === null)) return setError("Patikrink kalorijų skaičius.");
              void store(items as { name: string; kcal: number }[]);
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
        <textarea
          className="input"
          aria-label="Ką valgei"
          rows={4}
          placeholder="Pvz., 2 kepti kiaušiniai aliejuje, 2 riekės ruginės duonos su sviestu, kava su pienu. Kuo tiksliau aprašysi kiekį, tuo geriau atspėsiu."
          maxLength={500}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <label>
          Kalorijos, jei žinai
          <input className="input" placeholder="kcal" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} />
        </label>
        <input ref={camera} hidden type="file" accept="image/*" onChange={photo} />
        <div className="two">
          <button type="button" className="btn" disabled={busy || !data.aiReady} onClick={() => camera.current?.click()}>
            Nuotrauka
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
          <div className="soft">Pridėti dar kartą</div>
          <div className="chips">
            {data.often.map((m) => (
              <button key={`${m.name} ${m.kcal}`} type="button" className="btn" disabled={busy} onClick={() => void store([m])}>
                {m.name} <span className="soft">{num(m.kcal)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function Day({ person, day, who, color, mine, onChange }: { person: CaloriePerson; day: string; who: string; color: string; mine?: boolean; onChange?: () => Promise<void> }) {
  const [error, setError] = useState("");
  const d = person.days.find((x) => x.date === day)!;
  const eaten = eatenOn(d);
  const remove = async (id: string) => {
    setError("");
    try {
      await api(`/meals/${id}`, "DELETE");
      await onChange?.();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Card>
      <div className="row">
        <span className="name">
          <i style={{ background: color }} />
          {who}
        </span>
        <span className="soft">{day === today() ? "Šiandien" : dayText(day)}</span>
      </div>
      <div className="two">
        <div>
          <div className="soft">Suvalgyta</div>
          <strong className="big">{num(eaten)} kcal</strong>
        </div>
        <div>
          <div className="soft">{day === today() ? "Sudeginsi bent" : "Sudeginta bent"}</div>
          <strong className="big">{d.burned === null ? "–" : `${num(d.burned)} kcal`}</strong>
        </div>
      </div>
      {person.guide !== null && (
        <>
          <Bar value={eaten} max={person.guide} color={color} label={`${who}: suvalgyta dalis nuo orientyro`} />
          <p className="soft">Orientyras pagal tikslą: apie {num(person.guide)} kcal per dieną.</p>
        </>
      )}
      {mine && person.profile && !person.hasWeight && (
        <p className="soft">
          Kad apskaičiuočiau sudegintas kalorijas,{" "}
          <a href="#progresas" onClick={() => showNext("kg")}>
            įrašyk svorį
          </a>
          .
        </p>
      )}
      {d.meals.map((m) => (
        <div key={m.id} className="line">
          <span className="grow">{m.name}</span>
          <strong>{num(m.kcal)}</strong>
          {mine && (
            <button type="button" className="link remove" aria-label={`Šalinti: ${m.name}`} onClick={() => void remove(m.id)}>
              Šalinti
            </button>
          )}
        </div>
      ))}
      {d.meals.length === 0 && <p className="soft">Dar nieko neįrašyta.</p>}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

/** Seven days: bars are what was eaten, the short line is what was burned. Also picks the day shown below. */
function Week({ people, day, onDay }: { people: { person: CaloriePerson; who: string; color: string }[]; day: string; onDay: (d: string) => void }) {
  const top = 1.08 * Math.max(1000, ...people.flatMap(({ person }) => person.days.flatMap((d) => [eatenOn(d), d.burned ?? 0])));
  const height = (v: number) => `${(v / top) * 100}%`;
  // Someone without any data gets no empty column, so the other one's stays in the middle of the day.
  const shown = people.filter(({ person }) => person.days.some((d) => d.meals.length > 0 || d.burned !== null));
  return (
    <div className="week">
      {people[0].person.days.map((d, i) => (
        <button key={d.date} type="button" aria-pressed={d.date === day} aria-label={`${dayText(d.date)}: ${people.map((p) => `${p.who} ${num(eatenOn(p.person.days[i]))} kcal`).join(", ")}`} disabled={d.date > today() || d.date < START} onClick={() => onDay(d.date)}>
          <span className="columns">
            {shown.map((p) => {
              const x = p.person.days[i];
              return (
                <span key={p.color} className="column">
                  <i style={{ height: height(eatenOn(x)), background: p.color }} />
                  {x.burned !== null && <b style={{ bottom: height(x.burned) }} />}
                </span>
              );
            })}
          </span>
          {WEEKDAYS[i]}
        </button>
      ))}
    </div>
  );
}

function WeekScreen({ monday, onWeek, top }: { monday: string; onWeek: (m: string) => void; top: ReactNode }) {
  const now = today();
  const { data, error, reload } = useData<CalorieData>(`/calories?week=${monday}&today=${now}`, 30);
  const [day, setDay] = useState(now >= monday && now <= addDays(monday, 6) ? now : addDays(monday, 6));
  const [editing, setEditing] = useState(false);
  if (!data) {
    return (
      <Page over="Kiek suvalgom ir sudeginam" title="Maistas">
        {top}
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const { me, partner } = data;
  const people = [{ person: me, who: "Aš", color: "var(--me)" }, ...(partner ? [{ person: partner, who: partner.name, color: "var(--you)" }] : [])];
  return (
    <Page over="Kiek suvalgom ir sudeginam" title="Maistas" right={<Who partner={partner?.name ?? null} />}>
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
        <div className="period">
          <button type="button" className="btn" aria-label="Ankstesnė savaitė" disabled={monday <= weekStart(START)} onClick={() => onWeek(addDays(monday, -7))}>
            ‹
          </button>
          <strong aria-live="polite">
            {title("week", { from: monday, to: addDays(monday, 6) })}
          </strong>
          <button type="button" className="btn" aria-label="Kita savaitė" disabled={monday >= weekStart(now)} onClick={() => onWeek(addDays(monday, 7))}>
            ›
          </button>
        </div>
        <Week people={people} day={day} onDay={setDay} />
        <p className="soft">Stulpelis rodo suvalgytas kalorijas, brūkšnelis sudegintas. Sudegintas rodau atsargiai, veikiau per mažai nei per daug.</p>
      </Card>
      <AddMeal day={day} data={data} onSaved={reload} />
      <Day person={me} day={day} who="Aš" color="var(--me)" mine onChange={reload} />
      {partner && <Day person={partner} day={day} who={partner.name} color="var(--you)" />}
      <ErrorText>{error}</ErrorText>
      {me.profile && !editing && (
        <button type="button" className="link" onClick={() => (setEditing(true), scrollTo(0, 0))}>
          Keisti ūgį ir amžių
        </button>
      )}
    </Page>
  );
}

export function CaloriesScreen({ top }: { top: ReactNode }) {
  const [monday, setMonday] = useState(weekStart(today()));
  return <WeekScreen key={monday} monday={monday} onWeek={setMonday} top={top} />;
}
