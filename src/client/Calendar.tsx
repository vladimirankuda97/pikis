import { type FormEvent, useEffect, useState } from "react";
import { eventsOn, monthGrid, moveMonth } from "../shared/calendar.ts";
import { addDays } from "../shared/dates.ts";
import { holiday, isFree } from "../shared/holidays.ts";
import type { CalendarData, CalendarEvent, EventWho } from "../shared/types.ts";
import { api, dayText, errorText, monthName, shortDay, today, useData } from "./lib.ts";
import { Card, Confirm, ErrorText, Loading, Page, Segment, Who } from "./ui.tsx";

const COLORS: Record<EventWho, string> = { me: "var(--me)", partner: "var(--you)", both: "var(--ink)" };
const REPEATS: Record<CalendarEvent["repeat"], string> = { none: "Nesikartoja", week: "Kas savaitę", month: "Kas mėnesį", year: "Kas metus" };
const WEEKDAYS = ["Pr", "An", "Tr", "Kt", "Pn", "Št", "Sk"];
const SOON_DAYS = 30;

/** The 25th is ours: the anniversary is on March 25. */
const isOurs = (day: string) => day.endsWith("-25");
const Heart = () => (
  <svg className="heart" viewBox="0 0 24 22" role="img" aria-label="Mūsų diena">
    <path d="M12 21.5C-6 10 2.500 0 8 1c2 .3 3.300 1.700 4 3 .7-1.300 2-2.700 4-3 5.500-1 14 9-4 20.500z" fill="var(--red)" />
  </svg>
);

export const isBirthday = (e: CalendarEvent) => /gimtadien/i.test(e.title);
const Gift = ({ color }: { color: string }) => (
  <svg className="gift" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 8h8v5H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM13 8h8a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-8zM4 14.500h7V23H5a1 1 0 0 1-1-1zM13 14.500h7V22a1 1 0 0 1-1 1h-6z" fill={color} />
    <path d="M12 7C10 1 4.500 1 5.500 4.500 6.200 7 12 7 12 7s5.800 0 6.500-2.500C19.500 1 14 1 12 7z" fill="none" stroke={color} strokeWidth="2.200" strokeLinejoin="round" />
  </svg>
);

export function EventLine({ event, partner, onOpen }: { event: CalendarEvent; partner: string | null; onOpen?: () => void }) {
  const who = event.who === "both" ? "Abu" : event.who === "me" ? "Aš" : (partner ?? "");
  const detail = [partner && who, event.endDate && `iki ${shortDay(event.endDate)}`, event.repeat !== "none" && REPEATS[event.repeat].toLowerCase(), event.note].filter(Boolean).join(", ");
  const inside = (
    <>
      <i style={{ background: COLORS[event.who] }} />
      <span className="grow">
        <span className="strong">{event.title}</span>
        {detail && <span className="soft">{detail}</span>}
      </span>
      {isBirthday(event) && <Gift color={COLORS[event.who]} />}
      {event.time && <strong>{event.time}</strong>}
    </>
  );
  return onOpen ? (
    <button type="button" className="event" onClick={onOpen}>
      {inside}
    </button>
  ) : (
    <div className="event">{inside}</div>
  );
}

export const HolidayLine = ({ day }: { day: string }) => <div className="holiday">{holiday(day)}, nedarbo diena</div>;

type Draft = Omit<CalendarEvent, "id"> & { id?: string };
function EventForm({ start, partner, onDone }: { start: Draft; partner: string | null; onDone: (day?: string) => Promise<void> }) {
  // Braces matter: newer Chrome returns a promise here, which React would take for a cleanup function.
  useEffect(() => {
    scrollTo(0, 0);
  }, []);
  const [e, setE] = useState(start);
  const [error, setError] = useState("");
  const set = (part: Partial<Draft>) => setE({ ...e, ...part });
  const attempt = async (work: () => Promise<unknown>, day?: string) => {
    setError("");
    try {
      await work();
      await onDone(day);
    } catch (err) {
      setError(errorText(err));
    }
  };
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    if (!e.title.trim()) return setError("Įrašyk pavadinimą.");
    if (!e.date) return setError("Pasirink dieną.");
    const endDate = e.repeat === "none" && e.endDate && e.endDate !== e.date ? e.endDate : null;
    if (endDate && endDate < e.date) return setError("Pabaiga negali būti anksčiau už pradžią.");
    const { id, ...body } = { ...e, endDate, time: e.time || null };
    void attempt(() => (id ? api(`/events/${id}`, "PUT", body) : api("/events", "POST", body)), e.date);
  };
  return (
    <Card>
      <h2>{e.id ? "Keisti įvykį" : "Naujas įvykis"}</h2>
      <form className="stack" onSubmit={save}>
        <label>
          Pavadinimas
          <input className="input" value={e.title} maxLength={80} placeholder="Pvz., vakarienė pas tėvus" onChange={(x) => set({ title: x.target.value })} />
        </label>
        {partner && (
          <Segment
            label="Kam"
            value={e.who}
            options={[
              ["both", "Abu"],
              ["me", "Aš"],
              ["partner", partner],
            ]}
            onPick={(who) => set({ who })}
          />
        )}
        <div className="two">
          <label>
            Diena
            <input className="input" type="date" value={e.date} onChange={(x) => set({ date: x.target.value })} />
          </label>
          <label>
            Laikas (nebūtina)
            <input className="input" type="time" value={e.time ?? ""} onChange={(x) => set({ time: x.target.value })} />
          </label>
        </div>
        <div className="two">
          <label>
            Kartojimas
            <select className="input" value={e.repeat} onChange={(x) => set({ repeat: x.target.value as Draft["repeat"] })}>
              {Object.entries(REPEATS).map(([id, text]) => (
                <option key={id} value={id}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          {e.repeat === "none" && (
            <label>
              Iki (nebūtina)
              <input className="input" type="date" min={e.date} value={e.endDate ?? ""} onChange={(x) => set({ endDate: x.target.value || null })} />
            </label>
          )}
        </div>
        <label>
          Pastaba (nebūtina)
          <input className="input" value={e.note} maxLength={200} onChange={(x) => set({ note: x.target.value })} />
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="two">
          <button type="button" className="btn" onClick={() => void onDone()}>
            Atšaukti
          </button>
          <button type="submit" className="btn dark">
            Išsaugoti
          </button>
        </div>
      </form>
      {e.id && (
        <Confirm
          label="Ištrinti įvykį"
          question={e.repeat === "none" ? "Įvykis dings abiem." : "Dings visi šio įvykio pasikartojimai, abiem."}
          yes="Ištrinti"
          onYes={() => void attempt(() => api(`/events/${e.id}`, "DELETE"))}
        />
      )}
    </Card>
  );
}

export function CalendarScreen() {
  const { data, error, reload } = useData<CalendarData>("/events", 20);
  const now = today();
  const [day, setDay] = useState(now);
  const [month, setMonth] = useState(now);
  const [draft, setDraft] = useState<Draft | null>(null);
  if (!data) {
    return (
      <Page over="Mūsų planai" title="Kalendorius">
        <Loading error={error} retry={reload} />
      </Page>
    );
  }
  const { events, partner } = data;
  if (draft) {
    const done = async (saved?: string) => {
      if (saved) {
        setDay(saved);
        setMonth(saved);
      }
      await reload();
      setDraft(null);
    };
    return (
      <Page over="Mūsų planai" title="Kalendorius">
        <EventForm start={draft} partner={partner} onDone={done} />
      </Page>
    );
  }
  const open = (e: CalendarEvent) => setDraft(e);
  const here = eventsOn(events, day);
  // An event of several days is listed once, on its first day still ahead.
  const listed = new Set<string>();
  const soon: { day: string; events: CalendarEvent[] }[] = [];
  for (let i = 0; i < SOON_DAYS; i++) {
    const d = addDays(now, i);
    const found = eventsOn(events, d).filter((e) => !(e.endDate && listed.has(e.id)));
    for (const e of found) listed.add(e.id);
    if (found.length || holiday(d)) soon.push({ day: d, events: found });
  }
  return (
    <Page over="Mūsų planai" title="Kalendorius" right={<Who partner={partner} />}>
      <ErrorText>{error}</ErrorText>
      <Card>
        <div className="period">
          <button type="button" className="btn" aria-label="Ankstesnis mėnuo" onClick={() => setMonth(moveMonth(month, -1))}>
            ‹
          </button>
          <strong aria-live="polite">
            {monthName(month)} {month.slice(0, 4)}
          </strong>
          <button type="button" className="btn" aria-label="Kitas mėnuo" onClick={() => setMonth(moveMonth(month, 1))}>
            ›
          </button>
        </div>
        <div className="month">
          {WEEKDAYS.map((w) => (
            <span key={w} className="soft" aria-hidden="true">
              {w}
            </span>
          ))}
          {monthGrid(month).map((d) => {
            const found = eventsOn(events, d);
            const colors = [...new Set(found.filter((e) => !isBirthday(e)).map((e) => COLORS[e.who]))];
            const gifts = [...new Set(found.filter(isBirthday).map((e) => COLORS[e.who]))];
            return (
              <button
                key={d}
                type="button"
                aria-pressed={d === day}
                aria-current={d === now ? "date" : undefined}
                aria-label={`${shortDay(d)}${holiday(d) ? `, ${holiday(d)}` : ""}${found.length ? `, įvykių: ${found.length}` : ""}`}
                data-free={isFree(d)}
                data-holiday={holiday(d) !== null}
                data-other={d.slice(0, 7) !== month.slice(0, 7)}
                onClick={() => setDay(d)}
              >
                {Number(d.slice(8))}
                {isOurs(d) && <Heart />}
                <span>
                  {gifts.map((c) => (
                    <Gift key={c} color={c} />
                  ))}
                  {colors.map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <p className="soft">Raudonos dienos laisvos. Švenčių dienos dar ir nuspalvintos.</p>
      </Card>
      <Card>
        <h2>{day === now ? `Šiandien, ${shortDay(day)}` : dayText(day)} {isOurs(day) && <Heart />}</h2>
        {holiday(day) && <HolidayLine day={day} />}
        {here.length === 0 && <p className="soft">Nieko nesuplanuota.</p>}
        {here.map((e) => (
          <EventLine key={e.id} event={e} partner={partner} onOpen={() => open(e)} />
        ))}
        <button type="button" className="btn dark" onClick={() => setDraft({ title: "", date: day, endDate: null, time: null, repeat: "none", note: "", who: "both" })}>
          + Pridėti įvykį
        </button>
      </Card>
      {soon.length > 0 && (
        <Card>
          <h2>Artimiausios {SOON_DAYS} dienų</h2>
          {soon.map((s) => (
            <div key={s.day} className="stack tight">
              <div className="soft">{s.day === now ? "Šiandien" : s.day === addDays(now, 1) ? "Rytoj" : dayText(s.day)}</div>
              {holiday(s.day) && <HolidayLine day={s.day} />}
              {s.events.map((e) => (
                <EventLine key={e.id} event={e} partner={partner} onOpen={() => open(e)} />
              ))}
            </div>
          ))}
        </Card>
      )}
    </Page>
  );
}
