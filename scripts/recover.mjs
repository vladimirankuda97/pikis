// Makes a one-time code for someone who lost access to their phone or passkey.
// Usage: npm run recover -- Laura          (your own computer)
//        npm run recover -- Laura --remote (the live app)
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

const [name, where = "--local"] = process.argv.slice(2);
if (!name || !["--local", "--remote"].includes(where)) {
  console.error("Usage: npm run recover -- <name> [--remote]");
  process.exit(1);
}
const abc = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";
const code = [...randomBytes(20)].map((b) => abc[b % 32]).join("").match(/.{5}/g).join("-");
const hash = createHash("sha256").update(code).digest("base64url");
const sql = `INSERT INTO codes SELECT '${hash}', id, ${Date.now() + 48 * 36e5} FROM users WHERE name = '${name.replaceAll("'", "''")}' RETURNING 1 AS made`;
const out = execFileSync("npx", ["wrangler", "d1", "execute", "pikis", where, "--json", "--command", sql], { encoding: "utf8" });
if (!out.includes('"made"')) {
  console.error(`No account called ${name}.`);
  process.exit(1);
}
console.log(`\nCode for ${name} (works once, for 48 hours):\n\n  ${code}\n`);
