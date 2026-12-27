import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { templates } from "../shared/templates.ts";
import type { Exercise, SetEntry, Workout } from "../shared/types.ts";
import { ApiError, api, dayText, errorText, num, shortDay, today, useData } from "./lib.ts";
import { Card, Confirm, ErrorText, Loading, NumInput, Page } from "./ui.tsx";

type GymData = { active: Workout | null; recent: Workout[] };
const DRAFT = "pikis-treniruote";
const REST_SECONDS = 90;

const setText = (s: SetEntry) => (s.kg ? `${num(s.kg, 2)} kg × ${s.reps}` : `${s.reps} kart.`);
const doneSets = (w: Workout) => w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

/** Changes made without signal stay on the phone until they reach the server. */
function readDraft(id: string): Exercise[] | null {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
    return d?.id === id ? d.exercises : null;
  } catch {
    return null;
  }
}

function useRest() {
  const [end, setEnd] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!end) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= end) {
        navigator.vibrate?.(300);
        setEnd(0);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [end]);
  const left = end ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
  return { left, start: () => (setNow(Date.now()), setEnd(Date.now() + REST_SECONDS * 1000)), stop: () => setEnd(0) };
}

function ActiveWorkout({ workout, recent, onEnd }: { workout: Workout; recent: Workout[]; onEnd: () => Promise<void> }) {
  const [exercises, setExercises] = useState<Exercise[]>(() => readDraft(workout.id) ?? workout.exercises);
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const rest = useRest();
  const latest = useRef(exercises);
  const saving = useRef(false);

  const send = useCallback(async () => {
    if (saving.current || !readDraft(workout.id)) return;
    saving.current = true;
    const sent = latest.current;
    try {
      await api(`/workouts/${workout.id}`, "PUT", { exercises: sent, finish: false });
      if (latest.current === sent) localStorage.removeItem(DRAFT);
      setStatus(latest.current === sent ? "saved" : "saving");
      setError("");
    } catch (e) {
      setStatus("offline");
      if (e instanceof ApiError && e.status >= 400) setError(errorText(e));
    } finally {
      saving.current = false;
    }
  }, [workout.id]);

  useEffect(() => {
    if (!readDraft(workout.id)) return;
    const soon = setTimeout(send, 600);
    const later = setInterval(send, 10_000);
    addEventListener("online", send);
    return () => {
      clearTimeout(soon);
      clearInterval(later);
      removeEventListener("online", send);
    };
  }, [exercises, send, workout.id]);

  const change = (next: Exercise[]) => {
    latest.current = next;
    localStorage.setItem(DRAFT, JSON.stringify({ id: workout.id, exercises: next }));
    setExercises(next);
    setStatus("saving");
  };
  const edit = (i: number, fn: (e: Exercise) => Exercise) => change(exercises.map((e, j) => (j === i ? fn(e) : e)));
  const editSet = (i: number, n: number, part: Partial<SetEntry>) =>
    edit(i, (e) => ({ ...e, sets: e.sets.map((s, j) => (j === n ? { ...s, ...part } : s)) }));

  const lastTime = (name: string) => {
    for (const w of recent) {
      const sets = w.exercises.find((e) => e.name === name)?.sets.filter((s) => s.done);
      if (sets?.length) return `Praeitą kartą: ${sets.map(setText).join(", ")}`;
    }
    return "Pirmas kartas";
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const before = recent.flatMap((w) => w.exercises).find((x) => x.name.toLowerCase() === name.toLowerCase());
    const sets = (before?.sets ?? Array.from({ length: 3 }, () => ({ kg: 0, reps: 10 }))).map((s) => ({ kg: s.kg, reps: s.reps, done: false }));
    change([...exercises, { name: before?.name ?? name, sets }]);
    setNewName("");
  };

  const finish = async () => {
    try {
      await api(`/workouts/${workout.id}`, "PUT", { exercises: latest.current, finish: true });
      localStorage.removeItem(DRAFT);
      await onEnd();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const drop = async () => {
    try {
      await api(`/workouts/${workout.id}`, "DELETE");
      localStorage.removeItem(DRAFT);
      await onEnd();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const known = [...new Set(recent.flatMap((w) => w.exercises.map((e) => e.name)))];
  return (
    <Page over={dayText(workout.date)} title={workout.name}>
      <p className="soft" aria-live="polite">
        {status === "saved" ? "Viskas išsaugota" : status === "saving" ? "Saugoma…" : "Nėra ryšio. Išsaugota telefone, išsiųsim vėliau."}
      </p>
      {rest.left > 0 && (
        <section className="card rest row" role="timer">
          <h2>Poilsis</h2>
          <strong className="big">
            {Math.floor(rest.left / 60)}:{String(rest.left % 60).padStart(2, "0")}
          </strong>
          <button type="button" className="btn" onClick={rest.stop}>
            Praleisti
          </button>
        </section>
      )}
      {exercises.map((e, i) => (
        <section className="card" key={`${i}-${e.name}`}>
          <div className="row">
            <h2 className="lift">{e.name}</h2>
            <span className="soft">
              {e.sets.filter((s) => s.done).length} iš {e.sets.length}
            </span>
          </div>
          <div className="soft">{lastTime(e.name)}</div>
          {e.sets.map((s, n) => (
            <div className="set" key={n}>
              <span className="small">{n + 1} serija</span>
              <NumInput label={`${e.name}, ${n + 1} serija, kilogramai`} value={s.kg} max={999} onChange={(kg) => editSet(i, n, { kg })} />
              <span className="soft">kg ×</span>
              <NumInput label={`${e.name}, ${n + 1} serija, kartai`} value={s.reps} max={999} whole onChange={(reps) => editSet(i, n, { reps })} />
              <button
                type="button"
                className="btn check"
                aria-pressed={s.done}
                aria-label={`${e.name}, ${n + 1} serija atlikta`}
                onClick={() => {
                  editSet(i, n, { done: !s.done });
                  if (!s.done) rest.start();
                }}
              >
                <svg viewBox="0 0 14 14" width="18" height="18" aria-hidden="true">
                  <path d="M2 7.5 5.5 11 12 3.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
                </svg>
              </button>
            </div>
          ))}
          <div className="row">
            <button type="button" className="link" onClick={() => edit(i, (x) => ({ ...x, sets: [...x.sets, { ...(x.sets.at(-1) ?? { kg: 0, reps: 10 }), done: false }] }))}>
              Pridėti seriją
            </button>
            <button
              type="button"
              className="link quiet"
              onClick={() => (e.sets.length > 1 ? edit(i, (x) => ({ ...x, sets: x.sets.slice(0, -1) })) : change(exercises.filter((_, j) => j !== i)))}
            >
              {e.sets.length > 1 ? "Išimti seriją" : "Išimti pratimą"}
            </button>
          </div>
        </section>
      ))}
      <form className="inline" onSubmit={add}>
        <input className="input" list="pratimai" placeholder="Naujas pratimas" aria-label="Naujas pratimas" maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} />
        <datalist id="pratimai">
          {known.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <button type="submit" className="btn">
          Pridėti
        </button>
      </form>
      <ErrorText>{error}</ErrorText>
      <button type="button" className="btn main" onClick={finish}>
        Baigti treniruotę
      </button>
      <Confirm label="Atšaukti treniruotę" question="Ištrinti šią treniruotę?" yes="Ištrinti" onYes={drop} />
    </Page>
  );
}

export function GymScreen() {
  const { data, error, reload } = useData<GymData>("/workouts");
  const [name, setName] = useState("");
  const [failed, setFailed] = useState("");
  const day = today();
  if (!data) {
    return (
      <Page over={dayText(day)} title="Sportas">
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  if (data.active) return <ActiveWorkout key={data.active.id} workout={data.active} recent={data.recent} onEnd={reload} />;

  const start = async (workout: string) => {
    if (!workout.trim()) return;
    setFailed("");
    try {
      await api("/workouts", "POST", { date: day, name: workout });
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const names = [...new Set([...data.recent.map((w) => w.name), ...Object.keys(templates)])].slice(0, 8);
  return (
    <Page over={dayText(day)} title="Ką sportuojam?">
      <div className="stack">
        {names.map((n) => {
          const last = data.recent.find((w) => w.name === n);
          return (
            <button key={n} type="button" className="btn pick" onClick={() => start(n)}>
              <span>{n}</span>
              <span className="soft">{last ? shortDay(last.date) : "Dar nebandyta"}</span>
            </button>
          );
        })}
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          void start(name);
        }}
      >
        <input className="input" placeholder="Sava treniruotė" aria-label="Savos treniruotės pavadinimas" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn">
          Pradėti
        </button>
      </form>
      <ErrorText>{failed || error}</ErrorText>
      {data.recent.length > 0 && (
        <Card>
          <h2>Paskutinės treniruotės</h2>
          {data.recent.slice(0, 5).map((w) => (
            <div className="line" key={w.id}>
              <span className="strong">{w.name}</span>
              <span className="soft">
                {shortDay(w.date)}, serijų: {doneSets(w)}
              </span>
            </div>
          ))}
        </Card>
      )}
    </Page>
  );
}
