import { type FormEvent, useCallback, useEffect, useState } from "react";
import { change, weeklyAverage, type WeightPoint } from "../shared/trend.ts";
import type { Goals, ProgressData, WeightData } from "../shared/types.ts";
import { api, daysBetween, errorText, monthName, num, shortDay, signed, today, useData } from "./lib.ts";
import { Card, Confirm, ErrorText, Loading, Page, Stepper, Who } from "./ui.tsx";
import { createVault, openVault, openWeights, rememberKey, rememberedKey, sealWeight } from "./vault.ts";

const SHARE_DAYS = 28;

function TrendChart({ points }: { points: WeightPoint[] }) {
  const last = points.at(-1)!;
  const shown = points.filter((p) => daysBetween(p.date, last.date) <= 90);
  const line = weeklyAverage(points).slice(-shown.length);
  const all = [...shown, ...line].map((p) => p.kg);
  // At least 2 kg tall, so small daily changes don't look dramatic.
  const mid = (Math.min(...all) + Math.max(...all)) / 2;
  const half = Math.max(1, (Math.max(...all) - Math.min(...all)) / 2);
  const span = Math.max(1, daysBetween(shown[0].date, last.date));
  const x = (p: WeightPoint) => 8 + (daysBetween(shown[0].date, p.date) / span) * 300;
  const y = (p: WeightPoint) => 50 - ((p.kg - mid) / half) * 40;
  return (
    <>
      <svg className="chart" viewBox="0 0 316 100" role="img" aria-label={`Svorio tendencija, dabar ${num(line.at(-1)!.kg)} kg`}>
        <line x1="0" x2="316" y1="99" y2="99" stroke="var(--line)" strokeWidth="1.5" />
        {shown.map((p) => (
          <circle key={p.date} cx={x(p)} cy={y(p)} r="3" fill="#aab4cc" />
        ))}
        <polyline points={line.map((p) => `${x(p)},${y(p)}`).join(" ")} fill="none" stroke="var(--me)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div className="row soft">
        <span>{shortDay(shown[0].date)}</span>
        <span>{shortDay(last.date)}</span>
      </div>
    </>
  );
}

function PassphraseForm({ data, onKey, reload }: { data: WeightData; onKey: (k: CryptoKey) => void; reload: () => Promise<void> }) {
  const [phrase, setPhrase] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isNew = !data.vault;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (isNew && phrase.length < 10) return setError("Bent 10 ženklų. Tinka keli žodžiai.");
    if (isNew && phrase !== again) return setError("Slaptafrazės nesutampa.");
    setBusy(true);
    try {
      if (data.vault) {
        const key = await openVault(phrase, data.vault);
        if (!key) return setError("Slaptafrazė netinka.");
        await rememberKey(data.vault.salt, key);
        onKey(key);
      } else {
        const { key, vault } = await createVault(phrase);
        await api("/weight/vault", "POST", vault);
        await rememberKey(vault.salt, key);
        onKey(key);
        await reload();
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <h2>Mano svoris</h2>
      <p className="soft">
        {isNew
          ? "Svoris užrakinamas tavo telefone, todėl duomenų bazėje lieka tik neįskaitomi įrašai. Jei slaptafrazę pamirši, jų atkurti nepavyks."
          : "Įvesk savo slaptafrazę, kad šiame telefone matytum svorį."}
      </p>
      <form className="stack" onSubmit={submit}>
        <label>
          Slaptafrazė
          <input className="input" type="password" autoComplete={isNew ? "new-password" : "current-password"} value={phrase} onChange={(e) => setPhrase(e.target.value)} required />
        </label>
        {isNew && (
          <label>
            Pakartok slaptafrazę
            <input className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          </label>
        )}
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="btn dark" disabled={busy}>
          {busy ? "Palauk…" : isNew ? "Sukurti slaptafrazę" : "Atrakinti"}
        </button>
      </form>
      {!isNew && (
        <Confirm
          label="Pamiršau slaptafrazę"
          question="Seno svorio atkurti neįmanoma. Ištrinti visus svorio įrašus ir pradėti iš naujo?"
          yes="Ištrinti svorį"
          onYes={async () => {
            try {
              await api("/weight", "DELETE");
              await reload();
            } catch (err) {
              setError(errorText(err));
            }
          }}
        />
      )}
    </Card>
  );
}

function WeightCard() {
  const { data, error, reload } = useData<WeightData>("/weight");
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [points, setPoints] = useState<WeightPoint[] | null>(null);
  const [kg, setKg] = useState(75);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState("");
  const [looked, setLooked] = useState(false);

  const salt = data?.vault?.salt;
  useEffect(() => {
    if (!data) return;
    if (!salt) {
      setKey(null);
      setLooked(true);
      return;
    }
    void rememberedKey(salt).then((k) => {
      if (k) setKey(k);
      setLooked(true);
    });
  }, [salt, data === null]);

  useEffect(() => {
    if (!key || !data) return;
    openWeights(key, data.entries).then(
      (list) => {
        setPoints(list);
        if (list.length) setKg(list.at(-1)!.kg);
      },
      () => setFailed("Dalies svorio įrašų nepavyko atrakinti."),
    );
  }, [key, data]);

  if (!data) return <Loading error={error} retry={reload} />;
  if (!looked) return <Loading error="" retry={reload} />;
  if (!key) return <PassphraseForm data={data} onKey={setKey} reload={reload} />;
  if (!points) return <Loading error={failed} retry={reload} />;

  const day = today();
  const save = async () => {
    setNote("");
    setFailed("");
    try {
      await api(`/weight/${day}`, "PUT", await sealWeight(key, day, kg));
      if (data.shared) {
        const next = [...points.filter((p) => p.date !== day), { date: day, kg }].sort((a, b) => a.date.localeCompare(b.date));
        await api("/weight/share", "PUT", { on: true, deltaKg: change(next, SHARE_DAYS) });
      }
      await reload();
      setNote("Įrašyta");
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const toggleShare = async () => {
    setFailed("");
    try {
      await api("/weight/share", "PUT", { on: !data.shared, deltaKg: data.shared ? null : change(points, SHARE_DAYS) });
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const delta = change(points, 90);
  return (
    <Card>
      <div className="row">
        <h2>Mano svorio tendencija</h2>
        {delta !== null && <strong className="lift">{signed(delta)} kg</strong>}
      </div>
      {points.length > 1 ? <TrendChart points={points} /> : <p className="soft">Tendencija atsiras po kelių įrašų. Vienos dienos skaičius mažai ką reiškia.</p>}
      <div className="weigh">
        <Stepper label="Svoris" unit="kg" value={kg} step={0.1} min={30} max={250} onChange={(n) => (setKg(n), setNote(""))} />
        <button type="button" className="btn dark" onClick={save}>
          {note || "Įrašyti"}
        </button>
      </div>
      <label className="slide">
        <span className="visually-hidden">Greitas svorio parinkimas</span>
        <input type="range" min={30} max={180} step={0.5} value={kg} onChange={(e) => (setKg(Number(e.target.value)), setNote(""))} />
      </label>
      <ErrorText>{failed}</ErrorText>
      <button type="button" className="btn share" aria-pressed={data.shared} onClick={toggleShare}>
        <span>{data.shared ? "Dalinuosi tik tendencija" : "Matau tik aš"}</span>
        <span>{data.shared ? "Paslėpti" : "Dalintis"}</span>
      </button>
    </Card>
  );
}

export function ProgressScreen() {
  const { data, error, reload } = useData<ProgressData>(`/progress?date=${today()}`);
  const goals = useData<Goals>("/goals");
  const reloadAll = useCallback(() => (void reload(), void goals.reload()), [reload, goals.reload]);
  if (!data || !goals.data) {
    return (
      <Page over="Paskutiniai mėnesiai" title="Progresas">
        <Loading error={error || goals.error} retry={reloadAll} />
      </Page>
    );
  }
  const top = Math.max(1, ...data.months.flatMap((m) => [m.me ?? 0, m.partner ?? 0]));
  return (
    <Page over="Paskutiniai mėnesiai" title="Progresas">
      {goals.data.weightMode !== "none" && <WeightCard />}
      <Card>
        <div className="row">
          <h2>Žingsniai per dieną</h2>
          <Who partner={data.partnerName} />
        </div>
        <div className="bars">
          {data.months.map((m) => (
            <div key={m.month}>
              <div className="pair">
                {([["me", m.me], ["you", m.partner]] as const)
                  .filter(([who]) => who === "me" || data.partnerName)
                  .map(([who, v]) => (
                    <div key={who} className="col">
                      <span>{v === null ? "" : num(v / 1000)}</span>
                      <div style={{ height: `${((v ?? 0) / top) * 100}px`, background: `var(--${who})` }} />
                    </div>
                  ))}
              </div>
              <div className="soft">{monthName(m.month)}</div>
            </div>
          ))}
        </div>
        <p className="soft">Mėnesio vidurkis, tūkstančiais.</p>
      </Card>
      <Card>
        <h2>Mano jėga</h2>
        {data.lifts.length === 0 && <p className="soft">Čia matysi, kaip auga tavo svoriai treniruotėse.</p>}
        {data.lifts.map((l) => (
          <div className="line" key={l.name}>
            <span>{l.name}</span>
            <strong>{l.best > l.first ? `${num(l.first, 2)} → ${num(l.best, 2)} kg` : `${num(l.best, 2)} kg`}</strong>
          </div>
        ))}
      </Card>
    </Page>
  );
}
