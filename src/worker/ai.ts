import type { Context } from "hono";
import { type AppEnv } from "./util.ts";

const MODEL = "claude-sonnet-5-6";
const PER_DAY = 40;

export class AiError extends Error {
  status: 429 | 502 | 503;
  constructor(message: string, status: 429 | 502 | 503) {
    super(message);
    this.status = status;
  }
}

/** Asks Claude about photos and returns an answer that follows the schema. The photos are not kept anywhere. */
export async function ask(c: Context<AppEnv>, photos: string[], prompt: string, schema: object): Promise<unknown> {
  const key = c.env.ANTHROPIC_API_KEY;
  if (!key) throw new AiError("Claude dar neprijungtas. Kol kas įrašyk ranka.", 503);
  const used = await c.env.DB.prepare("INSERT INTO ai_use VALUES (?, 1) ON CONFLICT DO UPDATE SET count = count + 1 WHERE count < ?")
    .bind(new Date().toISOString().slice(0, 10), PER_DAY)
    .run();
  if (used.meta.changes !== 1) throw new AiError("Šiandien jau daug nuotraukų. Tęsim rytoj arba įrašyk ranka.", 429);

  const images = photos.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }));
  let res: Response;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 10_000,
        messages: [{ role: "user", content: [...images, { type: "text", text: prompt }] }],
        output_config: { effort: "low", format: { type: "json_schema", schema } },
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new AiError("Claude neatsako. Pabandyk dar kartą.", 502);
  }
  const body = (await res.json().catch(() => null)) as {
    stop_reason?: string;
    content?: { type: string; text?: string }[];
    error?: { type?: string; message?: string };
  } | null;
  if (!res.ok) {
    // Only the kind of error is logged, never what was sent.
    console.error("Claude", res.status, body?.error?.type);
    if (res.status === 401 || res.status === 403) throw new AiError("Claude raktas netinka. Patikrink jį „Cloudflare“.", 503);
    if (res.status === 402 || /credit/i.test(body?.error?.message ?? "")) throw new AiError("Baigėsi Claude kreditas. Papildyk jį „Claude Console“.", 503);
    if (res.status === 429 || res.status >= 500) throw new AiError("Claude dabar užimtas. Pabandyk po minutės.", 502);
    throw new AiError("Claude nepriėmė nuotraukos. Pabandyk kitą arba įrašyk ranka.", 502);
  }
  const text = body?.content?.find((b) => b.type === "text")?.text;
  if (body?.stop_reason !== "end_turn" || !text) throw new AiError("Nepavyko perskaityti. Pabandyk nufotografuoti iš naujo.", 502);
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError("Nepavyko perskaityti. Pabandyk nufotografuoti iš naujo.", 502);
  }
}
