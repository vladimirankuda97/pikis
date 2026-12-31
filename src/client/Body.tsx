import { type FormEvent, useState } from "react";
import { START } from "../shared/dates.ts";
import type { BodyEntry, Goals, Measure } from "../shared/types.ts";
import { api, errorText, num, parseNum, today } from "./lib.ts";
import { ErrorText } from "./ui.tsx";

export const MEASURES: { id: Measure; name: string; unit: string; min: number; max: number }[] = [
  { id: "kg", name: "Svoris", unit: "kg", min: 30, max: 250 },
  { id: "waist", name: "Pilvas", unit: "cm", min: 40, max: 200 },
  { id: "hips", name: "Klubai", unit: "cm", min: 50, max: 200 },
];

const EMPTY = { kg: "", waist: "", hips: "" };
const texts = (e?: BodyEntry) => (e ? { kg: e.kg === null ? "" : num(e.kg), waist: e.waist === null ? "" : num(e.waist), hips: e.hips === null ? "" : num(e.hips) } : EMPTY);

export function EntryForm({ entries, onSaved }: { entries: BodyEntry[]; onSaved: () => Promise<void> }) {
  const entryOf = (date: string) => entries.find((e) => e.date === date);
  const [day, setDay] = useState(today);
  const [text, setText] = useState(() => texts(entryOf(day)));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const old = entryOf(day);

  // Any day can have its own weigh-in. Picking a day shows what is there already.
  const pickDay = (date: string) => {
    if (!date) return;
    setDay(date);
    setText(texts(entryOf(date)));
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
        <input className="input" type="date" aria-label="Diena" min={START} max={today()} value={day} onChange={(e) => pickDay(e.target.value)} />
        <button type="submit" className="btn dark">
          {note || "Įrašyti"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      <p className="soft">Gali pildyti ne viską. Pilvą matuok ties bamba, klubus plačiausioje vietoje. Pirmadienio rytą – savaitės svėrimas. Kitomis dienomis gali svertis kiek nori: jie matysis pasirinkus Savaitė ir nepakeis savaitės svorio.</p>
    </form>
  );
}

/** Shown until this person decides to track, because from then on both people see the numbers. */
export function Start({ goals, partner, onDone }: { goals: Goals; partner: string | null; onDone: () => Promise<void> }) {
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
