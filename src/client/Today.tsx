import { type FormEvent, type MouseEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { addDays, weekStart } from "../shared/dates.ts";
import { eventsOn } from "../shared/calendar.ts";
import { holiday } from "../shared/holidays.ts";
import type { CalendarData, CalorieData, DayPart, Person, Task, TodayData } from "../shared/types.ts";
import { PARTS } from "../shared/types.ts";
import { stepsText, type Win, type WinsData } from "../shared/wins.ts";
import { EventLine, HolidayLine } from "./Calendar.tsx";
import { Cheered, NotifyCard, waiting } from "./Celebrate.tsx";
import { showFood } from "./Food.tsx";
import { showNext } from "./History.tsx";
import { api, dayText, daysBetween, errorText, num, parseNum, shortDay, today, useData, when } from "./lib.ts";
import { Bar, Card, CodeBox, ErrorText, Heart, Line, Loading, type Mood, Page, Pikis, Ring, Segment, Sheet } from "./ui.tsx";

const EVENING = 19;
/** A different one every day. */
const PURRS = [
  "Pikis murkia iš džiaugsmo.",
  "Iš laimės Pikis laksto ratais po kambarį.",
  "Pikis jau ruošia tau dovaną – pelę.",
  "Iš pasididžiavimo Pikis net prausiasi.",
  "Pikis sako „miau“. Tai reiškia „šaunu“.",
  "Pikis šokinėja nuo sofos ant fotelio.",
  "Pikis iškėlė uodegą lyg vėliavą.",
  "Pikis pritariamai mirkčioja.",
  "Pikis atsivertė pilvu į viršų – tai aukščiausias įvertinimas.",
  "Pikis murkia garsiau už šaldytuvą.",
  "Pikis apie tave parašė savo dienoraštyje.",
  "Pikis sveikina trindamasis tau į kojas.",
  "Pikis išdidžiai seka tau iš paskos.",
  "Pikis jau laukia vakarinio glostymo.",
  "Pikis sako, kad nusipelnei pasnausti.",
  "Pikis atnešė tau savo mėgstamiausią žaislą.",
  "Tavo garbei Pikis minko pagalvę.",
  "Šiandien Pikis – didžiausias tavo gerbėjas.",
  "Pikis tingiai ploja letenėlėmis.",
  "Pikis jau svajoja apie rytojaus pasivaikščiojimą.",
  "Pikis žiūri į tave susižavėjęs.",
  "Pikis sako, kad šiandien nusipelnei medalio.",
  "Pikis tave sveikina: miau!",
  "Šiandien Pikis nemiega – jis švenčia.",
  "Pikis užleido tau geriausią vietą ant sofos.",
  "„Žinojau, kad pavyks“, – sako Pikis.",
  "Iš laimės Pikis pasišiaušė kaip pūkų kamuolys.",
  "Pikis gaudo konfeti.",
  "Pikis tiesia letenėlę – duok penkis!",
  "Šiandien Pikis net leis paglostyti pilvuką.",
];
const purr = () => PURRS[Math.round(Date.parse(today()) / 864e5) % PURRS.length];
/** Pikis is always on your side: he may miss a walk, but he never blames anyone. */
function pikisSays({ steps, stepsGoal, paused }: Person, tasksLeft: number): [Mood, string, string] {
  if (paused) return ["asleep", "Pikis ilsisi", "Pauzė įjungta. Ilsėkis ir tu."];
  const left = stepsGoal - (steps ?? 0);
  if (left <= 0) return ["excited", "Tikslas pasiektas!", tasksLeft ? purr() : `Viskas padaryta. ${purr()}`];
  const more = `Dar ${stepsText(left)}`;
  if (left <= stepsGoal * 0.15) return ["happy", `${more}!`, "Pikis jau laukia prie durų."];
  if (left <= stepsGoal * 0.5) return ["happy", more, "Daugiau nei pusė kelio. Pikis tiki tavimi!"];
  // Without a number it may only be the phone that hasn't sent anything yet.
  if (steps !== null && new Date().getHours() >= EVENING) return ["sad", more, "Pikis pasiilgo pasivaikščiojimo. Gal trumpas ratas?"];
  return ["calm", more, "Pikis eina kartu su tavimi."];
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

const HOLD_MS = 450;
/** Holding a finger still. Scrolling isn't holding, and the tap that ends it doesn't tick anything. */
function useHold(onHold?: () => void) {
  const press = useRef({ timer: 0, x: 0, y: 0, held: false });
  useEffect(() => () => clearTimeout(press.current.timer), []);
  if (!onHold) return {};
  const p = press.current;
  const stop = () => clearTimeout(p.timer);
  const hold = () => {
    stop();
    if (p.held) return;
    p.held = true;
    navigator.vibrate?.(15);
    onHold();
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      stop();
      Object.assign(p, { x: e.clientX, y: e.clientY, held: false, timer: e.button === 0 ? window.setTimeout(hold, HOLD_MS) : 0 });
    },
    onPointerMove: (e: PointerEvent) => Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10 && stop(),
    onPointerUp: stop,
    onPointerCancel: stop,
    // Right click, the menu key, and Android's own long press.
    onContextMenu: (e: MouseEvent) => (e.preventDefault(), hold()),
    onClickCapture: (e: MouseEvent) => {
      if (p.held) e.stopPropagation();
      p.held = false;
    },
  };
}

type ItemProps = { done: boolean; name: string; detail?: string; right?: ReactNode; onTick?: () => void; onHold?: () => void; children?: ReactNode };
/** One line of the checklist. Without onTick the app ticks it by itself. */
function Item({ done, name, detail, right, onTick, onHold, children }: ItemProps) {
  const hold = useHold(onHold);
  return (
    <li>
      <div className="task" data-hold={onHold !== undefined} {...hold}>
        {onTick ? (
          <button type="button" className="tick" aria-pressed={done} aria-label={name} onClick={onTick}>
            {done && <Line name="check" />}
          </button>
        ) : (
          <span className="tick auto" data-done={done} role="img" aria-label={done ? "Atlikta" : "Dar neatlikta"}>
            {done && <Line name="check" />}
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

const EVERY: [number, string][] = [
  [1, "Kasdien"],
  [2, "Kas 2 dienas"],
  [3, "Kas 3 dienas"],
  [7, "Kas savaitę"],
  [14, "Kas 2 savaites"],
  [30, "Kas mėnesį"],
  [0, "Vieną kartą"],
];
const PART_NAMES: Record<DayPart, string> = { "": "Bet kada", morning: "Rytas", day: "Diena", evening: "Vakaras" };
const partNow = (): DayPart => {
  const hour = new Date().getHours();
  return hour < 12 ? "morning" : hour < 17 ? "day" : "evening";
};

/** Folded away until its time comes. */
function Part({ part, done, total, all, children }: { part: DayPart; done: number; total: number; all: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(part === partNow());
  return (
    <details className="part" open={all || open} onToggle={(e) => !all && setOpen(e.currentTarget.open)}>
      <summary>
        {PART_NAMES[part]}
        {total > 0 && <span className="soft">{done === total ? <Line name="check" /> : `${done} iš ${total}`}</span>}
      </summary>
      <ul className="tasks">{children}</ul>
    </details>
  );
}

function AddTask({ onSaved, focus, partner }: { onSaved: () => Promise<void>; focus: boolean; partner: string | null }) {
  const [forPartner, setForPartner] = useState(false);
  const [sent, setSent] = useState("");
  const [name, setName] = useState("");
  const [every, setEvery] = useState(1);
  const [part, setPart] = useState<DayPart>("");
  const [error, setError] = useState("");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSent("");
    if (!name.trim()) return setError("Įrašyk, ką reikia padaryti.");
    try {
      await api("/tasks", "POST", { name, every, part, forPartner });
      setSent(forPartner ? `${partner} gavo: ${name.trim()}` : "");
      setName("");
      await onSaved();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <form className="stack" onSubmit={add}>
      {partner && (
        <Segment
          label="Kam"
          value={forPartner ? "partner" : "me"}
          options={[
            ["me", "Man"],
            ["partner", partner],
          ]}
          // Asking someone is mostly about one thing, once.
          onPick={(who) => (setForPartner(who === "partner"), setEvery(who === "partner" ? 0 : 1))}
        />
      )}
      <div className="inline">
        <input className="input" aria-label="Naujas darbas" autoFocus={focus} placeholder="Pvz., išgerti vitaminus" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn dark">
          Pridėti
        </button>
      </div>
      <div className="two">
        <select className="input" aria-label="Kaip dažnai" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
          {EVERY.map(([n, text]) => (
            <option key={n} value={n}>
              {text}
            </option>
          ))}
        </select>
        <select className="input" aria-label="Kada" value={part} onChange={(e) => setPart(e.target.value as DayPart)}>
          {PARTS.map((p) => (
            <option key={p} value={p}>
              {PART_NAMES[p]}
            </option>
          ))}
        </select>
      </div>
      {sent && (
        <p className="ok" role="status">
          {sent}
        </p>
      )}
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

/** Eaten so far, and what fits the goal. */
function EatenTile({ day }: { day: string }) {
  const { data } = useData<CalorieData>(`/calories?week=${weekStart(day)}&today=${day}`, 60);
  const meals = data?.me.days.find((d) => d.date === day)?.meals;
  const eaten = meals?.reduce((sum, m) => sum + m.kcal, 0);
  const known = meals?.flatMap((m) => m.macros?.protein ?? []) ?? [];
  const guide = data?.me.guide ?? null;
  return (
    <a className="card stat" href="#maistas" onClick={() => showFood("calories")}>
      <span className="soft">Suvalgyta</span>
      <strong>
        {eaten === undefined ? "–" : num(eaten)} <small>kcal</small>
      </strong>
      {guide !== null && eaten !== undefined && <Bar value={eaten} max={guide} color="var(--me)" label="Suvalgyta dalis" />}
      <span className="soft">{guide !== null ? `iš maždaug ${num(guide)}` : "Įrašyti valgį"}</span>
      {known.length > 0 && (
        <span className="soft">
          Baltymai {known.reduce((a, b) => a + b, 0)}
          {data!.me.goals ? ` iš ${data!.me.goals.protein} g` : " g"}
        </span>
      )}
    </a>
  );
}

function PartnerTile({ partner, win }: { partner: Person; win: Win | undefined }) {
  return (
    <section className="card stat" aria-label={partner.name}>
      <span className="soft">{partner.name}</span>
      <strong>
        {partner.steps === null ? "–" : num(partner.steps)} <small>žingsn.</small>
      </strong>
      {win ? (
        <a className="btn joy" href={`#svesti/${win.id}`}>
          <Heart />
          Švęsti
        </a>
      ) : (
        <>
          <Bar value={partner.steps ?? 0} max={partner.stepsGoal} color="var(--you)" label={`${partner.name}: žingsniai`} />
          <span className="soft">{(partner.steps ?? 0) >= partner.stepsGoal ? "Tikslas pasiektas" : `iš ${num(partner.stepsGoal)}`}</span>
        </>
      )}
    </section>
  );
}

export function TodayScreen({ adding }: { adding: boolean }) {
  const day = today();
  const { data, error, reload } = useData<TodayData>(`/today?date=${day}`, 20);
  const calendar = useData<CalendarData>("/events", 60).data;
  const wins = useData<WinsData>("/wins", 20);
  const [editing, setEditing] = useState<Editing>(adding ? "tasks" : "");
  const [failed, setFailed] = useState("");
  const [held, setHeld] = useState<Task | null>(null);
  const [moved, setMoved] = useState<Task | null>(null);
  if (!data) {
    return (
      <Page over={dayText(day)} title="Šiandien">
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const { me, partner } = data;
  // During a pause nobody is asked to train.
  const tasks = data.tasks.filter((t) => !(t.gym && me.paused));
  // With an own rhythm for training, the weekly goal isn't listed a second time.
  const ownGym = [...data.tasks, ...data.laterTasks].some((t) => t.gym);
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

  const monday = weekStart(day);
  const daysLeft = daysBetween(day, addDays(monday, 6)) + 1;
  const gymLeft = Math.max(0, me.workoutsGoal - me.weekWorkouts);
  const trained = me.workout?.finished ?? false;
  const training = me.workout !== null && !trained;
  // A workout can wait until there are only as many days left in the week as workouts.
  const gymMust = trained || training || (gymLeft > 0 && gymLeft >= daysLeft);
  const weigh = data.weightTracked && (!data.weightLogged || day === monday);

  const must = [...(!me.paused && !ownGym && gymMust ? [trained] : []), ...(weigh ? [data.weightLogged] : []), ...tasks.map((t) => t.done)];
  const done = must.filter(Boolean).length;
  const [mood, says, more] = pikisSays(me, must.length - done);
  // This screen is about me, so the partner's own events stay in the calendar, except birthdays.
  const mine = calendar?.events.filter((e) => e.who !== "partner" || e.kind === "birthday") ?? [];
  const plans = [
    { name: "Šiandien", day, events: eventsOn(mine, day) },
    { name: "Rytoj", day: addDays(day, 1), events: eventsOn(mine, addDays(day, 1)) },
  ].filter((p) => p.events.length || holiday(p.day));
  const sorting = editing === "tasks";
  const shown = sorting ? [...tasks, ...data.laterTasks] : tasks;
  const listed = (part: DayPart) => {
    const list = shown.filter((t) => t.part === part);
    return list.map((t: Task, i) => (
      <Item
        key={t.id}
        done={t.done}
        name={t.name}
        detail={sorting ? `${EVERY.find(([n]) => n === t.every)?.[1] ?? ""}${t.notBefore && t.notBefore > day ? `, nuo ${shortDay(t.notBefore)}` : ""}` : t.asked && !t.done ? `${partner?.name ?? ""} prašo` : t.gym && !t.done ? week : undefined}
        onHold={sorting || t.done ? undefined : () => setHeld(t)}
        onTick={t.gym && trained ? undefined : () => change(() => api(`/tasks/${t.id}`, "PUT", { date: day, done: !t.done }))}
        right={
          sorting ? (
            <>
              {i > 0 && (
                <button type="button" className="link" aria-label={`Aukščiau: ${t.name}`} onClick={() => change(() => api("/tasks/swap", "POST", { a: t.id, b: list[i - 1].id }))}>
                  ↑
                </button>
              )}
              <button type="button" className="link remove" aria-label={`Ištrinti: ${t.name}`} onClick={() => change(() => api(`/tasks/${t.id}`, "DELETE"))}>
                Ištrinti
              </button>
            </>
          ) : (
            t.gym &&
            !t.done && (
              <a className="link" href="#sportas">
                {training ? "Tęsti" : "Pradėti"}
              </a>
            )
          )
        }
      />
    ));
  };
  const week = `Šią savaitę ${me.weekWorkouts} iš ${me.workoutsGoal}`;
  return (
    <Page over={dayText(day)} title="Šiandien">
      <ErrorText>{failed || error}</ErrorText>
      {wins.data && <Cheered data={wins.data} reload={wins.reload} />}
      <Card>
        <div className="hero">
          <Ring value={me.steps} goal={me.stepsGoal} />
          <div className="grow">
            <Pikis mood={mood} />
            <h2 className="lift">{says}</h2>
            <p className="soft">{more}</p>
          </div>
        </div>
        <div className="row foot">
          <span className="soft">{data.syncedAt ? `Iš telefono ${when(data.syncedAt)}` : me.steps === null ? "Šiandien dar neįrašyta" : "Įrašyta ranka"}</span>
          <button type="button" className="link" aria-label="Pataisyti žingsnius" onClick={() => toggle("steps")}>
            {editing === "steps" ? "Atšaukti" : me.steps === null ? "Įrašyti" : "Pataisyti"}
          </button>
        </div>
        {editing === "steps" && (
          <StepsEntry
            steps={me.steps}
            onSaved={async () => {
              await reload();
              setEditing("");
            }}
          />
        )}
      </Card>
      <div className={partner ? "two" : "stack"}>
        <EatenTile day={day} />
        {partner && <PartnerTile partner={partner} win={waiting(wins.data)} />}
      </div>
      {partner && <NotifyCard partner={partner.name} asking />}
      <Card>
        <div className="row">
          <h2>Ką padaryti</h2>
          {must.length > 0 && <span className="soft">{`${done} iš ${must.length}`}</span>}
        </div>
        {moved && (
          <div className="row" role="status">
            <span className="soft">{moved.every === 1 ? "Šiandien praleista" : "Perkelta į rytojų"}: {moved.name}</span>
            <button type="button" className="link" onClick={() => change(() => api(`/tasks/${moved.id}/later`, "PUT", { day: null })).then(() => setMoved(null))}>
              Grąžinti
            </button>
          </div>
        )}
        <ul className="tasks">
          {!me.paused && !ownGym && (
            <Item
              done={trained}
              name={me.workout?.name ?? "Treniruotė"}
              detail={gymMust ? week : gymLeft ? `${week}, šiandien nebūtina` : `${week}, tikslas pasiektas`}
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
          {listed("")}
        </ul>
        {PARTS.filter((p) => p && shown.some((t) => t.part === p)).map((p) => {
          const here = tasks.filter((t) => t.part === p);
          return (
            <Part key={p} part={p} done={here.filter((t) => t.done).length} total={here.length} all={sorting}>
              {listed(p)}
            </Part>
          );
        })}
        {editing === "tasks" && <AddTask onSaved={reload} focus={adding} partner={partner?.name ?? null} />}
        {sorting && partner && data.given.length > 0 && (
          <>
            <h2>{partner.name} gavo iš manęs</h2>
            {data.given.map((t) => (
              <div key={t.id} className="line">
                <span className={t.done ? "grow done" : "grow"}>{t.name}</span>
                <button type="button" className="link remove" aria-label={`Ištrinti: ${t.name}`} onClick={() => change(() => api(`/tasks/${t.id}`, "DELETE"))}>
                  <Line name="close" />
                </button>
              </div>
            ))}
          </>
        )}
        <button type="button" className="link" onClick={() => toggle("tasks")}>
          {editing === "tasks" ? "Baigta" : tasks.length ? "Pridėti arba keisti" : "Pridėti savo darbą"}
        </button>
      </Card>
      {plans.length > 0 && (
        <Card>
          {plans.map((p) => (
            <div key={p.name} className="stack tight">
              <div className="row">
                <span className="soft">{p.name}</span>
                {p === plans[0] && (
                  <a className="link" href="#kalendorius">
                    Kalendorius
                  </a>
                )}
              </div>
              {holiday(p.day) && <HolidayLine day={p.day} />}
              {p.events.map((e) => (
                <EventLine key={e.id} event={e} partner={calendar!.partner} />
              ))}
            </div>
          ))}
        </Card>
      )}
      <Card>
        <div className="row">
          <h2>{partner ? "Kartu šią savaitę" : "Šią savaitę"}</h2>
          <span className="soft">
            {num(data.weekSteps)} iš {num(data.weekGoal)}
          </span>
        </div>
        <Bar value={data.weekSteps} max={data.weekGoal} color="var(--brand)" label="Savaitės žingsniai" />
      </Card>
      {!partner && <Invite />}
      {held && (
        <Sheet title={held.name} onClose={() => setHeld(null)}>
          <button
            type="button"
            className="btn dark"
            onClick={() => {
              setHeld(null);
              setMoved(held);
              void change(() => api(`/tasks/${held.id}/later`, "PUT", { day: addDays(day, 1) }));
            }}
          >
            {held.every === 1 ? "Šiandien praleisti" : "Perkelti į rytojų"}
          </button>
        </Sheet>
      )}
    </Page>
  );
}
