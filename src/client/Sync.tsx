import { type ReactNode, useEffect, useState } from "react";
import type { SyncState } from "../shared/types.ts";
import { api, errorText, useData, when } from "./lib.ts";
import { Card, Confirm, ErrorText, Loading, Segment } from "./ui.tsx";

type Phone = "iphone" | "samsung";
const KEY = "pikis-raktas";
const ANDROID_APP = "https://f-droid.org/packages/com.owen282000.lifedashboard/";

function Copy({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
      setFailed(false);
    } catch {
      setFailed(true); // Show all of it, so it can be selected by hand.
    }
  };
  return (
    <div className="copy">
      <div>
        <div className="soft">{label}</div>
        <code>{secret && !failed ? `${value.slice(0, 11)}…` : value}</code>
      </div>
      <button type="button" className="btn" onClick={copy} aria-label={`Kopijuoti: ${label}`}>
        {done ? "Yra!" : "Kopijuoti"}
      </button>
    </div>
  );
}

const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>;

function IphoneSteps({ url, header }: { url: ReactNode; header: ReactNode }) {
  return (
    <ol className="steps">
      <li>
        Atidaryk <B>Shortcuts</B> ir paspausk <B>+</B>.
      </li>
      <li>
        Pridėk veiksmą <B>Find Health Samples</B>. Nustatyk: Type is <B>Steps</B>, Start Date is in the last <B>7 days</B>, Group By <B>Day</B>.
        <div className="soft">Jei nešioji laikrodį („Apple Watch“, „Amazfit“ ir pan.), pridėk dar vieną filtrą: Source is laikrodis arba jo programėlė, pvz., „Zepp“. Kitaip žingsniai gali būti suskaičiuoti dukart.</div>
      </li>
      <li>
        Pridėk veiksmą <B>Get Contents of URL</B> ir įklijuok adresą:
        {url}
        <div className="soft">Jei ten jau įrašyta Health Samples, ištrink. Turi likti tik adresas.</div>
      </li>
      <li>
        Išskleisk veiksmą (rodyklė). Method: <B>POST</B>. Prie Headers pridėk pavadinimą <B>Authorization</B>, o kaip reikšmę įklijuok raktą:
        {header}
        <div className="soft">Prie Headers turi būti tik ši viena eilutė. Health Samples čia nededam, kitaip gausi klaidą „400 Bad Request“.</div>
      </li>
      <li>
        Žemiau, prie Request Body, pasirink <B>JSON</B>. Ten pridėk du <B>Text</B> laukus:
        <ul>
          <li>
            <B>dates</B>: įdėk kintamąjį Health Samples, paliesk jį ir pasirink <B>Start Date</B>, o formatą <B>ISO 8601</B>.
          </li>
          <li>
            <B>steps</B>: įdėk kintamąjį Health Samples, paliesk jį ir pasirink <B>Value</B>.
          </li>
        </ul>
      </li>
      <li>
        Paspausk <B>▶</B> ir viską leisk. Čia apačioje turi atsirasti „Veikia“.
      </li>
      <li>
        Kad veiktų pats: skiltis <B>Automation</B>, tada <B>+</B>, <B>App</B>, pasirink programėlę, kurią atidarai kasdien, <B>Is Opened</B>, <B>Run Immediately</B> ir pasirink šį Shortcut.
        <div className="soft">Taip telefonas tikrai bus atrakintas. Užrakintas „iPhone“ sveikatos duomenų neduoda.</div>
      </li>
    </ol>
  );
}

function SamsungSteps({ url, header }: { url: ReactNode; header: ReactNode }) {
  return (
    <ol className="steps">
      <li>
        „Samsung Health“: <B>Settings</B>, tada <B>Health Connect</B>. Leisk dalintis žingsniais (Steps).
      </li>
      <li>
        Įdiek nemokamą programėlę{" "}
        <a href={ANDROID_APP} target="_blank" rel="noreferrer">
          Life Dashboard Companion
        </a>{" "}
        iš „F-Droid“.
      </li>
      <li>
        Joje pasirink <B>Use your own server</B> arba <B>Add destination</B> ir įklijuok adresą:
        {url}
      </li>
      <li>
        Prie <B>Headers</B> pridėk pavadinimą <B>Authorization</B>, o kaip reikšmę įklijuok raktą:
        {header}
        <div className="soft">Kopijuok tik mygtuku, nes ekrane matosi ne visas raktas. Klaida „401“ reiškia, kad raktas įklijuotas neteisingai.</div>
      </li>
      <li>
        Paspausk <B>Send test</B>. Čia apačioje turi atsirasti „Veikia“.
      </li>
      <li>
        Prie siunčiamų duomenų palik <B>Steps</B> (ir <B>Weight</B>, jei nori svorio) ir leisk skaityti fone.
      </li>
      <li>
        Telefono nustatymuose: <B>Apps</B>, <B>Life Dashboard</B>, <B>Battery</B>, <B>Unrestricted</B>. Kitaip „Samsung“ ją sustabdys.
      </li>
      <li>
        Paspausk <B>Sync Now</B> ir pasižiūrėk į „Šiandien“.
      </li>
    </ol>
  );
}

function WeightHelp({ phone }: { phone: Phone }) {
  return (
    <details>
      <summary>Kaip gauti ir svorį</summary>
      {phone === "iphone" ? (
        <ol className="steps">
          <li>
            „Zepp“ (arba kitoje svarstyklių programėlėje) leisk rašyti svorį į „Apple Health“. Tada pažiūrėk, ar jis matosi: <B>Health</B>, <B>Body Measurements</B>, <B>Weight</B>.
          </li>
          <li>
            <B>Shortcuts</B> programėlėje palaikyk pirštą ant žingsnių Shortcut, pasirink <B>Duplicate</B> ir pavadink „Pikis svoris“.
          </li>
          <li>
            Kopijoje, prie <B>Find Health Samples</B>, pakeisk Type į <B>Weight</B>, o Group By į <B>None</B>. Laikotarpis lieka <B>7 days</B>. Jei buvo Source filtras, ištrink.
          </li>
          <li>
            Prie Request Body pakeisk pavadinimą <B>steps</B> į <B>weights</B>. Visa kita palik.
          </li>
          <li>
            Paspausk <B>▶</B> ir leisk. Atsakyme turi būti <B>weights</B> ir skaičius, didesnis už 0.
          </li>
          <li>
            Kad veiktų pats: <B>Automation</B>, <B>+</B>, <B>App</B>, pasirink „Zepp“, <B>Is Closed</B>, <B>Run Immediately</B> ir „Pikis svoris“.
          </li>
        </ol>
      ) : (
        <ol className="steps">
          <li>
            „Samsung Health“: <B>Settings</B>, <B>Health Connect</B>. Prie rašymo (write) leisk ir <B>Weight</B>.
          </li>
          <li>
            „Life Dashboard“: <B>Health</B>, <B>What to send</B>. Įjunk <B>Weight</B> ir leisk jį skaityti.
          </li>
          <li>
            Paspausk <B>Sync Now</B>. Senesniam svoriui naudok <B>Backfill</B>.
          </li>
        </ol>
      )}
      <p className="soft">Svoris įsirašys tik tada, kai tikslas yra „Mesti“ arba „Išlaikyti“. Pilvą ir klubus vis tiek įrašyk ranka.</p>
    </details>
  );
}

export function SyncCard() {
  const { data, error, reload } = useData<SyncState>("/sync");
  const [phone, setPhone] = useState<Phone>(/iPhone|iPad/.test(navigator.userAgent) ? "iphone" : "samsung");
  // Kept on the phone until "Baigta", because switching to another app can reload this one.
  const [key, setKeyState] = useState(() => localStorage.getItem(KEY) ?? "");
  const setKey = (k: string) => {
    if (k) localStorage.setItem(KEY, k);
    else localStorage.removeItem(KEY);
    setKeyState(k);
  };
  const [failed, setFailed] = useState("");

  // While the instructions are open, notice the first message from the phone.
  useEffect(() => {
    if (!key) return;
    const timer = setInterval(reload, 5000);
    return () => clearInterval(timer);
  }, [key, reload]);

  if (!data) {
    return (
      <Card>
        <h2>Automatiniai žingsniai</h2>
        <Loading error={error} retry={reload} />
      </Card>
    );
  }
  const attempt = async (work: () => Promise<void>) => {
    setFailed("");
    try {
      await work();
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const create = () => attempt(async () => setKey((await api<{ key: string }>("/sync/key", "POST")).key));
  const off = () =>
    attempt(async () => {
      await api("/sync/key", "DELETE");
      setKey("");
    });

  const Steps = phone === "iphone" ? IphoneSteps : SamsungSteps;
  return (
    <Card>
      <h2>Automatiniai žingsniai</h2>
      {data.lastAt ? (
        <p className="ok" role="status">
          Veikia. Paskutinį kartą gauta {when(data.lastAt)}.
        </p>
      ) : (
        <p className="soft" role="status">
          {data.connected ? "Dar nieko negauta iš telefono." : "Telefonas gali pats siųsti žingsnius iš „Apple Health“ arba „Samsung Health“."}
        </p>
      )}
      {!key && data.connected && (
        <Confirm label="Sukurti naują raktą" question="Senas raktas nustos veikti, ir telefone reikės įklijuoti naują." yes="Sukurti" onYes={create} />
      )}
      {!key && !data.connected && (
        <button type="button" className="btn" onClick={create}>
          Prijungti telefoną
        </button>
      )}
      {key && (
        <>
          <Segment
            label="Telefonas"
            value={phone}
            options={[
              ["iphone", "iPhone"],
              ["samsung", "Samsung"],
            ]}
            onPick={setPhone}
          />
          <p className="soft">Raktą matysi, kol paspausi „Baigta“. Jis gali tik pridėti tavo žingsnius, bet nieko nemato. Niekam jo nesiųsk.</p>
          <Steps
            url={<Copy label="Adresas" value={`${location.origin}/api/sync/steps`} />}
            header={<Copy label="Raktas" value={`Bearer ${key}`} secret />}
          />
          {data.lastAt ? <p className="ok">Veikia! Gauta {when(data.lastAt)}.</p> : <p className="soft">Laukiam pirmos žinutės iš telefono…</p>}
          <button type="button" className="btn dark" onClick={() => setKey("")}>
            Baigta
          </button>
        </>
      )}
      {data.connected && <WeightHelp phone={phone} />}
      {data.connected && !key && <Confirm label="Atjungti telefoną" question="Žingsnius vėl reikės įrašyti ranka." yes="Atjungti" onYes={off} />}
      <ErrorText>{failed}</ErrorText>
    </Card>
  );
}
