import { useEffect, useState } from "react";
import type { CalendarData, Goals } from "../shared/types.ts";
import { NotifyCard } from "./Celebrate.tsx";
import { addDays } from "../shared/dates.ts";
import { api, errorText, parseNum, today, useData } from "./lib.ts";
import { turnOff } from "./push.ts";
import { SyncCard } from "./Sync.tsx";
import { Card, CodeBox, Confirm, ErrorText, Loading, Page, Segment, Stepper } from "./ui.tsx";

const HINTS: Record<Goals["weightMode"], string> = {
  lose: "Ramus tempas: iki 0,5 kg per savaitę. Jei nori greičiau, pirma pasitark su gydytoju.",
  keep: "Stebim tik tai, ar svoris laikosi panašus.",
  none: "Tavo svorio ir apimčių niekam nerodom. Lieka žingsniai ir sportas.",
};

function Account({ onOut }: { onOut: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const attempt = async (work: () => Promise<void>) => {
    setError("");
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const leave = () => {
    localStorage.clear();
    location.hash = "";
    onOut();
  };
  const download = async () => {
    const data = await api("/export");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "pikis-mano-duomenys.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  return (
    <Card>
      <h2>Mano paskyra</h2>
      {code ? (
        <CodeBox code={code} invite={false} />
      ) : (
        <button type="button" className="btn" onClick={() => attempt(async () => setCode((await api<{ code: string }>("/auth/code/device", "POST")).code))}>
          Pridėti kitą įrenginį
        </button>
      )}
      <div className="two">
        <button type="button" className="btn" onClick={() => attempt(download)}>
          Atsisiųsti duomenis
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            attempt(async () => {
              await turnOff().catch(() => {}); // Someone signed out gets no more notifications.
              await api("/auth/logout", "POST");
              leave();
            })
          }
        >
          Atsijungti
        </button>
      </div>
      <Confirm
        label="Ištrinti mano paskyrą"
        question="Bus ištrinta tavo paskyra ir visi tavo įrašai. Atkurti nepavyks."
        yes="Ištrinti viską"
        onYes={() =>
          attempt(async () => {
            await api("/me", "DELETE");
            leave();
          })
        }
      />
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}

export function GoalsScreen({ onOut }: { onOut: () => void }) {
  const { data, error, reload } = useData<Goals>("/goals");
  const partner = useData<CalendarData>("/events").data?.partner ?? null;
  const [draft, setDraft] = useState<Goals | null>(null);
  const [state, setState] = useState<"" | "saved" | "changed">("");
  const [failed, setFailed] = useState("");
  const [kgText, setKgText] = useState("");
  // Coming back to the app must not wipe changes that aren't saved yet.
  useEffect(() => {
    if (state === "changed") return;
    setDraft(data);
    setKgText(data?.targetKg == null ? "" : String(data.targetKg).replace(".", ","));
  }, [data]);

  if (!draft) {
    return (
      <Page over="Kiekvienas renkasi sau" title="Mano tikslai">
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const set = (part: Partial<Goals>) => {
    setDraft({ ...draft, ...part });
    setState("changed");
  };
  const save = async () => {
    setFailed("");
    const losing = draft.weightMode === "lose";
    if (losing && kgText.trim() && draft.targetKg === null) return setFailed("Norimą svorį įrašyk skaičiumi, pvz., 90 arba 62,5.");
    if (losing && (draft.targetKg === null) !== (draft.targetDate === null)) return setFailed("Įrašyk ir norimą svorį, ir datą. Arba ištrink abu.");
    try {
      const { hasPartner: _, ...goals } = draft;
      await api("/goals", "PUT", losing ? goals : { ...goals, targetKg: null, targetDate: null });
      setState("saved");
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  return (
    <Page over="Kiekvienas renkasi sau" title="Mano tikslai">
      <section className="card row">
        <h2>Žingsniai per dieną</h2>
        <Stepper label="Žingsniai per dieną" value={draft.steps} step={500} min={1000} max={30_000} onChange={(steps) => set({ steps })} />
      </section>
      <section className="card row">
        <h2>Treniruotės per savaitę</h2>
        <Stepper label="Treniruotės per savaitę" value={draft.workouts} step={1} min={1} max={6} onChange={(workouts) => set({ workouts })} />
      </section>
      <Card>
        <h2>Svoris</h2>
        <Segment
          label="Svorio tikslas"
          value={draft.weightMode}
          options={[
            ["lose", "Mesti"],
            ["keep", "Išlaikyti"],
            ["none", "Nesekti"],
          ]}
          onPick={(weightMode) => set({ weightMode })}
        />
        {draft.weightMode === "lose" && (
          <div className="two">
            <label>
              Norimas svoris, kg
              <input
                className="input"
                inputMode="decimal"
                placeholder="Nebūtina"
                value={kgText}
                onChange={(e) => {
                  setKgText(e.target.value);
                  set({ targetKg: e.target.value.trim() ? parseNum(e.target.value) : null });
                }}
              />
            </label>
            <label>
              Iki kada
              <input className="input" type="date" min={addDays(today(), 7)} value={draft.targetDate ?? ""} onChange={(e) => set({ targetDate: e.target.value || null })} />
            </label>
          </div>
        )}
        <p className="soft hint">
          {draft.weightMode === "lose" && draft.targetKg !== null && draft.targetDate
            ? "Kalorijose kasdien matysi, kiek valgyti ir kiek judėti, kad spėtum. Po kiekvieno svėrimo skaičiai persiskaičiuoja."
            : HINTS[draft.weightMode]}
        </p>
      </Card>
      <section className="card row">
        <div>
          <h2>{draft.hasPartner ? "Mūsų bendras tikslas" : "Savaitės tikslas"}</h2>
          <div className="soft">Žingsniai per savaitę</div>
        </div>
        <Stepper label="Žingsniai per savaitę" value={draft.weeklySteps} step={5000} min={5000} max={500_000} onChange={(weeklySteps) => set({ weeklySteps })} />
      </section>
      <Card>
        <h2>Sergi ar atostogauji?</h2>
        <button type="button" className="btn" aria-pressed={draft.paused} onClick={() => set({ paused: !draft.paused })}>
          {draft.paused ? "Pauzė įjungta" : "Įjungti pauzę"}
        </button>
        <p className="soft">Per pauzę progresas niekur nedingsta.</p>
      </Card>
      <ErrorText>{failed}</ErrorText>
      <button type="button" className="btn main" onClick={save} disabled={state !== "changed"}>
        {state === "saved" ? "Išsaugota" : "Išsaugoti"}
      </button>
      <NotifyCard partner={partner} />
      <SyncCard />
      <Account onOut={onOut} />
    </Page>
  );
}
