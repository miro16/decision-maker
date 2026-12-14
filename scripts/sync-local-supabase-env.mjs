import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";

const npxBin = process.platform === "win32" ? "npx.cmd" : "npx";
const out = execFileSync(npxBin, ["supabase", "status", "-o", "env"], {
  encoding: "utf8",
  shell: process.platform === "win32",
  stdio: ["ignore", "pipe", "pipe"],
});

const env = Object.fromEntries(
  out
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((match) => [match[1], match[2].replace(/^"|"$/g, "")]),
);

const url = env.API_URL;
const anon = env.ANON_KEY;
const service = env.SERVICE_ROLE_KEY;
if (!url || !anon || !service) {
  throw new Error("supabase status did not provide API_URL/ANON_KEY/SERVICE_ROLE_KEY");
}

const appEnv = `SUPABASE_URL=${url}\nSUPABASE_KEY=${anon}\n`;
writeFileSync(".env", appEnv);
writeFileSync(".dev.vars", appEnv);
writeFileSync(
  ".env.smoke",
  `${appEnv}SUPABASE_SERVICE_ROLE_KEY=${service}\nAPI_URL=${url}\nSERVICE_ROLE_KEY=${service}\n`,
);

const check = readFileSync(".env", "utf8");
if (!check.includes("127.0.0.1") && !check.includes("localhost")) {
  throw new Error(`expected local API URL, got host from: ${url}`);
}
console.log(`Synced local Supabase env -> .env, .dev.vars, .env.smoke (${url})`);
