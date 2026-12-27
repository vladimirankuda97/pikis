import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarScreen } from "./Calendar.tsx";
import { CelebrateScreen } from "./Celebrate.tsx";
import { FoodScreen, showFood } from "./Food.tsx";
import { GoalsScreen } from "./Goals.tsx";
import { GymScreen } from "./Gym.tsx";
import { showNext } from "./History.tsx";
import { api, errorText, session } from "./lib.ts";
import { Login } from "./Login.tsx";
import { ProgressScreen } from "./Progress.tsx";
import { refreshPush } from "./push.ts";
import { TodayScreen } from "./Today.tsx";
import { Icon, Line, Loading } from "./ui.tsx";

const TABS = [
  ["siandien", "Šiandien", "today"],
  ["kalendorius", "Kalendorius", "calendar"],
  ["maistas", "Maistas", "meals"],
  ["sportas", "Sportas", "gym"],
  ["progresas", "Progresas", "progress"],
] as const;
type Tab = (typeof TABS)[number][0] | "tikslai" | "svesti";

type State = { user: { name: string } | null; fresh: boolean };
const readTab = (): Tab => {
  const id = location.hash.slice(1).split("/")[0];
  return id === "tikslai" || id === "svesti" ? id : (TABS.find(([t]) => t === id)?.[0] ?? "siandien");
};

type What = "meal" | "weight" | "event" | "task" | "receipt" | "gym";
const ADD: [What, string, Tab, "meals" | "weight" | "calendar" | "today" | "gym" | null][] = [
  ["meal", "Valgis", "maistas", "meals"],
  ["receipt", "Čekis", "maistas", null],
  ["weight", "Svoris", "progresas", "weight"],
  ["event", "Įvykis", "kalendorius", "calendar"],
  ["task", "Darbas", "siandien", "today"],
  ["gym", "Treniruotė", "sportas", "gym"],
];

function AddSheet({ onClose, onPick }: { onClose: () => void; onPick: (what: What, tab: Tab) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    <dialog ref={box} className="sheet" aria-labelledby="add-title" onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div className="stack">
        <h2 id="add-title" className="lift">
          Ką pridėti?
        </h2>
        <div className="three">
          {ADD.map(([what, text, tab, icon]) => (
            <button key={what} type="button" className="btn tile" onClick={() => onPick(what, tab)}>
              {icon ? <Icon name={icon} /> : <Line name="receipt" />}
              {text}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={() => box.current?.close()}>
          Uždaryti
        </button>
      </div>
    </dialog>
  );
}

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(readTab);
  const [picking, setPicking] = useState(false);
  /** What was picked under "+". A new number opens the screen afresh, even if it's already there. */
  const [add, setAdd] = useState<{ what: What; tab: Tab; n: number } | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setState(await api<State>("/auth/state"));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
    session.onEnd = () => setState({ user: null, fresh: false });
    const onHash = () => {
      const next = readTab();
      setTab(next);
      setAdd((a) => (a?.tab === next ? a : null));
    };
    // A tapped notification says which screen to open.
    const onNote = (e: MessageEvent) => {
      if (typeof e.data?.hash === "string") location.hash = e.data.hash;
    };
    addEventListener("hashchange", onHash);
    navigator.serviceWorker?.addEventListener("message", onNote);
    return () => {
      removeEventListener("hashchange", onHash);
      navigator.serviceWorker?.removeEventListener("message", onNote);
    };
  }, [load]);

  const signedIn = Boolean(state?.user);
  useEffect(() => {
    if (signedIn) void refreshPush();
  }, [signedIn]);

  useEffect(() => {
    scrollTo(0, 0);
  }, [tab]);

  if (!state) {
    return (
      <main>
        <Loading error={error} retry={load} />
      </main>
    );
  }
  if (!state.user) return <Login fresh={state.fresh} onIn={(user) => setState({ user, fresh: false })} />;
  if (tab === "svesti") return <CelebrateScreen />;

  const pick = (what: What, to: Tab) => {
    if (what === "meal") showFood("calories");
    if (what === "receipt") showFood("money");
    if (what === "weight") showNext("kg");
    setPicking(false);
    setAdd({ what, tab: to, n: (add?.n ?? 0) + 1 });
    location.hash = to;
  };
  const n = add?.n ?? 0;
  return (
    <>
      {tab === "siandien" && <TodayScreen key={n} adding={add?.what === "task"} />}
      {tab === "kalendorius" && <CalendarScreen key={n} adding={add?.what === "event"} />}
      {tab === "maistas" && <FoodScreen key={n} />}
      {tab === "sportas" && <GymScreen />}
      {tab === "progresas" && <ProgressScreen key={n} adding={add?.what === "weight"} />}
      {tab === "tikslai" && <GoalsScreen onOut={load} />}
      <div className="dock">
        <nav aria-label="Pagrindinis meniu">
          {TABS.map(([id, text, icon]) => (
            <a key={id} href={`#${id}`} aria-label={text} aria-current={id === tab ? "page" : undefined}>
              <Icon name={icon} />
              {id === tab && text}
            </a>
          ))}
        </nav>
        <button type="button" className="add" aria-label="Pridėti" onClick={() => setPicking(true)}>
          <Line name="plus" />
        </button>
      </div>
      {picking && <AddSheet onClose={() => setPicking(false)} onPick={pick} />}
    </>
  );
}
