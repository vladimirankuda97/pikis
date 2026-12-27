import { type ReactNode, useEffect, useState } from "react";
import { ICONS } from "./icons.ts";
import { num, parseNum } from "./lib.ts";
import pikis from "./pikis.png";
import pikisAsleep from "./pikis-asleep.png";

export const Pikis = ({ asleep = false }: { asleep?: boolean }) => <img className="pikis" src={asleep ? pikisAsleep : pikis} alt="" />;

export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg className="icon" viewBox="0 0 250 250" aria-hidden="true">
    <path d={ICONS[name]} fill="currentColor" stroke="currentColor" strokeWidth="3" fillRule="evenodd" />
  </svg>
);

export function Page({ over, title, right, children }: { over: string; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <main>
      <header className="row">
        <div>
          <div className="soft">{over}</div>
          <h1>{title}</h1>
        </div>
        {right}
        <a className="settings" href="#tikslai" aria-label="Tikslai">
          <Icon name="goals" />
        </a>
      </header>
      {children}
    </main>
  );
}

export const Card = ({ children }: { children: ReactNode }) => <section className="card">{children}</section>;

export function Loading({ error, retry }: { error: string; retry: () => void }) {
  if (!error) return <p className="soft">Kraunama…</p>;
  return (
    <div className="card" role="alert">
      <p>{error}</p>
      <button type="button" className="btn" onClick={retry}>
        Bandyti dar kartą
      </button>
    </div>
  );
}

export const ErrorText = ({ children }: { children: string }) =>
  children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;

export function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  const pct = Math.min(100, max ? (value / max) * 100 : 0);
  return (
    <div className="bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function Who({ partner }: { partner: string | null }) {
  return (
    <div className="who">
      <span>
        <i style={{ background: "var(--me)" }} />
        Aš
      </span>
      {partner && (
        <span>
          <i style={{ background: "var(--you)" }} />
          {partner}
        </span>
      )}
    </div>
  );
}

type SegmentProps<T extends string> = { label: string; value: T | ""; options: [T, string][]; onPick: (v: T) => void };
export function Segment<T extends string>({ label, value, options, onPick }: SegmentProps<T>) {
  return (
    <div className="segment" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" className="btn" aria-pressed={id === value} onClick={() => onPick(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

type StepperProps = { label: string; unit?: string; value: number; step: number; min: number; max: number; onChange: (n: number) => void };
export function Stepper({ label, unit, value, step, min, max, onChange }: StepperProps) {
  const go = (d: number) => onChange(Math.round(Math.min(max, Math.max(min, value + d)) * 10) / 10);
  return (
    <div className="stepper">
      <button type="button" className="btn" aria-label={`${label}: mažiau`} disabled={value <= min} onClick={() => go(-step)}>
        −
      </button>
      <strong aria-live="polite">
        {num(value)}
        {unit && ` ${unit}`}
      </strong>
      <button type="button" className="btn" aria-label={`${label}: daugiau`} disabled={value >= max} onClick={() => go(step)}>
        +
      </button>
    </div>
  );
}

type NumInputProps = { label: string; value: number; max: number; whole?: boolean; onChange: (n: number) => void };
/** Number box that accepts "57,5" and keeps what is being typed. */
export function NumInput({ label, value, max, whole, onChange }: NumInputProps) {
  const [text, setText] = useState(num(value, 2));
  // Only follow changes that come from outside.
  useEffect(() => setText((t) => (parseNum(t) === value ? t : num(value, 2))), [value]);
  const read = (s: string) => {
    const n = s.trim() === "" ? 0 : parseNum(s);
    return n !== null && n <= max && (!whole || Number.isInteger(n)) ? n : null;
  };
  return (
    <input
      className="input num"
      aria-label={label}
      aria-invalid={read(text) === null}
      inputMode={whole ? "numeric" : "decimal"}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        const n = read(e.target.value);
        if (n !== null) onChange(n);
      }}
      onBlur={() => setText(num(value, 2))}
    />
  );
}

/** Asks once more, in place, before something that can't be undone. */
export function Confirm({ label, question, yes, onYes }: { label: string; question: string; yes: string; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="btn danger" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="confirm" role="alert">
      <p>{question}</p>
      <div className="two">
        <button type="button" className="btn" onClick={() => setAsking(false)}>
          Atšaukti
        </button>
        <button type="button" className="btn danger" onClick={onYes}>
          {yes}
        </button>
      </div>
    </div>
  );
}

export function CodeBox({ code, invite }: { code: string; invite: boolean }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/#kodas=${code}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Pikis", url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
      }
    } catch {
      /* the share sheet was closed */
    }
  };
  return (
    <div className="code">
      <code>{code}</code>
      <button type="button" className="btn dark" onClick={share}>
        {copied ? "Nukopijuota" : invite ? "Siųsti kvietimą" : "Siųsti nuorodą"}
      </button>
      <p className="soft">Galioja 48 val. ir tinka vieną kartą.</p>
    </div>
  );
}
