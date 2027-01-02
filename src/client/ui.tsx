import { type ChangeEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { stepsText } from "../shared/wins.ts";
import { ICONS } from "./icons.ts";
import { num, parseNum } from "./lib.ts";
import calm from "./pikis.png";
import asleep from "./pikis-asleep.png";
import bell from "./pikis-bell.png";
import excited from "./pikis-excited.png";
import happy from "./pikis-happy.png";
import sad from "./pikis-sad.png";

const MOODS = { calm, happy, excited, sad, asleep, bell };
export type Mood = keyof typeof MOODS;
export const Pikis = ({ mood = "calm" }: { mood?: Mood }) => <img className="pikis" src={MOODS[mood]} alt="" />;

export const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg className="icon" viewBox="0 0 250 250" aria-hidden="true">
    <path d={ICONS[name]} fill="currentColor" stroke="currentColor" strokeWidth="4" fillRule="evenodd" />
  </svg>
);

/** "red" is love, otherwise it takes the colour of the text. */
export const Heart = ({ red, label }: { red?: boolean; label?: string }) => (
  <svg className="heart" viewBox="0 0 24 22" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <path d="M12 21.5C-6 10 2.500 0 8 1c2 .3 3.300 1.700 4 3 .7-1.300 2-2.700 4-3 5.500-1 14 9-4 20.500z" fill={red ? "var(--red)" : "currentColor"} />
  </svg>
);

const LINES = { back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", plus: "M12 4v16M4 12h16", close: "M5 5l14 14M19 5L5 19", check: "M5 12.500l4.800 4.800L19 7.500", photo: "M3 7.500h4L8.700 5h6.600L17 7.500h4v12H3zM12 9.700a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7", pictures: "M3 5h18v14H3zM3.500 17.500l5-5 3.500 3.500 3.500-4 5 5.500M8.300 8.200v1.200", receipt: "M5 2.500h14v19l-2.300-1.600-2.400 1.600-2.300-1.600-2.300 1.600-2.400-1.600L5 21.500zM9 8h6M9 12h6" };
export const Line = ({ name }: { name: keyof typeof LINES }) => (
  <svg className="stroke" viewBox="0 0 24 24" aria-hidden="true">
    <path d={LINES[name]} fill="none" stroke="currentColor" strokeWidth={name === "photo" || name === "pictures" || name === "receipt" ? 1.9 : 2.8} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ROUND = 2 * Math.PI * 58;
export function Ring({ value, goal }: { value: number | null; goal: number }) {
  const part = Math.min(1, (value ?? 0) / goal);
  return (
    <div className="ring" role="img" aria-label={`${stepsText(value ?? 0)}, tikslas ${num(goal)}`}>
      <svg viewBox="0 0 138 138" aria-hidden="true">
        <circle cx="69" cy="69" r="58" stroke="var(--track)" />
        {part > 0 && <circle cx="69" cy="69" r="58" stroke="var(--me)" strokeLinecap="round" strokeDasharray={`${ROUND * part} ${ROUND}`} transform="rotate(-90 69 69)" />}
      </svg>
      <span>
        <strong>{value === null ? "–" : num(value)}</strong>
        <span className="soft">iš {num(goal)}</span>
      </span>
    </div>
  );
}

type PeriodProps = { text: string; back: string; next: string; onBack: () => void; onNext: () => void; noBack?: boolean; noNext?: boolean; children?: ReactNode };
/** ‹ December › . A picker given as a child lies invisibly over the text. */
export const Period = ({ text, back, next, onBack, onNext, noBack, noNext, children }: PeriodProps) => (
  <div className="period">
    <button type="button" className="btn" aria-label={back} disabled={noBack} onClick={onBack}>
      <Line name="back" />
    </button>
    <span className="now" data-pick={children !== undefined}>
      <strong aria-live="polite">{text}</strong>
      {children}
    </span>
    <button type="button" className="btn" aria-label={next} disabled={noNext} onClick={onNext}>
      <Line name="next" />
    </button>
  </div>
);

export function Page({ over, title, right, children }: { over: string; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <main>
      <header className="row">
        <div className="grow">
          <div className="soft">{over}</div>
          <h1>{title}</h1>
        </div>
        {right}
        {location.hash !== "#tikslai" && (
          <a className="settings" href="#tikslai" aria-label="Tikslai ir nustatymai">
            <Icon name="goals" />
          </a>
        )}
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
      <div className="says">
        <Pikis mood="sad" />
        <p>{error}</p>
      </div>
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

export function Who({ partner, both }: { partner: string | null; both?: boolean }) {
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
      {both && partner && (
        <span>
          <i style={{ background: "var(--ink)" }} />
          Abu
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

/** Taking a picture and choosing one are two buttons: on newer phones the chooser alone often has no camera. */
/**
 * Set while the phone's own camera or gallery is open. Phones short on memory sometimes close the app in the meantime,
 * and then the photo never arrives: the app says so when it opens again, instead of just starting over.
 */
const AWAY = "pikis-nuotrauka";
const leave = () => {
  try {
    sessionStorage.setItem(AWAY, String(Date.now()));
  } catch {
    // Only for the note.
  }
};
const back = () => {
  try {
    sessionStorage.removeItem(AWAY);
  } catch {
    // Only for the note.
  }
};
/** True once, right after the app was closed while a photo was being taken. */
function lostPhoto() {
  try {
    const when = Number(sessionStorage.getItem(AWAY));
    back();
    return when > 0 && Date.now() - when < 10 * 60_000;
  } catch {
    return false;
  }
}

/** The camera inside the app, so the app stays open while the photo is taken. */
function Camera({ onShot, onClose, onPhoneCamera }: { onShot: (file: File) => void; onClose: () => void; onPhoneCamera: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    box.current?.showModal();
    let stream: MediaStream | null = null;
    let gone = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const shoot = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob((b) => b && onShot(new File([b], "nuotrauka.jpg", { type: "image/jpeg" })), "image/jpeg", 0.9);
  };
  return (
    <dialog ref={box} className="camera" aria-label="Kamera" onClose={onClose}>
      {failed ? (
        <div className="stack camera-failed">
          <p>Kameros įjungti nepavyko. Gal programėlei neleista ja naudotis?</p>
          <button type="button" className="btn dark" onClick={onPhoneCamera}>
            Atidaryti telefono kamerą
          </button>
        </div>
      ) : (
        <video ref={video} playsInline muted autoPlay onLoadedMetadata={() => setReady(true)} />
      )}
      <div className="camera-bar">
        <button type="button" className="btn" onClick={() => box.current?.close()}>
          Atšaukti
        </button>
        {!failed && <button type="button" className="shutter" aria-label="Fotografuoti" disabled={!ready} onClick={shoot} />}
        <span />
      </div>
    </dialog>
  );
}

export function PhotoButtons({ take, disabled, multiple, onFiles }: { take: ReactNode; disabled: boolean; multiple?: boolean; onFiles: (files: File[]) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [filming, setFilming] = useState(false);
  const [lost] = useState(lostPhoto);
  // Back in the app with the page still here: nothing was lost, whether a photo came or not.
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && back();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);
  const picked = (e: ChangeEvent<HTMLInputElement>) => {
    back();
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // So that the same photo can be picked again.
    if (files.length) onFiles(files);
  };
  const open = (input: HTMLInputElement | null) => {
    leave();
    input?.click();
  };
  const phoneCamera = () => {
    setFilming(false);
    open(camera.current);
  };
  return (
    <>
      <input ref={camera} hidden type="file" accept="image/*" capture="environment" onChange={picked} />
      <input ref={gallery} hidden type="file" accept="image/*" multiple={multiple} onChange={picked} />
      <button
        type="button"
        className={typeof take === "string" ? "btn dark" : "btn"}
        aria-label="Fotografuoti"
        disabled={disabled}
        onClick={() => (typeof navigator.mediaDevices?.getUserMedia === "function" ? setFilming(true) : open(camera.current))}
      >
        {take}
      </button>
      <button type="button" className="btn" aria-label="Pasirinkti nuotrauką" disabled={disabled} onClick={() => open(gallery.current)}>
        <Line name="pictures" />
      </button>
      {filming && (
        <Camera
          onShot={(file) => {
            setFilming(false);
            onFiles([file]);
          }}
          onClose={() => setFilming(false)}
          onPhoneCamera={phoneCamera}
        />
      )}
      {lost && <p className="soft lost">Telefonas uždarė programėlę, kol rinkaisi nuotrauką, todėl ji nepasiekė. Pabandyk dar kartą.</p>}
    </>
  );
}

/** Slides up from the bottom. Closes with its button, a tap beside it, or Escape. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    // On a new press, not a click: the finger that opened it by holding is still down.
    <dialog ref={box} className="sheet" aria-label={title} onClose={onClose} onPointerDown={(e) => e.target === box.current && box.current.close()}>
      <div className="stack">
        <h2 className="lift">{title}</h2>
        {children}
        <button type="button" className="btn" onClick={() => box.current?.close()}>
          Uždaryti
        </button>
      </div>
    </dialog>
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
