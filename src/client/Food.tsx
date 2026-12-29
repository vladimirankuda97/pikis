import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { moveMonth } from "../shared/calendar.ts";
import { START } from "../shared/dates.ts";
import { type Bought, bought, CATEGORIES, type Category, plain, summarize, total } from "../shared/food.ts";
import { plural } from "../shared/wins.ts";
import type { FoodData, Receipt, ReceiptDraft } from "../shared/types.ts";
import { CaloriesScreen } from "./Calories.tsx";
import { api, daysBetween, errorText, eur, monthName, num, shortDay, today, useData } from "./lib.ts";
import { shrink } from "./photo.ts";
import { ShoppingCard } from "./Shopping.tsx";
import { Bar, Card, Confirm, ErrorText, Loading, Page, Period, PhotoButtons, Segment, Sheet, Stepper } from "./ui.tsx";

type Line = { key: number; name: string; category: Category; price: string };
type Draft = { id?: string; date: string; shop: string; lines: Line[]; paid: number | null; fromPhoto: boolean };
let nextKey = 0;
const line = (name = "", category: Category = "other", cents?: number): Line => ({ key: nextKey++, name, category, price: cents === undefined ? "" : (cents / 100).toFixed(2).replace(".", ",") });

/** "3,49" or "-0,30" in cents, or null. */
function parseCents(text: string): number | null {
  const t = text.replace(/[\s€]/g, "").replace("−", "-").replace(",", ".");
  return /^-?\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null;
}

function ReceiptForm({ start, known, onDone }: { start: Draft; known: Receipt[]; onDone: (saved?: string) => Promise<void> }) {
  const [d, setD] = useState(start);
  const [error, setError] = useState("");
  useEffect(() => {
    scrollTo(0, 0);
  }, []);
  const set = (part: Partial<Draft>) => setD({ ...d, ...part });
  const change = (key: number, part: Partial<Line>) => set({ lines: d.lines.map((l) => (l.key === key ? { ...l, ...part } : l)) });
  const sum = d.lines.reduce((s, l) => s + (parseCents(l.price) ?? 0), 0);
  const twin = !d.id && known.some((r) => r.date === d.date && r.shop.toLowerCase() === d.shop.trim().toLowerCase() && total(r.items) === sum);

  const attempt = async (work: () => Promise<unknown>, saved?: string) => {
    setError("");
    try {
      await work();
      await onDone(saved);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!d.shop.trim()) return setError("Įrašyk parduotuvę arba vietą.");
    if (!d.date) return setError("Pasirink dieną.");
    const lines = d.lines.filter((l) => l.name.trim() || l.price.trim());
    if (!lines.length) return setError("Įrašyk bent vieną sumą.");
    const bad = lines.find((l) => parseCents(l.price) === null);
    if (bad) return setError(`Patikrink kainą: ${bad.name || "be pavadinimo"}. Pvz., 3,49.`);
    const items = lines.map((l) => ({ name: l.name.trim() || CATEGORIES[l.category].name, category: l.category, cents: parseCents(l.price)! }));
    const body = { date: d.date, shop: d.shop, items };
    void attempt(() => (d.id ? api(`/receipts/${d.id}`, "PUT", body) : api("/receipts", "POST", body)), d.date);
  };
  return (
    <form className="stack" onSubmit={save}>
      <Card>
        <h2>{d.id ? "Keisti čekį" : d.fromPhoto ? "Ar viskas teisinga?" : "Naujas pirkinys"}</h2>
        {d.fromPhoto && <p className="soft">Claude perskaitė čekį. Peržiūrėk kainas ir kategorijas, tada išsaugok.</p>}
        <div className="two">
          <label>
            Kur
            <input className="input" value={d.shop} maxLength={60} placeholder="Pvz., Maxima" onChange={(e) => set({ shop: e.target.value })} />
          </label>
          <label>
            Diena
            <input className="input" type="date" min={START} max={today()} value={d.date} onChange={(e) => set({ date: e.target.value })} />
          </label>
        </div>
      </Card>
      <Card>
        {d.lines.map((l, i) => (
          <div key={l.key} className="bought">
            <input className="input" aria-label={`${i + 1} prekė`} placeholder="Prekė (nebūtina)" maxLength={80} value={l.name} onChange={(e) => change(l.key, { name: e.target.value })} />
            <input className="input num" aria-label={`${i + 1} kaina`} placeholder="0,00" inputMode="decimal" aria-invalid={l.price !== "" && parseCents(l.price) === null} value={l.price} onChange={(e) => change(l.key, { price: e.target.value })} />
            <select className="input" aria-label={`${i + 1} kategorija`} value={l.category} onChange={(e) => change(l.key, { category: e.target.value as Category })}>
              {Object.entries(CATEGORIES).map(([id, c]) => (
                <option key={id} value={id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button type="button" className="link remove" aria-label={`Pašalinti: ${l.name || `${i + 1} prekė`}`} onClick={() => set({ lines: d.lines.filter((x) => x.key !== l.key) })}>
              Šalinti
            </button>
          </div>
        ))}
        <button type="button" className="btn" onClick={() => set({ lines: [...d.lines, line()] })}>
          + Dar viena prekė
        </button>
        <div className="row">
          <h2>Iš viso</h2>
          <strong className="big">{eur(sum)}</strong>
        </div>
        {d.paid !== null && d.paid !== sum && (
          <p className="warn" role="status">
            Čekyje parašyta {eur(d.paid)}, skiriasi {eur(Math.abs(d.paid - sum))}. Gal ko nors trūksta?
          </p>
        )}
        {twin && (
          <p className="warn" role="status">
            Toks čekis jau įrašytas. Patikrink, ar nededi antrą kartą.
          </p>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="two">
          <button type="button" className="btn" onClick={() => void onDone()}>
            Atšaukti
          </button>
          <button type="submit" className="btn dark">
            Išsaugoti
          </button>
        </div>
        {d.id && <Confirm label="Ištrinti čekį" question="Čekis dings abiem." yes="Ištrinti" onYes={() => void attempt(() => api(`/receipts/${d.id}`, "DELETE"))} />}
      </Card>
    </form>
  );
}

function Budget({ data, spent, notFood, month, reload }: { data: FoodData; spent: number; notFood: number; month: string; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");
  const left = data.budget - spent;
  const now = today();
  const daysLeft = month === now.slice(0, 7) ? daysBetween(now, moveMonth(now, 1)) : 0;
  const save = async () => {
    setError("");
    try {
      await api("/food/budget", "PUT", { budget: editing! * 100 });
      await reload();
      setEditing(null);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Card>
      <div className="row">
        <h2>{left >= 0 ? "Liko maistui" : "Viršyta"}</h2>
        <button type="button" className="link" onClick={() => setEditing(editing === null ? Math.round(data.budget / 100) : null)}>
          {editing === null ? "Keisti biudžetą" : "Atšaukti"}
        </button>
      </div>
      {editing !== null && (
        <>
          <Stepper label="Mėnesio biudžetas" unit="€" value={editing} step={10} min={10} max={10_000} onChange={setEditing} />
          <button type="button" className="btn dark" onClick={save}>
            Išsaugoti
          </button>
          <ErrorText>{error}</ErrorText>
        </>
      )}
      <strong className="money">{eur(Math.abs(left))}</strong>
      <Bar value={spent} max={data.budget} color={left >= 0 ? "var(--me)" : "var(--red)"} label="Išleista biudžeto dalis" />
      <p className="soft">
        Išleista {eur(spent)} iš {eur(data.budget)}.{daysLeft > 0 && left > 0 && ` Iki mėnesio galo tai ${eur(Math.floor(left / daysLeft))} per dieną.`}
        {notFood > 0 && ` Dar ${eur(notFood)} ne maistui, į biudžetą neįskaičiuota.`}
      </p>
    </Card>
  );
}

type Row = { key: string; name: string; cents: number; times: number };
/** What's behind one line: each thing, where and when. A tap opens its receipt. */
function Details({ row, list, onClose, onOpen }: { row: Row; list: Bought[]; onClose: () => void; onOpen: (r: Receipt) => void }) {
  return (
    <Sheet title={row.name} onClose={onClose}>
      <div className="row">
        <span className="soft">
          {list.length} {plural(list.length, "pirkinys", "pirkiniai", "pirkinių")}
        </span>
        <strong>{eur(row.cents)}</strong>
      </div>
      <div className="spent-list">
        {list.map((b, i) => (
          <button key={i} type="button" className="line open" onClick={() => onOpen(b.receipt)}>
            <span className="grow">
              <span>{b.name}</span>
              <span className="soft">
                {b.shop}, {shortDay(b.date)}
              </span>
            </span>
            <strong>{eur(b.cents)}</strong>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function Ranking({ title, rows, of, more, find, onOpen }: { title: string; rows: Row[]; of: number; more?: string; find: (row: Row) => Bought[]; onOpen: (r: Receipt) => void }) {
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<Row | null>(null);
  const shown = all ? rows : rows.slice(0, 6);
  if (!rows.length) return null;
  return (
    <Card>
      <h2>{title}</h2>
      {shown.map((r) => (
        <button key={r.key} type="button" className="stack tight rank" aria-label={`${r.name}: ${eur(r.cents)}, rodyti pirkinius`} onClick={() => setPicked(r)}>
          <div className="row">
            <span className="grow">
              {r.name}
              {more && r.times > 1 && <span className="soft">{` ${r.times} ${more}`}</span>}
            </span>
            <span>
              <strong>{eur(r.cents)}</strong> <span className="soft">{num((r.cents / of) * 100, 0)}%</span>
            </span>
          </div>
          <Bar value={r.cents} max={rows[0].cents} color="var(--me)" label={`${r.name}: dalis nuo didžiausios`} />
        </button>
      ))}
      {rows.length > 6 && (
        <button type="button" className="link" onClick={() => setAll(!all)}>
          {all ? "Rodyti mažiau" : `Rodyti visus (${rows.length})`}
        </button>
      )}
      {picked && (
        <Details
          row={picked}
          list={find(picked)}
          onClose={() => setPicked(null)}
          onOpen={(receipt) => {
            setPicked(null);
            onOpen(receipt);
          }}
        />
      )}
    </Card>
  );
}

function Month({ month, onMonth, top }: { month: string; onMonth: (m: string) => void; top: ReactNode }) {
  const { data, error, reload } = useData<FoodData>(`/food?month=${month}`, 30);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState("");
  const now = today().slice(0, 7);

  const read = async (files: File[]) => {
    setFailed("");
    if (files.length > 3) return setFailed("Vienam čekiui daugiausia 3 nuotraukos.");
    setReading(true);
    try {
      const photos = [];
      for (const f of files) photos.push(await shrink(f));
      const r = await api<ReceiptDraft>("/receipts/read", "POST", photos.join("\n"));
      setDraft({ date: r.date ?? today(), shop: r.shop, paid: r.total, fromPhoto: true, lines: r.items.map((i) => line(i.name, i.category, i.cents)) });
    } catch (err) {
      setFailed(errorText(err));
    } finally {
      setReading(false);
    }
  };

  const head = { over: "Bendras biudžetas", title: "Maistas" };
  if (!data) {
    return (
      <Page {...head}>
        {top}
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  if (draft) {
    const done = async (saved?: string) => {
      if (saved && saved.slice(0, 7) !== month) return onMonth(saved.slice(0, 7));
      await reload();
      setDraft(null);
    };
    return (
      <Page {...head}>
        <ReceiptForm start={draft} known={data.receipts} onDone={done} />
      </Page>
    );
  }
  const s = summarize(data.receipts);
  const all = bought(data.receipts);
  const food = all.filter((b) => CATEGORIES[b.category].food);
  const open = (r: Receipt) => setDraft({ id: r.id, date: r.date, shop: r.shop, paid: null, fromPhoto: false, lines: r.items.map((i) => line(i.name, i.category, i.cents)) });
  return (
    <Page {...head}>
      {top}
      <Period
        text={`${monthName(month)} ${month.slice(0, 4)}`}
        back="Ankstesnis mėnuo"
        next="Kitas mėnuo"
        noBack={month <= START.slice(0, 7)}
        noNext={month >= now}
        onBack={() => onMonth(moveMonth(`${month}-01`, -1).slice(0, 7))}
        onNext={() => onMonth(moveMonth(`${month}-01`, 1).slice(0, 7))}
      />
      <Budget data={data} spent={s.spent} notFood={s.notFood} month={month} reload={reload} />
      {month === now && <ShoppingCard />}
      <div className="receipt">
        <PhotoButtons take={reading ? "Skaitau čekį…" : "Čekio nuotrauka"} disabled={reading || !data.aiReady} multiple onFiles={(files) => void read(files)} />
        <button type="button" className="btn" disabled={reading} onClick={() => setDraft({ date: today(), shop: "", paid: null, fromPhoto: false, lines: [line()] })}>
          Įrašyti ranka
        </button>
      </div>
      {!data.aiReady && <p className="soft">Čekių nuotraukos veiks, kai bus prijungtas Claude.</p>}
      <ErrorText>{failed || error}</ErrorText>
      <Ranking title="Kur dingsta pinigai" rows={s.categories} of={s.spent + s.notFood} find={(row) => all.filter((b) => b.category === row.key)} onOpen={open} />
      <Ranking title="Daugiausia išleista prekėms" rows={s.products} of={s.spent} more="k." find={(row) => food.filter((b) => plain(b.name) === row.key)} onOpen={open} />
      <Ranking title="Parduotuvės ir kavinės" rows={s.shops} of={s.spent} more="k." find={(row) => food.filter((b) => plain(b.shop) === row.key)} onOpen={open} />
      <Card>
        <h2>Pirkiniai</h2>
        {data.receipts.length === 0 && <p className="soft">Šį mėnesį dar nieko neįrašyta.</p>}
        {data.receipts.map((r) => (
          <button key={r.id} type="button" className="event" onClick={() => open(r)}>
            <span className="grow">
              <span className="strong">{r.shop}</span>
              <span className="soft">
                {shortDay(r.date)}
                {r.items.length > 1 && `, prekių: ${r.items.length}`}
              </span>
            </span>
            <strong>{eur(total(r.items))}</strong>
          </button>
        ))}
      </Card>
    </Page>
  );
}

const LAST = "pikis-maistas";
export type FoodTab = "money" | "calories";
export const showFood = (t: FoodTab) => localStorage.setItem(LAST, t);
export function FoodScreen() {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [tab, setTab] = useState<FoodTab>(() => (localStorage.getItem(LAST) === "calories" ? "calories" : "money"));
  const top = (
    <Segment
      label="Maistas"
      value={tab}
      options={[
        ["money", "Biudžetas"],
        ["calories", "Kalorijos"],
      ]}
      onPick={(t) => {
        showFood(t);
        setTab(t);
      }}
    />
  );
  return tab === "money" ? <Month key={month} month={month} onMonth={setMonth} top={top} /> : <CaloriesScreen top={top} />;
}
