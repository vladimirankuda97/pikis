import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { ShoppingItem } from "../shared/types.ts";
import { api, errorText, useData } from "./lib.ts";
import { Card, ErrorText, Line } from "./ui.tsx";

/** "pienas, 1,5 l kefyro" is two things: a comma inside a number doesn't separate. */
const split = (text: string) =>
  text
    .split(/[\n;]|,(?!\d)/)
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => n[0].toUpperCase() + n.slice(1));

export function ShoppingCard() {
  const { data, error, reload } = useData<{ items: ShoppingItem[] }>("/shopping", 8);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState("");
  /** Ticks not saved yet. Shops often have no signal, so they show at once and are sent again until it works. */
  const [waiting, setWaiting] = useState<Record<string, boolean>>({});
  const [offline, setOffline] = useState(false);
  const latest = useRef(waiting);
  latest.current = waiting;
  const sending = useRef(false);

  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    try {
      const batch = Object.entries(latest.current);
      for (const [id, bought] of batch) await api(`/shopping/${id}`, "PUT", { bought });
      if (batch.length) await reload();
      // Something tapped again meanwhile waits for the next round.
      setWaiting((w) => Object.fromEntries(Object.entries(w).filter(([id, b]) => !batch.some(([i, sent]) => i === id && sent === b))));
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      sending.current = false;
    }
  }, [reload]);
  const count = Object.keys(waiting).length;
  useEffect(() => {
    if (!count) return;
    void send();
    const timer = setInterval(() => void send(), 3000);
    return () => clearInterval(timer);
  }, [count, send]);

  const attempt = async (work: () => Promise<unknown>) => {
    setFailed("");
    try {
      await work();
      await reload();
      return true;
    } catch (e) {
      setFailed(errorText(e));
      return false;
    }
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const names = split(text);
    if (names.length && (await attempt(() => api("/shopping", "POST", { names })))) setText("");
  };

  const items = (data?.items ?? []).map((i) => ({ ...i, bought: waiting[i.id] ?? i.bought }));
  const left = items.filter((i) => !i.bought);
  const bought = items.filter((i) => i.bought);
  return (
    <Card>
      <div className="row">
        <h2>Pirkinių sąrašas</h2>
        {items.length > 0 && <span className="soft">{left.length ? `liko ${left.length}` : "viskas nupirkta"}</span>}
      </div>
      <form className="inline" onSubmit={add}>
        <input className="input" aria-label="Ką nupirkti" placeholder="Pvz., pienas, duona" enterKeyHint="done" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn dark">
          Pridėti
        </button>
      </form>
      {items.length > 0 && (
        <ul className="tasks">
          {[...left, ...bought].map((i) => (
            <li key={i.id}>
              <div className="task">
                <button type="button" className="tick" aria-pressed={i.bought} aria-label={i.name} onClick={() => setWaiting({ ...waiting, [i.id]: !i.bought })}>
                  {i.bought && <Line name="check" />}
                </button>
                <span className={i.bought ? "grow strong done" : "grow strong"}>{i.name}</span>
                {!i.bought && (
                  <button type="button" className="link remove" aria-label={`Šalinti: ${i.name}`} onClick={() => void attempt(() => api(`/shopping/${i.id}`, "DELETE"))}>
                    <Line name="close" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {offline && count > 0 && (
        <p className="soft" role="status">
          Nėra ryšio. Išsaugosiu, kai atsiras.
        </p>
      )}
      <ErrorText>{failed || (offline ? "" : error)}</ErrorText>
      {bought.length > 0 && count === 0 && (
        <button type="button" className="link" onClick={() => void attempt(() => api("/shopping", "DELETE"))}>
          Išvalyti nupirktus
        </button>
      )}
    </Card>
  );
}
