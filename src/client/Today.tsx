import { type FormEvent, type ReactNode, useState } from "react";
import { addDays, weekStart } from "../shared/dates.ts";
import { eventsOn } from "../shared/calendar.ts";
import { holiday } from "../shared/holidays.ts";
import type { CalendarData, TodayData } from "../shared/types.ts";
import { EventLine, HolidayLine, isBirthday } from "./Calendar.tsx";
import { showNext } from "./History.tsx";
import { api, dayText, daysBetween, errorText, num, parseNum, today, useData, when } from "./lib.ts";
import { Bar, Card, CodeBox, ErrorText, Icon, Loading, Page, Pikis, Segment } from "./ui.tsx";

/** Pikis is always on your side: never sad, never disappointed. */
function pikisSays(left: number, total: number, paused: boolean) {
  if (total === 0) return paused ? "Pikis ilsisi kartu su tavimi." : "Šiandien nieko nebūtina. Pikis snaudžia.";
  if (left === 0) return "Pikis murkia: viskas padaryta!";
  if (left === total) return "Pikis eina kartu su tavimi.";
  return left === 1 ? "Liko tik vienas. Pikis tiki tavimi!" : `Jau ${total - left} iš ${total}. Pikis džiaugiasi!`;
}

function StepsEntry({ steps, onSaved }: { steps: number | null; onSaved: () => Promise<void> }) {
  const [text, setText] = useState(steps === null ? "" : String(steps));
  const [error, setError] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const count = parseNum(text);
    if (count === null || !Number.isInteger(count) || count > 100_000) return setError("Įrašyk žingsnių skaičių, pvz., 8240.");
    try {
      await api("/steps", "PUT", { date: today(), count });
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form onSubmit={save}>
      <div className="inline">
        <input className="input" inputMode="numeric" aria-label="Mano žingsniai šiandien" placeholder="Žingsniai šiandien" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        <button type="submit" className="btn dark">
          Įrašyti
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

type Editing = "" | "steps" | "tasks";

type ItemProps = { done: boolean; name: string; detail?: string; right?: ReactNode; onTick?: () => void; children?: ReactNode };
/** One line of the checklist. Without onTick the app ticks it by itself. */
function Item({ done, name, detail, right, onTick, children }: ItemProps) {
  return (
    <li>
      <div className="task">
        {onTick ? (
          <button type="button" className="tick" aria-pressed={done} aria-label={name} onClick={onTick}>
            {done && "✓"}
          </button>
        ) : (
          <span className="tick auto" data-done={done} role="img" aria-label={done ? "Atlikta" : "Dar neatlikta"}>
            {done && "✓"}
          </span>
        )}
        <div className="grow">
          <div className={done ? "strong done" : "strong"}>{name}</div>
          {detail && <div className="soft">{detail}</div>}
        </div>
        {right}
      </div>
      {children}
    </li>
  );
}

function AddTask({ onSaved }: { onSaved: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [daily, setDaily] = useState(true);
  const [error, setError] = useState("");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) return setError("Įrašyk, ką reikia padaryti.");
    try {
      await api("/tasks", "POST", { name, daily });
      setName("");
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="stack" onSubmit={add}>
      <div className="inline">
        <input className="input" aria-label="Naujas darbas" placeholder="Pvz., išgerti vitaminus" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn dark">
          Pridėti
        </button>
      </div>
      <div className="quiet">
        <Segment
          label="Kaip dažnai"
          value={daily ? "daily" : "once"}
          options={[
            ["daily", "Kasdien"],
            ["once", "Vieną kartą"],
          ]}
          onPick={(v) => setDaily(v === "daily")}
        />
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

function Invite() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const create = async () => {
    try {
      setCode((await api<{ code: string }>("/auth/code/partner", "POST")).code);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Card>
      <h2>Pikis skirtas dviem</h2>
      {code ? (
        <CodeBox code={code} invite />
      ) : (
        <button type="button" className="btn" onClick={create}>
          Pakviesti antrą žmogų
        </button>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

export function TodayScreen() {
  const day = today();
  const { data, error, reload } = useData<TodayData>(`/today?date=${day}`, 20);
  const calendar = useData<CalendarData>("/events", 60).data;
  const [editing, setEditing] = useState<Editing>("");
  const [failed, setFailed] = useState("");
  if (!data) {
    return (
      <Page over={dayText(day)} title="Šiandien">
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const { me, partner, tasks } = data;
  const change = async (work: () => Promise<unknown>) => {
    setFailed("");
    try {
      await work();
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const toggle = (id: Editing) => setEditing(editing === id ? "" : id);

  const stepsDone = me.steps !== null && me.steps >= me.stepsGoal;
  const monday = weekStart(day);
  const daysLeft = daysBetween(day, addDays(monday, 6)) + 1;
  const gymLeft = Math.max(0, me.workoutsGoal - me.weekWorkouts);
  const trained = me.workout?.finished ?? false;
  const training = me.workout !== null && !trained;
  // A workout can wait until there are only as many days left in the week as workouts.
  const gymMust = trained || training || (gymLeft > 0 && gymLeft >= daysLeft);
  const weigh = data.weightTracked && (!data.weightLogged || day === monday);

  const must = [...(me.paused ? [] : [stepsDone, ...(gymMust ? [trained] : [])]), ...(weigh ? [data.weightLogged] : []), ...tasks.map((t) => t.done)];
  const left = must.filter((done) => !done).length;
  // This screen is about me, so the partner's own events stay in the calendar, except birthdays.
  const mine = calendar?.events.filter((e) => e.who !== "partner" || isBirthday(e)) ?? [];
  const plans = [
    { name: "Šiandien", day, events: eventsOn(mine, day) },
    { name: "Rytoj", day: addDays(day, 1), events: eventsOn(mine, addDays(day, 1)) },
  ].filter((p) => p.events.length || holiday(p.day));
  const week = `Šią savaitę ${me.weekWorkouts} iš ${me.workoutsGoal}`;
  return (
    <Page over={dayText(day)} title="Šiandien" right={must.length > 0 && <strong className="big">{`${must.length - left} iš ${must.length}`}</strong>}>
      <div className="says">
        <Pikis asleep={must.length === 0} />
        <p>{pikisSays(left, must.length, me.paused)}</p>
      </div>
      <ErrorText>{failed || error}</ErrorText>
      <Card>
        <div className="row">
          <h2>Ką padaryti</h2>
          <button type="button" className="link" onClick={() => toggle("tasks")}>
            {editing === "tasks" ? "Baigta" : "Keisti"}
          </button>
        </div>
        <ul className="tasks">
          {!me.paused && (
            <Item
              done={stepsDone}
              name={`${num(me.stepsGoal)} žingsnių`}
              detail={data.syncedAt ? `Iš telefono gauta ${when(data.syncedAt)}` : undefined}
              right={
                <button type="button" className="link" aria-label="Pataisyti žingsnius" onClick={() => toggle("steps")}>
                  {editing === "steps" ? "Atšaukti" : me.steps === null ? "Įrašyti" : num(me.steps)}
                </button>
              }
            >
              <Bar value={me.steps ?? 0} max={me.stepsGoal} color="var(--me)" label="Mano žingsniai" />
              {editing === "steps" && (
                <StepsEntry
                  steps={me.steps}
                  onSaved={async () => {
                    await reload();
                    setEditing("");
                  }}
                />
              )}
            </Item>
          )}
          {!me.paused && gymMust && (
            <Item
              done={trained}
              name={me.workout?.name ?? "Treniruotė"}
              detail={week}
              right={
                !trained && (
                  <a className="link" href="#sportas">
                    {training ? "Tęsti" : "Pradėti"}
                  </a>
                )
              }
            />
          )}
          {weigh && (
            <Item
              done={data.weightLogged}
              name="Svoris ir apimtys"
              detail={day === monday ? "Šiandien svėrimosi diena" : "Šią savaitę dar neįrašyta"}
              right={
                <a className="link" href="#progresas" onClick={() => showNext("kg")}>
                  {data.weightLogged ? "Žiūrėti" : "Įrašyti"}
                </a>
              }
            />
          )}
          {tasks.map((t) => (
            <Item
              key={t.id}
              done={t.done}
              name={t.name}
              onTick={() => change(() => api(`/tasks/${t.id}`, "PUT", { date: day, done: !t.done }))}
              right={
                editing === "tasks" && (
                  <button type="button" className="link remove" aria-label={`Ištrinti: ${t.name}`} onClick={() => change(() => api(`/tasks/${t.id}`, "DELETE"))}>
                    Ištrinti
                  </button>
                )
              }
            />
          ))}
        </ul>
        {editing === "tasks" ? (
          <AddTask onSaved={reload} />
        ) : (
          <button type="button" className="btn" onClick={() => setEditing("tasks")}>
            + Pridėti savo darbą
          </button>
        )}
      </Card>
      {plans.length > 0 && (
        <Card>
          <div className="row">
            <h2 className="titled">
              <Icon name="calendar" />
              Planai
            </h2>
            <a className="link" href="#kalendorius">
              Kalendorius
            </a>
          </div>
          {plans.map((p) => (
            <div key={p.name} className="stack tight">
              <div className="soft">{p.name}</div>
              {holiday(p.day) && <HolidayLine day={p.day} />}
              {p.events.map((e) => (
                <EventLine key={e.id} event={e} partner={calendar!.partner} />
              ))}
            </div>
          ))}
        </Card>
      )}
      {!me.paused && !gymMust && (
        <section className="card row">
          <div>
            <h2 className="titled">
              <Icon name="gym" />
              Treniruotė
            </h2>
            <div className="soft">{gymLeft ? `${week}. Šiandien nebūtina.` : `${week}. Tikslas pasiektas!`}</div>
          </div>
          <a className="btn" href="#sportas">
            Pradėti
          </a>
        </section>
      )}
      <Card>
        <div className="row">
          <h2>{partner ? "Kartu šią savaitę" : "Šią savaitę"}</h2>
          <span className="soft">
            {num(data.weekSteps)} iš {num(data.weekGoal)}
          </span>
        </div>
        <Bar value={data.weekSteps} max={data.weekGoal} color="var(--ink)" label="Savaitės žingsniai" />
      </Card>
      {!partner && <Invite />}
    </Page>
  );
}
