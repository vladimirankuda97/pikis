import { type KeyboardEvent, type PointerEvent, useEffect, useState } from "react";
import { average, periodOf, type Span, type View, weekly, weeksOf } from "../shared/history.ts";
import { change, weeklyAverage } from "../shared/trend.ts";
import type { BodyData, BodyPerson, CalorieDay, CalorieHistory, Goals, Macros, Measure, StepHistory } from "../shared/types.ts";
import { AIMS, shortMacros } from "./Calories.tsx";
import { plural } from "../shared/wins.ts";
import { EntryForm, MEASURES, Start } from "./Body.tsx";
import { monthName, num, shortDay, signed, today, useData } from "./lib.ts";
import { Card, Loading, Period, Pikis, Segment } from "./ui.tsx";

type Metric = "steps" | "kcal" | "kg";
const METRICS: [Metric, string][] = [
  ["steps", "Žingsniai"],
  ["kcal", "Kalorijos"],
  ["kg", "Svoris"],
];
const CHANGE_DAYS = 28;

/** Which chart opens first: the last one looked at, or the one another screen asked for. */
const LAST = "pikis-grafikas";
export const showNext = (m: Metric) => localStorage.setItem(LAST, m);
const lastMetric = (): Metric => METRICS.find(([id]) => id === localStorage.getItem(LAST))?.[0] ?? "steps";
/** Weight opens on a month of weeks. */
const firstView = (m: Metric): View => (m === "kg" ? "month" : "week");
/** Weight by week (each week's first weigh-in, usually Monday's) or every weigh-in by day. */
const DAILY = "pikis-svoris-dienos";
const dailyAtFirst = () => {
  try {
    return localStorage.getItem(DAILY) === "1";
  } catch {
    return false;
  }
};

const VIEWS: [View, string][] = [
  ["week", "Savaitė"],
  ["month", "Mėnuo"],
  ["year", "Metai"],
];

const WEEKDAYS = ["Pr", "An", "Tr", "Kt", "Pn", "Št", "Sk"];
export function title(view: View, { from, to }: Span) {
  if (view === "year") return `${from.slice(0, 4)} m.`;
  if (view === "month") return `${monthName(from)} ${from.slice(0, 4)}`;
  // "gruodžio 21–27 d." or "gruodžio 28 – sausio 3 d."
  const start = shortDay(from).replace(" d.", "");
  return from.slice(0, 7) === to.slice(0, 7) ? `${start}–${Number(to.slice(8))} d.` : `${start} – ${shortDay(to)}`;
}
const barName = (view: View, b: Span) => (view === "year" ? monthName(b.from) : b.from === b.to ? shortDay(b.from) : title("week", b));
/** Text under a bar. A month has room for a few days only, or for the Monday of each week. */
const tick = (view: View, i: number, b: Span) => (view === "month" && b.from !== b.to ? String(Number(b.from.slice(8))) : view === "week" ? WEEKDAYS[i] : view === "year" ? String(i + 1) : i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : "");

type Series = {
  who: string;
  color: string;
  /** One per bar. */
  values: (number | null)[];
  /** Shown while nothing is picked. */
  main: number | null;
  note?: string;
  /** Steps are bars from zero, with a goal. Weight is a line. */
  goal?: number;
  /** The goal in words, under the number. */
  aim?: string;
  line?: boolean;
  /** Calories burned, a short line across each bar of what was eaten. */
  burned?: { values: (number | null)[]; main: number | null };
  delta?: number | null;
  /** "B 75, A 148, R 60, S 16 g" for each bar and for all of them. */
  macros?: { values: (string | null)[]; main: string | null };
  /** Tummy and hips: value for each bar, the latest one, and its change. */
  marks?: { name: string; unit: string; values: (number | null)[]; main: number | null; delta: number | null }[];
};

type ChartProps = { people: Series[]; name: string; unit: string; view: View; bars: Span[]; picked: number | null; onPick: (i: number | null) => void };
function Chart({ people, name, unit, view, bars, picked, onPick }: ChartProps) {
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(bars.length - 1, Math.floor(((e.clientX - box.left) / box.width) * bars.length)));
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Escape") onPick(null);
    if (!step) return;
    e.preventDefault();
    onPick(Math.max(0, Math.min(bars.length - 1, picked === null ? (step > 0 ? 0 : bars.length - 1) : picked + step)));
  };
  const shown = people.map((p) => ({ ...p, plot: p.values }));
  const isLine = people.some((p) => p.line);
  const seen = shown.flatMap((p) => [...p.plot, ...(p.burned?.values ?? [])]).filter((v) => v !== null);
  // Steps and calories start at zero. Lines cover at least 2 kg, so small changes don't look dramatic.
  const mid = seen.length ? (Math.max(...seen) + Math.min(...seen)) / 2 : 0;
  const half = 1.2 * Math.max(1, seen.length ? (Math.max(...seen) - Math.min(...seen)) / 2 : 0);
  const bottom = isLine ? mid - half : 0;
  const top = isLine ? mid + half : 1.06 * Math.max(1, ...people.map((p) => p.goal ?? 0), ...seen);
  const height = (v: number) => ((v - bottom) / (top - bottom)) * 100;
  // Two dots on the same spot stand side by side.
  const x = (i: number, who: number) => ((i + 0.5 + (people.length > 1 ? (who - 0.5) * 0.12 : 0)) / bars.length) * 100;
  const goals = [...new Set(people.flatMap((p) => (p.goal ? [p.goal] : [])))];
  const said = people.map((p) => {
    const v = picked === null ? p.main : p.values[picked];
    return `${p.who} ${v === null ? "nėra duomenų" : `${num(v)}${unit}`}`;
  });
  return (
    <div className="history">
      <div
        className="picks"
        role="slider"
        tabIndex={0}
        aria-label={name}
        aria-valuemin={1}
        aria-valuemax={bars.length}
        aria-valuenow={(picked ?? 0) + 1}
        aria-valuetext={`${picked === null ? "Visas laikotarpis" : barName(view, bars[picked])}: ${said.join(", ")}`}
        onKeyDown={keys}
        onPointerDown={(e) => onPick(e.pointerType !== "mouse" && at(e) === picked ? null : at(e))}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && onPick(at(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && onPick(null)}
      >
        <div className="plot" data-many={bars.length > 12}>
          {goals.map((g) => (
            <div key={g} className="goal" style={{ bottom: `${height(g)}%`, borderColor: goals.length > 1 ? people.find((p) => p.goal === g)!.color : undefined }} />
          ))}
          {isLine && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {shown.map((p, who) => (
                <polyline key={p.color} points={p.plot.flatMap((v, i) => (v === null ? [] : [`${x(i, who)},${100 - height(v)}`])).join(" ")} fill="none" stroke={p.color} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          )}
          {isLine && shown.flatMap((p, who) => p.plot.map((v, i) => v !== null && <i key={`${p.color}${bars[i].from}`} data-dim={picked !== null && picked !== i} style={{ left: `${x(i, who)}%`, bottom: `${height(v)}%`, borderColor: p.color }} />))}
          {!isLine &&
            bars.map((b, i) => (
              <div key={b.from} className="slot" data-dim={picked !== null && picked !== i}>
                {shown.map((p) => {
                  const v = p.plot[i];
                  const burned = p.burned?.values[i] ?? null;
                  return (
                    <span key={p.color}>
                      {v !== null && v > 0 && <div style={{ height: `${height(v)}%`, background: p.color }} />}
                      {burned !== null && <b style={{ bottom: `${height(burned)}%` }} />}
                    </span>
                  );
                })}
              </div>
            ))}
        </div>
        <div className="ticks" aria-hidden="true">
          {bars.map((b, i) => (
            <span key={b.from}>{tick(view, i, b)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

type NumbersProps = { people: Series[]; names: string[]; onPick: (person: number) => void; unit: string; picked: number | null; per: string };
function Numbers({ people, names, onPick, unit, picked, per }: NumbersProps) {
  return (
    <div className="numbers">
      {people.map((p) => {
        const value = picked === null ? p.main : p.values[picked];
        return (
          <div key={p.color}>
            <strong>
              {value === null ? "–" : num(value)}
              {value !== null && unit && <small>{unit}</small>}
            </strong>
            {p.line ? picked === null && p.note && <span className="soft">{p.note}</span> : per && <span className="soft">{per}</span>}
            {p.aim && <span className="soft">{p.aim}</span>}
            {p.macros && <span className="soft">{picked === null ? p.macros.main : p.macros.values[picked]}</span>}
            {p.marks?.some((m) => m.main !== null) &&
              p.marks.map((m) => {
                const v = picked === null ? m.main : m.values[picked];
                return (
                  <span key={m.name} className="soft">
                    {m.name} {v === null ? "–" : `${num(v)} ${m.unit}`}
                    {picked === null && m.delta !== null && m.delta !== 0 && ` (${signed(m.delta)})`}
                  </span>
                );
              })}
          </div>
        );
      })}
      {names.length > 1 && <Segment label="Kieno" value={people[0].who} options={names.map((n) => [n, n])} onPick={(n) => onPick(names.indexOf(n))} />}
    </div>
  );
}

/** One kind sentence about the period, or nothing when there is nothing nice to say. */
function praise(metric: Metric, view: View, { values, goal, delta }: Series): string | null {
  if (metric === "kg") return delta != null && delta < 0 ? `${signed(delta)} kg per 4 savaites. Ramiai ir tolygiai!` : null;
  if (metric !== "steps" || view === "year" || !goal) return null;
  const days = values.filter((v) => (v ?? 0) >= goal).length;
  return days ? `Tikslas pasiektas ${days} ${plural(days, "dieną", "dienas", "dienų")}. Pikis didžiuojasi!` : null;
}

function stepSeries({ me, partner }: StepHistory, period: Bars, day: string): Series[] {
  return [{ who: "Aš", color: "var(--me)", p: me }, ...(partner ? [{ who: partner.name, color: "var(--you)", p: partner }] : [])].map(({ who, color, p }) => ({
    who,
    color,
    goal: p.goal,
    values: period.bars.map((b) => average(p.days, b.from, b.to, day)),
    main: average(p.days, period.from, period.to, day),
  }));
}

type Bars = Span & { bars: Span[] };
/** One line under the calories. The letters are the first ones of the names in Maistas. */
const macroLine = (days: CalorieDay[], day: string) => (b: Span) => {
  const mean = (id: keyof Macros) => average(Object.fromEntries(days.flatMap((d) => (d.macros ? [[d.date, d.macros[id]]] : []))), b.from, b.to, day);
  const [protein, carbs, fat, fiber] = [mean("protein"), mean("carbs"), mean("fat"), mean("fiber")];
  return protein === null || carbs === null || fat === null || fiber === null ? null : shortMacros({ protein, carbs, fat, fiber });
};

function macroSeries(id: keyof Macros, data: CalorieHistory, partner: string | null, period: Bars, day: string): Series[] {
  const one = (who: string, color: string, days: CalorieDay[], goals: Macros | null): Series => {
    const goal = goals?.[id];
    const known = Object.fromEntries(days.flatMap((d) => (d.macros ? [[d.date, d.macros[id]]] : [])));
    return { who, color, goal, aim: goal ? `${AIMS.find((a) => a.id === id)!.how} ${goal} g` : undefined, values: period.bars.map((b) => average(known, b.from, b.to, day)), main: average(known, period.from, period.to, day) };
  };
  return [one("Aš", "var(--me)", data.me, data.goals.me), ...(partner ? [one(partner, "var(--you)", data.partner, data.goals.partner)] : [])];
}

function calorieSeries(data: CalorieHistory, partner: string | null, period: Bars, day: string): Series[] {
  const one = (who: string, color: string, days: CalorieDay[]): Series => {
    const of = (key: "eaten" | "burned") => {
      const known = Object.fromEntries(days.flatMap((d) => (d[key] === null ? [] : [[d.date, d[key]]])));
      return { values: period.bars.map((b) => average(known, b.from, b.to, day)), main: average(known, period.from, period.to, day) };
    };
    return { who, color, ...of("eaten"), burned: of("burned"), macros: { values: period.bars.map(macroLine(days, day)), main: macroLine(days, day)(period) } };
  };
  return [one("Aš", "var(--me)", data.me), ...(partner ? [one(partner, "var(--you)", data.partner)] : [])];
}

function bodySeries({ me, partner }: BodyData, view: View, period: Bars, current: boolean, daily: boolean): Series[] {
  const inside = (b: Span) => (x: { date: string }) => x.date >= b.from && x.date <= b.to;
  const all = { from: period.bars[0].from, to: period.bars.at(-1)!.to };
  const measure = (p: BodyPerson, id: Measure) => {
    const every = p.entries.flatMap((e) => (e[id] === null ? [] : [{ date: e.date, value: e[id] }]));
    // By week, each week is its first weigh-in. By day, every weigh-in is its own point.
    const points = daily ? every : weekly(every);
    const last = (b: Span) => points.findLast(inside(b))?.value ?? null;
    const days = Object.fromEntries(points.map((x) => [x.date, x.value]));
    return {
      values: period.bars.map((b) => (view === "year" ? average(days, b.from, b.to, "", 1) : last(b))),
      main: last(all),
      // Weekly averages of every weigh-in, so one heavy Monday doesn't hide a good week.
      delta: current ? change(every, CHANGE_DAYS) : null,
      week: daily ? (weeklyAverage(every).findLast(inside(all))?.value ?? null) : null,
    };
  };
  const one = (who: string, color: string, p: BodyPerson): Series => {
    const { week, ...kg } = measure(p, "kg");
    const notes = [week === null ? null : `7 d. vidurkis ${num(week)} kg`, kg.delta === null ? null : `${signed(kg.delta)} per 4 sav.`].filter(Boolean);
    return {
      who,
      color,
      ...kg,
      line: true,
      note: notes.length ? notes.join(" · ") : undefined,
      marks: MEASURES.filter((m) => m.id !== "kg").map((m) => {
        const { week: _, ...mark } = measure(p, m.id);
        return { name: m.name, unit: m.unit, ...mark };
      }),
    };
  };
  return [...(me.tracking ? [one("Aš", "var(--me)", me)] : []), ...(partner?.tracking ? [one(partner.name, "var(--you)", partner)] : [])];
}

export function HistoryCard({ goals, reloadGoals, adding }: { goals: Goals; reloadGoals: () => Promise<void>; adding: boolean }) {
  const [metric, setMetric] = useState(lastMetric);
  const [view, setView] = useState<View>(() => firstView(lastMetric()));
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [herTurn, setHerTurn] = useState(false);
  const [food, setFood] = useState<"kcal" | keyof Macros>("kcal");
  const [daily, setDaily] = useState(dailyAtFirst);
  const steps = useData<StepHistory>("/steps");
  const body = useData<BodyData>("/body");
  const calories = useData<CalorieHistory>("/calories/days");
  const tracking = goals.weightMode !== "none";
  useEffect(() => void body.reload(), [tracking, body.reload]);

  if (!steps.data || !body.data || !calories.data) {
    return (
      <Card>
        <Loading error={steps.error || body.error || calories.error} retry={() => (void steps.reload(), void body.reload(), void calories.reload())} />
      </Card>
    );
  }
  const day = today();
  const isSteps = metric === "steps";
  const isWeight = metric === "kg";
  const macro = metric === "kcal" && food !== "kcal" ? food : null;
  const span = periodOf(view, back, day);
  const period = isWeight && !daily && view === "month" ? { ...span, bars: weeksOf(span) } : span;
  const { me, partner } = body.data;
  const all = isSteps
    ? stepSeries(steps.data, period, day)
    : isWeight
      ? bodySeries(body.data, view, period, back === 0, daily)
      : macro
        ? macroSeries(macro, calories.data, partner?.name ?? null, period, day)
        : calorieSeries(calories.data, partner?.name ?? null, period, day);
  // One person at a time, me first: this is about getting better ourselves, not about comparing.
  const person = (herTurn && all.find((p) => p.color === "var(--you)")) || all[0];
  const people = person ? [person] : [];
  const dates = isWeight ? [me, partner].flatMap((p) => p?.entries ?? []) : [...calories.data.me, ...calories.data.partner];
  const first = isSteps ? steps.data.first : (dates.map((d) => d.date).sort()[0] ?? null);
  const name = macro ? AIMS.find((a) => a.id === macro)!.name : METRICS.find(([id]) => id === metric)![1];
  const unit = macro ? " g" : { steps: "", kcal: " kcal", kg: " kg" }[metric];

  const pickMetric = (m: Metric) => {
    showNext(m);
    setMetric(m);
    setPicked(null);
    if ((m === "kg") !== isWeight) {
      setView(firstView(m));
      setBack(0);
    }
  };
  const go = (v: View, b: number) => (setView(v), setBack(b), setPicked(null));
  const pickDaily = (d: boolean) => {
    try {
      localStorage.setItem(DAILY, d ? "1" : "0");
    } catch {
      // Only remembers the choice.
    }
    setDaily(d);
    go("month", 0);
  };
  const kind = person ? praise(metric, view, person) : null;
  const form = isWeight && !(herTurn && all.length > 1) && (tracking ? <EntryForm entries={me.entries} onSaved={body.reload} /> : <Start goals={goals} partner={partner?.name ?? null} onDone={reloadGoals} />);
  return (
    <>
      <h2 className="visually-hidden">Istorija</h2>
      <Segment label="Ką rodyti" value={metric} options={METRICS} onPick={pickMetric} />
      {adding && form && <Card>{form}</Card>}
      {people.length > 0 && (
        <Card>
          {metric === "kcal" && (
            <Segment
              label="Kas suvalgyta"
              value={food}
              options={[
                ["kcal", "Kcal"],
                ["protein", "Balt."],
                ["carbs", "Angl."],
                ["fat", "Rieb."],
                ["fiber", "Skaid."],
              ]}
              onPick={(f) => (setFood(f), setPicked(null))}
            />
          )}
          {isWeight && (
            <Segment
              label="Kaip rodyti svorį"
              value={daily ? "day" : "week"}
              options={[
                ["week", "Savaitės"],
                ["day", "Dienos"],
              ]}
              onPick={(v) => pickDaily(v === "day")}
            />
          )}
          <Period text={picked === null ? title(view, period) : barName(view, period.bars[picked])} back="Ankstesnis laikotarpis" next="Vėlesnis laikotarpis" noBack={!first || first >= period.from} noNext={back === 0} onBack={() => go(view, back + 1)} onNext={() => go(view, back - 1)}>
            <select aria-label="Laikotarpis" value={view} onChange={(e) => go(e.target.value as View, 0)}>
              {(isWeight ? (daily ? VIEWS.slice(0, 2) : VIEWS.slice(1)) : VIEWS).map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </Period>
          <Numbers people={people} names={all.map((p) => p.who)} onPick={(i) => (setHerTurn(i === 1), setPicked(null))} unit={unit} picked={picked} per={isSteps ? (picked === null || view === "year" ? "per dieną" : "žingsn.") : ""} />
          <Chart people={people} name={name} unit={unit} view={view} bars={period.bars} picked={picked} onPick={setPicked} />
          {metric === "kcal" && !macro && <p className="soft">Stulpelis: suvalgyta. Brūkšnelis: sudeginta.</p>}
          {isWeight && <p className="soft">{daily ? "Kiekvienas svėrimas. Svoris kasdien šokinėja, todėl tendenciją geriau rodo 7 dienų vidurkis." : "Savaitės svoris – pirmadienio svėrimas (jei jo nėra, pirmas tos savaitės)."}</p>}
        <details>
          <summary>Rodyti lentelę</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">{view === "year" ? "Mėnuo" : isWeight && !daily ? "Savaitė" : "Diena"}</th>
                {people.map((p) => (
                  <th scope="col" key={p.color}>
                    {p.who}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {period.bars.map((b, i) =>
                b.from > day || (isWeight && people.every((p) => p.values[i] === null)) ? null : (
                  <tr key={b.from}>
                    <th scope="row">{barName(view, b)}</th>
                    {people.map((p) => (
                      <td key={p.color}>{p.values[i] === null ? "–" : num(p.values[i])}</td>
                    ))}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </details>
        </Card>
      )}
      {kind && (
        <section className="card says">
          <Pikis mood="excited" />
          <p>{kind}</p>
        </section>
      )}
      {!adding && form && <Card>{form}</Card>}
    </>
  );
}
