import { type KeyboardEvent, type PointerEvent, useEffect, useState } from "react";
import { average, periodOf, type Span, type View, weeksOf } from "../shared/history.ts";
import { change } from "../shared/trend.ts";
import type { BodyData, BodyPerson, CalorieDay, CalorieHistory, Goals, Measure, StepHistory } from "../shared/types.ts";
import { EntryForm, MEASURES, Start } from "./Body.tsx";
import { monthName, num, shortDay, signed, today, useData } from "./lib.ts";
import { Card, Loading, Segment } from "./ui.tsx";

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
/** Weight and measurements are weekly: a month shows weeks, and single days aren't shown at all. */
const firstView = (m: Metric): View => (m === "kg" ? "month" : "week");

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
  /** Steps are bars from zero, with a goal. Weight and measurements are a line. */
  goal?: number;
  line?: boolean;
  /** Calories burned, a short line across each bar of what was eaten. */
  burned?: { values: (number | null)[]; main: number | null };
  /** Tummy and hips: value for each bar, the latest one, and its change. */
  marks?: { name: string; unit: string; values: (number | null)[]; main: number | null; delta: number | null }[];
};

type ChartProps = Series & { name: string; unit: string; view: View; bars: Span[]; bottom: number; top: number; picked: number | null; onPick: (i: number | null) => void };
function Chart({ who, color, values, main, note, goal, line, burned, marks, name, unit, view, bars, bottom, top, picked, onPick }: ChartProps) {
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
  const value = picked === null ? main : values[picked];
  const said = value === null ? "nėra duomenų" : `${num(value)}${unit}`;
  const height = (v: number) => ((v - bottom) / (top - bottom)) * 100;
  const spent = burned && (picked === null ? burned.main : burned.values[picked]);
  const path = (line ? values : []).flatMap((v, i) => (v === null ? [] : [`${((i + 0.5) / bars.length) * 100},${100 - height(v)}`]));
  return (
    <div className="history">
      <div className="row">
        <span className="name">
          <i style={{ background: color }} />
          {who}
        </span>
        <span aria-live="polite">
          {picked === null && note && <span className="soft">{note} </span>}
          {value === null ? <span className="soft">{said}</span> : <strong>{said}</strong>}
        </span>
      </div>
      <div
        className="picks"
        role="slider"
        tabIndex={0}
        aria-label={`${who}: ${name.toLowerCase()}`}
        aria-valuemin={1}
        aria-valuemax={bars.length}
        aria-valuenow={(picked ?? 0) + 1}
        aria-valuetext={`${picked === null ? "Visas laikotarpis" : barName(view, bars[picked])}: ${said}`}
        onKeyDown={keys}
        onPointerDown={(e) => onPick(e.pointerType !== "mouse" && at(e) === picked ? null : at(e))}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && onPick(at(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && onPick(null)}
      >
        <div className="plot">
          {goal && <div className="goal" style={{ bottom: `${height(goal)}%` }} />}
          {path.length > 1 && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={path.join(" ")} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          {values.map((v, i) => (
            <div key={bars[i].from} className="slot" data-dim={picked !== null && picked !== i}>
              {v !== null && (line ? <i style={{ bottom: `${height(v)}%`, borderColor: color }} /> : v > 0 && <div style={{ height: `${height(v)}%`, background: color }} />)}
              {burned && burned.values[i] !== null && <b style={{ bottom: `${height(burned.values[i])}%` }} />}
            </div>
          ))}
        </div>
      </div>
      <div className="ticks" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.from}>{tick(view, i, b)}</span>
        ))}
      </div>
      {spent != null && (
        <p className="soft">
          Sudeginta bent {num(spent, -1)} kcal{picked === null || view === "year" ? " per dieną" : ""}.
        </p>
      )}
      {marks && marks.some((m) => m.main !== null) && (
        <div className="marks">
          {marks.map((m) => {
            const v = picked === null ? m.main : m.values[picked];
            return (
              <div key={m.name}>
                <span className="soft">{m.name}</span>
                <span className="soft">{picked === null && m.delta !== null && signed(m.delta)}</span>
                <strong>{v === null ? "–" : `${num(v)} ${m.unit}`}</strong>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function stepSeries({ me, partner }: StepHistory, period: Span & { bars: Span[] }, day: string): Series[] {
  return [{ who: "Aš", color: "var(--me)", p: me }, ...(partner ? [{ who: partner.name, color: "var(--you)", p: partner }] : [])].map(({ who, color, p }) => ({
    who,
    color,
    goal: p.goal,
    values: period.bars.map((b) => average(p.days, b.from, b.to, day)),
    main: average(p.days, period.from, period.to, day),
  }));
}

type Period = Span & { bars: Span[] };
function calorieSeries(data: CalorieHistory, partner: string | null, period: Period, day: string): Series[] {
  const one = (who: string, color: string, days: CalorieDay[]): Series => {
    const of = (key: "eaten" | "burned") => {
      const known = Object.fromEntries(days.flatMap((d) => (d[key] === null ? [] : [[d.date, d[key]]])));
      return { values: period.bars.map((b) => average(known, b.from, b.to, day)), main: average(known, period.from, period.to, day) };
    };
    return { who, color, ...of("eaten"), burned: of("burned") };
  };
  return [one("Aš", "var(--me)", data.me), ...(partner ? [one(partner, "var(--you)", data.partner)] : [])];
}

function bodySeries({ me, partner }: BodyData, view: View, period: Period, current: boolean): Series[] {
  const inside = (b: Span) => (x: { date: string }) => x.date >= b.from && x.date <= b.to;
  const all = { from: period.bars[0].from, to: period.bars.at(-1)!.to };
  const measure = (p: BodyPerson, id: Measure) => {
    const points = p.entries.flatMap((e) => (e[id] === null ? [] : [{ date: e.date, value: e[id] }]));
    const last = (b: Span) => points.findLast(inside(b))?.value ?? null;
    const days = Object.fromEntries(points.map((x) => [x.date, x.value]));
    return {
      values: period.bars.map((b) => (view === "year" ? average(days, b.from, b.to, "", 1) : last(b))),
      main: last(all),
      delta: current ? change(points, CHANGE_DAYS) : null,
    };
  };
  const one = (who: string, color: string, p: BodyPerson): Series => {
    const kg = measure(p, "kg");
    return {
      who,
      color,
      ...kg,
      line: true,
      note: kg.delta === null ? undefined : `${signed(kg.delta)} per 4 sav.`,
      marks: MEASURES.filter((m) => m.id !== "kg").map((m) => ({ name: m.name, unit: m.unit, ...measure(p, m.id) })),
    };
  };
  return [...(me.tracking ? [one("Aš", "var(--me)", me)] : []), ...(partner?.tracking ? [one(partner.name, "var(--you)", partner)] : [])];
}

export function HistoryCard({ goals, reloadGoals }: { goals: Goals; reloadGoals: () => Promise<void> }) {
  const [metric, setMetric] = useState(lastMetric);
  const [view, setView] = useState<View>(() => firstView(lastMetric()));
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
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
  const span = periodOf(view, back, day);
  const period = isWeight && view === "month" ? { ...span, bars: weeksOf(span) } : span;
  const { me, partner } = body.data;
  const people = isSteps
    ? stepSeries(steps.data, period, day)
    : isWeight
      ? bodySeries(body.data, view, period, back === 0)
      : calorieSeries(calories.data, partner?.name ?? null, period, day);
  const dates = isWeight ? [me, partner].flatMap((p) => p?.entries ?? []) : [...calories.data.me, ...calories.data.partner];
  const first = isSteps ? steps.data.first : (dates.map((d) => d.date).sort()[0] ?? null);
  const name = METRICS.find(([id]) => id === metric)![1];
  const unit = { steps: "", kcal: " kcal", kg: " kg" }[metric];

  // Everyone's chart is equally tall, so they can be compared. Steps and calories start at zero. Weight is centred on each person
  // and covers at least 2 kg or cm, so small daily changes don't look dramatic.
  const seen = (p: Series) => [...p.values, ...(p.burned?.values ?? [])].filter((v) => v !== null);
  const topBars = 1.08 * Math.max(1, ...people.flatMap((p) => [p.goal ?? 0, ...seen(p)]));
  const half = 1.2 * Math.max(1, ...people.map((p) => (seen(p).length ? (Math.max(...seen(p)) - Math.min(...seen(p))) / 2 : 0)));
  const range = (p: Series) => {
    if (!isWeight) return { bottom: 0, top: topBars };
    const mid = seen(p).length ? (Math.max(...seen(p)) + Math.min(...seen(p))) / 2 : 0;
    return { bottom: mid - half, top: mid + half };
  };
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
  const averaged = view === "year" && picked !== null;
  return (
    <Card>
      <h2 className="visually-hidden">Istorija</h2>
      <Segment label="Ką rodyti" value={metric} options={METRICS} onPick={pickMetric} />
      {people.length > 0 && (
        <>
          <div className="quiet">
            <Segment
              label="Laikotarpis"
              value={view}
              options={isWeight ? VIEWS.slice(1) : VIEWS}
              onPick={(v) => go(v, 0)}
            />
          </div>
          <div className="period">
            <button type="button" className="btn" aria-label="Ankstesnis laikotarpis" disabled={!first || first >= period.from} onClick={() => go(view, back + 1)}>
              ‹
            </button>
            <strong aria-live="polite">{title(view, period)}</strong>
            <button type="button" className="btn" aria-label="Vėlesnis laikotarpis" disabled={back === 0} onClick={() => go(view, back - 1)}>
              ›
            </button>
          </div>
          <p className="soft">
            {picked === null ? (isWeight ? "Paskutinis įrašas" : isSteps ? "Vidurkis per dieną" : "Suvalgyta, vidurkis per dieną") : barName(view, period.bars[picked])}
            {averaged && (isWeight ? ", vidurkis" : ", vidurkis per dieną")}
          </p>
          {people.map((p) => (
            <Chart key={p.color} {...p} {...range(p)} name={name} unit={unit} view={view} bars={period.bars} picked={picked} onPick={setPicked} />
          ))}
          <p className="soft">
            {{ steps: "Punktyras rodo dienos tikslą.", kcal: "Stulpelis rodo suvalgytas kalorijas, brūkšnelis sudegintas.", kg: "Linija rodo svorį." }[metric]} Paliesk grafiką, kad matytum skaičių.
          </p>
        </>
      )}
      {isWeight && (tracking ? <EntryForm entries={me.entries} onSaved={body.reload} /> : <Start goals={goals} partner={partner?.name ?? null} onDone={reloadGoals} />)}
      {people.length > 0 && (
        <details>
          <summary>Rodyti lentelę</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">{view === "year" ? "Mėnuo" : isWeight ? "Savaitė" : "Diena"}</th>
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
      )}
    </Card>
  );
}
