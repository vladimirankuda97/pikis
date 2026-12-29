import { useEffect, useState } from "react";
import { CHEERS, someOf, THANKS, type Win, type WinsData, winText } from "../shared/wins.ts";
import { api, errorText, shortDay, today, useData } from "./lib.ts";
import { canPush, type PushState, pushState, turnOff, turnOn } from "./push.ts";
import { Card, ErrorText, Heart, Line, Loading, Pikis } from "./ui.tsx";

const SPOTS = [[24, 64], [66, 30], [112, 74], [158, 36], [204, 66], [252, 28], [296, 60], [40, 118], [76, 150], [18, 186], [52, 226], [22, 270], [60, 306], [322, 112], [362, 140], [336, 190], [372, 226], [330, 262], [366, 300], [98, 112], [282, 104]];
const COLORS = ["#f0a15e", "#ffffff", "#b9cc92", "#8fb0ff"];
const Confetti = () => (
  <svg className="confetti" viewBox="0 0 390 370" aria-hidden="true">
    {SPOTS.map(([x, y], i) => (i % 3 ? <rect key={x} x={x} y={y} width="9" height="16" rx="3" fill={COLORS[i % 4]} transform={`rotate(${(i * 47) % 90} ${x} ${y})`} /> : <circle key={x} cx={x} cy={y} r="6" fill={COLORS[i % 4]} />))}
  </svg>
);

export const waiting = (data: WinsData | null) => data?.wins.find((w) => !w.mine && w.cheer === null);

export function CelebrateScreen() {
  const { data, error, reload } = useData<WinsData>("/wins");
  const [id, setId] = useState(location.hash.split("/")[1] ?? "");
  const [picked, setPicked] = useState("");
  const [page, setPage] = useState(0);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState("");
  useEffect(() => {
    const onHash = () => (setId(location.hash.split("/")[1] ?? ""), setSent(false), setPicked(""));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  const win = data?.wins.find((w) => !w.mine && w.id === id) ?? waiting(data);
  const close = (
    <a className="close" href="#siandien" aria-label="Uždaryti">
      <Line name="close" />
    </a>
  );
  if (!data || !win) {
    return (
      <main className="party">
        {close}
        {data ? (
          <>
            <Pikis mood="happy" />
            <h1>Viskas jau atšvęsta!</h1>
          </>
        ) : (
          <Loading error={error} retry={reload} />
        )}
      </main>
    );
  }
  const shown = someOf(CHEERS[win.kind], win.id, page);
  const message = picked || win.cheer || shown[0];
  const send = async () => {
    setFailed("");
    try {
      await api(`/wins/${win.id}/cheer`, "POST", { message });
      setId(win.id); // Stay with this one, although it's no longer waiting.
      setSent(true);
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const [title, detail] = winText(win);
  return (
    <main className="party">
      <Confetti />
      {close}
      <Pikis mood="excited" />
      <h1>{win.name} pasiekė tikslą!</h1>
      <p>
        {title}
        <br />
        {detail}
      </p>
      <div className="stack">
        {sent ? (
          <>
            <div className="card told" role="status">
              <Heart red />
              <strong className="lift">{win.name} jau žino!</strong>
              <span className="soft">„{message}“</span>
            </div>
            <button type="button" className="btn" onClick={() => setSent(false)}>
              Pakeisti žinutę
            </button>
          </>
        ) : (
          <>
            <div className="chips" role="group" aria-label="Žinutė">
              {shown.map((m) => (
                <button key={m} type="button" className="btn" aria-pressed={m === message} onClick={() => setPicked(m)}>
                  {m}
                </button>
              ))}
              <button
                type="button"
                className="btn more"
                onClick={() => {
                  setPage(page + 1);
                  setPicked("");
                }}
              >
                Kiti
              </button>
            </div>
            <ErrorText>{failed}</ErrorText>
            <button type="button" className="btn main joy" onClick={send}>
              <Heart />
              Švęsti kartu
            </button>
          </>
        )}
      </div>
    </main>
  );
}

/** My achievement was celebrated: one tap to say thanks. */
export function Cheered({ data, reload }: { data: WinsData; reload: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const win = data.wins.find((w) => w.mine && w.cheer !== null && w.thanks === null);
  if (!win) return null;
  const thank = async (message: string) => {
    setError("");
    try {
      await api(`/wins/${win.id}/thanks`, "POST", { message });
      await reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <section className="card cheered">
      <div className="says">
        <Pikis mood="bell" />
        <div className="grow">
          <h2 className="lift">{data.partner} švenčia su tavimi</h2>
          <p className="soft">
            {winText(win)[0]}. „{win.cheer}“
          </p>
        </div>
      </div>
      <div className="chips">
        {someOf(THANKS, win.id, page).map((m) => (
          <button key={m} type="button" className="btn" onClick={() => void thank(m)}>
            {m}
          </button>
        ))}
        <button type="button" className="btn more" onClick={() => setPage(page + 1)}>
          Kiti
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

const dateText = (w: Win) => (w.kind === "gym" ? "Šios savaitės" : w.date === today() ? "Šiandien" : shortDay(w.date));
export function WinsCard({ data }: { data: WinsData }) {
  return (
    <Card>
      <h2>Mūsų pasiekimai</h2>
      {data.wins.length === 0 && <p className="soft">Čia atsiras pasiekti žingsnių tikslai, savaitės treniruotės ir nauji rekordai.</p>}
      {data.wins.map((w) => (
        <div key={w.id} className="line win">
          <i className="dot" style={{ background: w.mine ? "var(--me)" : "var(--you)" }} />
          <span className="grow">
            <span className="strong">
              {w.mine ? "Aš" : w.name}: {winText(w)[0].replace(/^[A-ZŽŠ]/, (c) => c.toLowerCase())}
            </span>
            <span className="soft">{w.cheer ? `„${w.cheer}“${w.thanks ? ` – „${w.thanks}“` : ""}` : `${w.kind === "gym" ? "" : `${dateText(w)}, `}${winText(w)[1].replace(/^[A-ZŽŠ]/, (c) => (w.kind === "lift" || w.kind === "gym" ? c : c.toLowerCase()))}`}</span>
          </span>
          {w.cheer ? (
            <Heart red label="Atšvęsta" />
          ) : (
            !w.mine && (
              <a className="btn joy" href={`#svesti/${w.id}`}>
                <Heart />
                Švęsti
              </a>
            )
          )}
        </div>
      ))}
    </Card>
  );
}

const NOT_NOW = "pikis-pranesimai";
/** `asking` is the short question on Šiandien, which goes away once answered. */
export function NotifyCard({ partner, asking }: { partner: string | null; asking?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => localStorage.getItem(NOT_NOW) === "1");
  useEffect(() => void pushState().then(setState), []);
  if (!state || (asking && (hidden || state !== "off"))) return null;
  const attempt = async (work: () => Promise<PushState>) => {
    setError("");
    setBusy(true);
    try {
      setState(await work());
    } catch {
      setError("Pranešimų įjungti nepavyko. Pabandyk dar kartą.");
    } finally {
      setBusy(false);
    }
  };
  const name = partner ?? "antras žmogus";
  const on = (
    <button type="button" className="btn dark" disabled={busy} onClick={() => void attempt(turnOn)}>
      {busy ? "Palauk…" : "Įjungti"}
    </button>
  );
  if (asking) {
    return (
      <Card>
        <div className="says">
          <Pikis mood="bell" />
          <div className="grow">
            <h2>Švęskit kartu</h2>
            <p className="soft">Pikis atsiųs pranešimą, kai {name} pasieks tikslą.</p>
          </div>
        </div>
        <div className="two">
          <button type="button" className="btn" onClick={() => (localStorage.setItem(NOT_NOW, "1"), setHidden(true))}>
            Ne dabar
          </button>
          {on}
        </div>
        <ErrorText>{error}</ErrorText>
      </Card>
    );
  }
  return (
    <Card>
      <div className="says">
        <Pikis mood="bell" />
        <h2>Pranešimai</h2>
      </div>
      <p className="soft">
        {state === "on"
          ? `Šis telefonas gaus pranešimą, kai ${name} pasieks tikslą arba švęs su tavimi. Naktį Pikis miega.`
          : state === "blocked"
            ? "Pranešimai užblokuoti. Leisk juos telefono nustatymuose, prie Pikio programėlės."
            : canPush
              ? `Pikis praneš, kai ${name} pasieks tikslą arba švęs su tavimi.`
              : "Pranešimai veikia tik atidarius Pikį iš pradžios ekrano piktogramos. „iPhone“: „Safari“ paspausk Share, tada Add to Home Screen."}
      </p>
      {state === "off" && on}
      {state === "on" && (
        <button type="button" className="btn" disabled={busy} onClick={() => void attempt(async () => (await turnOff(), "off"))}>
          Išjungti
        </button>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
