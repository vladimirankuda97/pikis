import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { type FormEvent, useState } from "react";
import { ApiError, api, errorText } from "./lib.ts";
import { ErrorText, Pikis } from "./ui.tsx";

type User = { name: string };
type RegOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
type AuthOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

export function Login({ fresh, onIn }: { fresh: boolean; onIn: (u: User) => void }) {
  const linked = new URLSearchParams(location.hash.slice(1)).get("kodas") ?? "";
  const [joining, setJoining] = useState(fresh || linked !== "");
  const [code, setCode] = useState(linked);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (work: () => Promise<User>) => {
    setBusy(true);
    setError("");
    try {
      const user = await work();
      history.replaceState(null, "", "/");
      onIn(user);
    } catch (e) {
      setError(e instanceof ApiError ? errorText(e) : "Telefonas nepatvirtino. Pabandyk dar kartą.");
      setBusy(false);
    }
  };

  const login = () =>
    run(async () => {
      const optionsJSON = await api<AuthOptions>("/auth/login/options", "POST");
      const answer = await startAuthentication({ optionsJSON });
      return (await api<{ user: User }>("/auth/login/verify", "POST", answer)).user;
    });

  const join = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const optionsJSON = await api<RegOptions>("/auth/register/options", "POST", { code, name });
      const answer = await startRegistration({ optionsJSON });
      return (await api<{ user: User }>("/auth/register/verify", "POST", answer)).user;
    });
  };

  return (
    <main className="login">
      <Pikis />
      <h1>Pikis</h1>
      {joining ? (
        <form className="stack" onSubmit={join}>
          <p className="soft">
            {fresh ? "Sukurk pirmą paskyrą su savo pradžios kodu." : "Įvesk gautą kodą. Prisijungsi veidu arba pirštu, slaptažodžio nereikės."}
          </p>
          <label>
            Kodas
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} required autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
          </label>
          <label>
            Tavo vardas
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="given-name" required={fresh} />
          </label>
          <button type="submit" className="btn main" disabled={busy}>
            Sukurti prisijungimą
          </button>
        </form>
      ) : (
        <div className="stack">
          <p className="soft">Judam kartu.</p>
          <button type="button" className="btn main" onClick={login} disabled={busy}>
            Prisijungti
          </button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {!fresh && (
        <button type="button" className="link" onClick={() => (setJoining(!joining), setError(""))}>
          {joining ? "Jau turiu paskyrą" : "Turiu kodą"}
        </button>
      )}
    </main>
  );
}
