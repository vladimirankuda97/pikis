import { type FormEvent, useState } from "react";
import { weekStart } from "../shared/dates.ts";
import type { Person, TodayData } from "../shared/types.ts";
import { showNext } from "./History.tsx";
import { api, dayText, errorText, num, parseNum, today, useData, when } from "./lib.ts";
import { Bar, Card, CodeBox, ErrorText, Icon, Loading, Page, Pikis, Who } from "./ui.tsx";

/** Pikis is always on your side: never sad, never disappointed. */
function pikisSays(me: Person) {
  if (me.paused) return "Pikis ilsisi kartu su tavimi.";
  if (me.steps !== null && me.steps >= me.stepsGoal) return "Pikis murkia: dienos tikslas pasiektas!";
  if (me.workout?.finished) return "Pikis sužavėtas: treniruotė atlikta!";
  if (me.steps === null) return "Pikis laukia tavo žingsnių.";
  return "Pikis eina kartu su tavimi.";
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

function StepsRow({ person, label, color }: { person: Person; label: string; color: string }) {
  return (
    <div className="stack tight">
      <div className="row">
        <span className="small">{person.paused ? `${label}, pauzė` : `${label}, tikslas ${num(person.stepsGoal)}`}</span>
        <strong className="big">{person.steps === null ? "–" : num(person.steps)}</strong>
      </div>
      <Bar value={person.steps ?? 0} max={person.stepsGoal} color={color} label={`${label}: žingsniai`} />
    </div>
  );
}

function GymCell({ person, label }: { person: Person; label: string }) {
  return (
    <div>
      <div className="small">{label}</div>
      <div className="strong">{person.workout?.name ?? "Šiandien nieko"}</div>
      <div className="soft">
        {person.workout && (person.workout.finished ? "Atlikta. " : "Vyksta. ")}
        Savaitė: {person.weekWorkouts} iš {person.workoutsGoal}
      </div>
    </div>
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
  const [editing, setEditing] = useState(false);
  if (!data) {
    return (
      <Page over={dayText(day)} title="Šiandien">
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const { me, partner } = data;
  return (
    <Page over={dayText(day)} title="Šiandien" right={<Who partner={partner?.name ?? null} />}>
      <div className="says">
        <Pikis asleep={me.paused} />
        <p>{pikisSays(me)}</p>
      </div>
      <ErrorText>{error}</ErrorText>
      <Card>
        <div className="row">
          <h2 className="titled">
            <Icon name="steps" />
            Žingsniai
          </h2>
          <button type="button" className="link" onClick={() => setEditing(!editing)}>
            {editing ? "Atšaukti" : me.steps === null ? "Įrašyti mano" : "Pataisyti mano"}
          </button>
        </div>
        {editing && (
          <StepsEntry
            steps={me.steps}
            onSaved={async () => {
              await reload();
              setEditing(false);
            }}
          />
        )}
        {data.syncedAt && <p className="soft">Iš telefono gauta {when(data.syncedAt)}</p>}
        <StepsRow person={me} label="Aš" color="var(--me)" />
        {partner && <StepsRow person={partner} label={partner.name} color="var(--you)" />}
      </Card>
      <Card>
        <div className="row">
          <h2>{partner ? "Kartu šią savaitę" : "Šią savaitę"}</h2>
          <span className="soft">iš {num(data.weekGoal)}</span>
        </div>
        <div>
          <strong className="big">{num(data.weekSteps)}</strong> <span className="small">žingsnių</span>
        </div>
        <Bar value={data.weekSteps} max={data.weekGoal} color="var(--ink)" label="Savaitės žingsniai" />
      </Card>
      <Card>
        <h2 className="titled">
          <Icon name="gym" />
          Treniruotės
        </h2>
        <div className={partner ? "two" : ""}>
          <GymCell person={me} label="Aš" />
          {partner && <GymCell person={partner} label={partner.name} />}
        </div>
      </Card>
      {data.weightTracked && (
        <section className="card row">
          <div>
            <h2 className="titled">
              <Icon name="weight" />
              Svoris ir apimtys
            </h2>
            <div className="soft">{data.weightLogged ? "Šiandien įrašyta" : weekStart(day) === day ? "Šiandien svėrimosi diena" : "Sveriamės pirmadieniais"}</div>
          </div>
          <a className="btn" href="#progresas" onClick={() => showNext("kg")}>
            {data.weightLogged ? "Žiūrėti" : "Įrašyti"}
          </a>
        </section>
      )}
      {!partner && <Invite />}
      <a className="btn main" href="#sportas">
        {me.workout && !me.workout.finished ? "Tęsti treniruotę" : "Pradėti treniruotę"}
      </a>
    </Page>
  );
}
