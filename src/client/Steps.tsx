import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { average, periodOf, type Span, type View } from "../shared/history.ts";
import type { StepHistory, StepPerson } from "../shared/types.ts";
import { monthName, num, shortDay, today, useData } from "./lib.ts";
import { Card, Icon, Loading, Segment } from "./ui.tsx";

const WEEKDAYS = ["Pr", "An", "Tr", "Kt", "Pn", "Št", "Sk"];

function title(view: View, { from, to }: Span) {
  if (view === "year") return `${from.slice(0, 4)} m.`;
  if (view === "month") return `${monthName(from)} ${from.slice(0, 4)}`;
  // "gruodžio 21–27 d." or "gruodžio 28 – sausio 3 d."
  const start = shortDay(from).replace(" d.", "");
  return from.slice(0, 7) === to.slice(0, 7) ? `${start}–${Number(to.slice(8))} d.` : `${start} – ${shortDay(to)}`;
}
const barName = (view: View, b: Span) => (view === "year" ? monthName(b.from) : shortDay(b.from));
/** Text under a bar. A month has room for a few only. */
const tick = (view: View, i: number) => (view === "week" ? WEEKDAYS[i] : view === "year" ? String(i + 1) : i === 0 || (i + 1) % 5 === 0 ? String(i + 1) : "");

type ChartProps = { who: string; color: string; person: StepPerson; view: View; bars: Span[]; values: (number | null)[]; top: number; mean: number | null; picked: number | null; onPick: (i: number | null) => void };
function StepChart({ who, color, person, view, bars, values, top, mean, picked, onPick }: ChartProps) {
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
  const value = picked === null ? mean : values[picked];
  const said = value === null ? "nėra duomenų" : `${num(value)}${picked === null || view === "year" ? " per dieną" : ""}`;
  return (
    <div className="history">
      <div className="row">
        <span className="name">
          <i style={{ background: color }} />
          {who}
        </span>
        <span aria-live="polite">{value === null ? <span className="soft">nėra duomenų</span> : <strong>{num(value)}</strong>}</span>
      </div>
      <div
        className="plot"
        role="slider"
        tabIndex={0}
        aria-label={`${who}: žingsniai`}
        aria-valuemin={1}
        aria-valuemax={bars.length}
        aria-valuenow={(picked ?? 0) + 1}
        aria-valuetext={`${picked === null ? "Vidurkis" : barName(view, bars[picked])}: ${said}`}
        onKeyDown={keys}
        onPointerDown={(e) => onPick(e.pointerType !== "mouse" && at(e) === picked ? null : at(e))}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons > 0) && onPick(at(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && onPick(null)}
      >
        <div className="goal" style={{ bottom: `${(person.goal / top) * 100}%` }} />
        {values.map((v, i) => (
          <div key={bars[i].from} className="slot" data-dim={picked !== null && picked !== i}>
            {v !== null && v > 0 && <div style={{ height: `${(v / top) * 100}%`, background: color }} />}
          </div>
        ))}
      </div>
      <div className="ticks" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.from}>{tick(view, i)}</span>
        ))}
      </div>
    </div>
  );
}

export function StepsCard() {
  const [view, setView] = useState<View>("week");
  const [back, setBack] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const day = today();
  const period = periodOf(view, back, day);
  const { data, error, reload } = useData<StepHistory>("/steps");

  const go = (v: View, b: number) => (setView(v), setBack(b), setPicked(null));
  if (!data) {
    return (
      <Card>
        <h2 className="titled">
        <Icon name="steps" />
        Žingsniai
      </h2>
        <Loading error={error} retry={reload} />
      </Card>
    );
  }
  const { me, partner, first } = data;
  const people = [{ who: "Aš", color: "var(--me)", person: me }, ...(partner ? [{ who: partner.name, color: "var(--you)", person: partner }] : [])].map((p) => ({
    ...p,
    values: period.bars.map((b) => average(p.person.days, b.from, b.to, day)),
    mean: average(p.person.days, period.from, period.to, day),
  }));
  // Both charts share one scale, so their bars can be compared.
  const top = 1.08 * Math.max(...people.flatMap((p) => [p.person.goal, ...p.values.map((v) => v ?? 0)]));
  const goals = new Set(people.map((p) => p.person.goal));
  return (
    <Card>
      <h2 className="titled">
        <Icon name="steps" />
        Žingsniai
      </h2>
      <Segment
        label="Laikotarpis"
        value={view}
        options={[
          ["week", "Savaitė"],
          ["month", "Mėnuo"],
          ["year", "Metai"],
        ]}
        onPick={(v) => go(v, 0)}
      />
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
        {picked === null ? "Vidurkis per dieną" : barName(view, period.bars[picked])}
        {picked !== null && view === "year" && ", vidurkis per dieną"}
      </p>
      {people.map((p) => (
        <StepChart key={p.color} {...p} view={view} bars={period.bars} top={top} picked={picked} onPick={setPicked} />
      ))}
      <p className="soft">
        Punktyras rodo dienos tikslą{goals.size === 1 ? ` (${num(me.goal)})` : ""}. Paliesk stulpelį, kad matytum skaičių.
      </p>
      <details>
        <summary>Rodyti lentelę</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">{view === "year" ? "Mėnuo" : "Diena"}</th>
              {people.map((p) => (
                <th scope="col" key={p.color}>
                  {p.who}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {period.bars.map((b, i) =>
              b.from > day ? null : (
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
  );
}
