// Wrap the installed Android Worker. Keep account configuration and secrets out of Git.
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const root =
  process.env.ANDROID ||
  join(homedir(), "Documents", "ChatGPT", "upload to s3");
const cf = join(root, "cloudflare");
const config = JSON.parse(await readFile(join(cf, "wrangler.jsonc"), "utf8"));
if (
  config.name !== "r2-upload-credentials" ||
  !config.vars.ACCESS_AUDIENCE ||
  !config.workers_dev
)
  throw Error("Check the Access-protected Android Worker configuration.");
await mkdir(".worker", { recursive: true });
await copyFile(join(cf, "src/index.js"), ".worker/android.js");
await copyFile("worker/object.js", ".worker/object.js");
await copyFile("worker/index.js", ".worker/index.js");
await writeFile(
  ".worker/wrangler.json",
  JSON.stringify({
    ...config,
    main: "index.js",
    assets: { directory: "../dist", binding: "ASSETS", run_worker_first: true },
  }),
);
execFileSync(
  process.env.WRANGLER || "wrangler",
  [
    "deploy",
    "--config",
    ".worker/wrangler.json",
    "--keep-vars",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
