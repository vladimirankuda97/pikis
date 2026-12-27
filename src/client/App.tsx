import { useCallback, useEffect, useState } from "react";
import { CalendarScreen } from "./Calendar.tsx";
import { FoodScreen } from "./Food.tsx";
import { GoalsScreen } from "./Goals.tsx";
import { GymScreen } from "./Gym.tsx";
import { api, errorText, session } from "./lib.ts";
import { Login } from "./Login.tsx";
import { ProgressScreen } from "./Progress.tsx";
import { TodayScreen } from "./Today.tsx";
import { Icon, Loading } from "./ui.tsx";

const TABS = [
  ["siandien", "Šiandien", "today"],
  ["kalendorius", "Kalendorius", "calendar"],
  ["maistas", "Maistas", "meals"],
  ["sportas", "Sportas", "gym"],
  ["progresas", "Progresas", "progress"],
  ["tikslai", "Tikslai", "goals"],
] as const;
export type Tab = (typeof TABS)[number][0];

type State = { user: { name: string } | null; fresh: boolean };
const readTab = (): Tab => TABS.find(([id]) => `#${id}` === location.hash)?.[0] ?? "siandien";

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>(readTab);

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
    const onHash = () => setTab(readTab());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, [load]);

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

  return (
    <>
      {tab === "siandien" && <TodayScreen />}
      {tab === "kalendorius" && <CalendarScreen />}
      {tab === "maistas" && <FoodScreen />}
      {tab === "sportas" && <GymScreen />}
      {tab === "progresas" && <ProgressScreen />}
      {tab === "tikslai" && <GoalsScreen onOut={load} />}
      <nav aria-label="Pagrindinis meniu">
        {TABS.filter(([id]) => id !== "tikslai").map(([id, text, icon]) => (
          <a key={id} href={`#${id}`} aria-current={id === tab ? "page" : undefined}>
            <Icon name={icon} />
            {text}
          </a>
        ))}
      </nav>
    </>
  );
}
