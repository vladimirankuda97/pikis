import { type FormEvent, useEffect, useState } from "react";
import { change, type Point, weeklyAverage } from "../shared/trend.ts";
import type { BodyData, BodyEntry, BodyPerson, Goals, Measure } from "../shared/types.ts";
import { api, daysBetween, errorText, num, parseNum, shortDay, signed, today, useData } from "./lib.ts";
import { Card, ErrorText, Icon, Loading, Segment } from "./ui.tsx";

const MEASURES: { id: Measure; name: string; unit: string; min: number; max: number }[] = [
  { id: "kg", name: "Svoris", unit: "kg", min: 30, max: 250 },
  { id: "waist", name: "Pilvas", unit: "cm", min: 40, max: 200 },
  { id: "hips", name: "Klubai", unit: "cm", min: 50, max: 200 },
];
const SHOWN_DAYS = 90;
const CHANGE_DAYS = 28;

const pointsOf = (p: BodyPerson, m: Measure): Point[] => p.entries.flatMap((e) => (e[m] === null ? [] : [{ date: e.date, value: e[m] }]));
const recent = (points: Point[], day: string) => points.filter((p) => daysBetween(p.date, day) <= SHOWN_DAYS);

type TrendProps = { who: string; color: string; points: Point[]; half: number; unit: string; name: string; day: string };
function Trend({ who, color, points, half, unit, name, day }: TrendProps) {
  const last = points.at(-1);
  const delta = change(points, CHANGE_DAYS);
  const shown = recent(points, day);
  const line = shown.length ? weeklyAverage(points).slice(-shown.length) : [];
  const values = [...shown, ...line].map((p) => p.value);
  const mid = (Math.min(...values) + Math.max(...values)) / 2;
  const span = shown.length ? Math.max(1, daysBetween(shown[0].date, shown.at(-1)!.date)) : 1;
  const x = (p: Point) => 8 + (daysBetween(shown[0].date, p.date) / span) * 300;
  const y = (p: Point) => 40 - ((p.value - mid) / half) * 32;
  return (
    <div className="history">
      <div className="row">
        <span className="name">
          <i style={{ background: color }} />
          {who}
        </span>
        {last ? (
          <span>
            {delta !== null && <span className="soft">{signed(delta)} per 4 sav. </span>}
            <strong>
              {num(last.value)} {unit}
            </strong>
          </span>
        ) : (
          <span className="soft">dar neįrašyta</span>
        )}
      </div>
      {shown.length > 1 && (
        <>
          <svg className="chart" viewBox="0 0 316 80" role="img" aria-label={`${who}: ${name.toLowerCase()}, nuo ${num(line[0].value)} iki ${num(line.at(-1)!.value)} ${unit}`}>
            <line x1="0" x2="316" y1="79" y2="79" stroke="var(--line)" strokeWidth="1.5" />
            {shown.map((p) => (
              <circle key={p.date} cx={x(p)} cy={y(p)} r="3" fill="#aab4cc" />
            ))}
            <polyline points={line.map((p) => `${x(p)},${y(p)}`).join(" ")} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          <div className="row soft">
            <span>{shortDay(shown[0].date)}</span>
            <span>{shortDay(shown.at(-1)!.date)}</span>
          </div>
        </>
      )}
    </div>
  );
}

const EMPTY = { kg: "", waist: "", hips: "" };
const texts = (e?: BodyEntry) => (e ? { kg: e.kg === null ? "" : num(e.kg), waist: e.waist === null ? "" : num(e.waist), hips: e.hips === null ? "" : num(e.hips) } : EMPTY);

function EntryForm({ entries, onSaved }: { entries: BodyEntry[]; onSaved: () => Promise<void> }) {
  const [day, setDay] = useState(today());
  const [text, setText] = useState(() => texts(entries.find((e) => e.date === day)));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const old = entries.find((e) => e.date === day);

  const pickDay = (d: string) => {
    if (!d) return;
    setDay(d);
    setText(texts(entries.find((e) => e.date === d)));
    setNote("");
    setError("");
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const entry: Omit<BodyEntry, "date"> = { kg: null, waist: null, hips: null };
    for (const m of MEASURES) {
      if (!text[m.id].trim()) continue;
      const n = parseNum(text[m.id]);
      if (n === null || n < m.min || n > m.max) return setError(`${m.name}: įrašyk skaičių nuo ${m.min} iki ${m.max} ${m.unit}.`);
      entry[m.id] = Math.round(n * 10) / 10;
    }
    if (!old && Object.values(entry).every((v) => v === null)) return setError("Įrašyk bent vieną skaičių.");
    try {
      await api(`/body/${day}`, "PUT", entry);
      await onSaved();
      setNote("Įrašyta");
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="stack" onSubmit={save}>
      <div className="three">
        {MEASURES.map((m) => (
          <label key={m.id}>
            {m.name}, {m.unit}
            <input
              className="input num"
              inputMode="decimal"
              autoComplete="off"
              value={text[m.id]}
              onChange={(e) => {
                setText({ ...text, [m.id]: e.target.value });
                setNote("");
              }}
            />
          </label>
        ))}
      </div>
      <div className="two">
        <input className="input" type="date" aria-label="Diena" value={day} max={today()} onChange={(e) => pickDay(e.target.value)} />
        <button type="submit" className="btn dark">
          {note || "Įrašyti"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      <p className="soft">Gali pildyti ne viską. Pilvą matuok ties bamba, klubus plačiausioje vietoje. Užtenka karto per savaitę, ryte.</p>
    </form>
  );
}

/** Shown until this person decides to track, because from then on both people see the numbers. */
function Start({ goals, partner, onDone }: { goals: Goals; partner: string | null; onDone: () => Promise<void> }) {
  const [error, setError] = useState("");
  const start = async (weightMode: Goals["weightMode"]) => {
    try {
      const { hasPartner: _, ...rest } = goals;
      await api("/goals", "PUT", { ...rest, weightMode });
      await onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="stack">
      <p>Ar nori sekti ir savo svorį, pilvą bei klubus?{partner && ` Tavo skaičius matys ir ${partner}.`}</p>
      <div className="two">
        <button type="button" className="btn dark" onClick={() => start("lose")}>
          Noriu mesti
        </button>
        <button type="button" className="btn dark" onClick={() => start("keep")}>
          Noriu išlaikyti
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

export function BodyCard({ goals, reloadGoals }: { goals: Goals; reloadGoals: () => Promise<void> }) {
  const { data, error, reload } = useData<BodyData>("/body");
  const [id, setId] = useState<Measure>("kg");
  const tracking = goals.weightMode !== "none";
  useEffect(() => void reload(), [tracking, reload]);
  if (!data) return <Loading error={error} retry={reload} />;

  const { me, partner } = data;
  const m = MEASURES.find((x) => x.id === id)!;
  const day = today();
  const people = [
    ...(tracking ? [{ who: "Aš", color: "var(--me)", points: pointsOf(me, id) }] : []),
    ...(partner?.tracking ? [{ who: partner.name, color: "var(--you)", points: pointsOf(partner, id) }] : []),
  ];
  // Both charts are equally tall in kg or cm, and at least 2, so small daily changes don't look dramatic.
  const half = Math.max(
    1,
    ...people.map(({ points }) => {
      const v = recent(points, day).map((p) => p.value);
      return v.length ? (Math.max(...v) - Math.min(...v)) / 2 : 0;
    }),
  );
  return (
    <Card>
      <h2 className="titled">
        <Icon name="weight" />
        Svoris ir apimtys
      </h2>
      {tracking && <EntryForm entries={me.entries} onSaved={reload} />}
      {people.length > 0 && (
        <>
          <Segment label="Ką rodyti" value={id} options={MEASURES.map((x) => [x.id, x.name])} onPick={setId} />
          {people.map((p) => (
            <Trend key={p.color} {...p} half={half} unit={m.unit} name={m.name} day={day} />
          ))}
          <p className="soft">Linija rodo savaitės vidurkį, nes vienos dienos skaičius mažai ką reiškia.{partner && " Matote abu."}</p>
        </>
      )}
      {!tracking && <Start goals={goals} partner={partner?.name ?? null} onDone={reloadGoals} />}
    </Card>
  );
}
