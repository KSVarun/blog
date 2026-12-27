import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtemp, truncate, writeFile, rm } from "node:fs/promises";

const prefix = "uploads/" + "a".repeat(64) + "/";
const photo = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/F1FwBgAAAABJRU5ErkJggg==",
  "base64",
);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const types = {
  js: "text/javascript",
  html: "text/html",
  css: "text/css",
  svg: "image/svg+xml",
  webmanifest: "application/manifest+json",
};
async function fixture(t, { popup = false } = {}) {
  const errors = [];
  const uploads = new Map();
  const parts = [];
  const stats = { originals: 0, thumbs: 0 };
  let failPart = true;
  const files = Array.from({ length: 10000 }, (_, i) => ({
    key: prefix + "sha256/" + sha(String(i)),
    name: "Trip+" + i + ".jpg",
    type: "image/jpeg",
    uploadedAt: 1700000000000 - i,
    etag: '"abc"',
    size: photo.length,
  }));
  const thumbs = files.slice(0, 80).map((f) => ({
    ...f,
    key: f.key.replace("sha256", "thumbnails") + ".webp",
  }));
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const key = url.searchParams.get("key");
    const send = (data, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url.pathname === "/login") stats.loginRequest = true;
    if (url.pathname === "/web/session")
      return send({ prefix: stats.account || prefix });
    if (url.pathname === "/web/uploads") {
      if (stats.expired) return send({}, 401);
      if (stats.redirect) {
        res.writeHead(302, { Location: "/login" });
        return res.end();
      }
      await stats.listing;
      if (stats.fail) return send({}, 503);
      return send(
        url.searchParams.has("cursor")
          ? { files: thumbs }
          : { files, cursor: "p2" },
      );
    }
    if (url.pathname === "/web/object") {
      if (!key.includes("thumbnails/")) await stats.hold?.(req.method, key);
      if (key === prefix + "movie") {
        const match = req.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
        if (match) {
          const length = Number(match[2]) - Number(match[1]) + 1;
          stats.ranges = (stats.ranges || 0) + 1;
          res.writeHead(206, {
            "Content-Range": "bytes " + match[1] + "-" + match[2] + "/3000000",
            "Content-Length": length,
            etag: '"media"',
          });
          return res.end(Buffer.alloc(length, 1));
        }
        res.writeHead(200, { "Content-Length": 3000000, etag: '"media"' });
        return res.end();
      }
      if (req.method === "GET") {
        if (key.includes("thumbnails/")) stats.thumbs++;
        else stats.originals++;
        res.writeHead(200, {
          ETag: '"abc"',
          "Content-Type": "application/octet-stream",
          "Content-Length": photo.length,
        });
        return res.end(photo);
      }
      if (req.method === "HEAD") {
        if (!uploads.has(key)) return send({}, 404);
        res.writeHead(200, uploads.get(key));
        return res.end();
      }
      let size = 0;
      const check = createHash("md5");
      for await (const chunk of req) {
        size += chunk.length;
        check.update(chunk);
      }
      if (req.method === "PUT" && key.includes("thumbnails/")) return res.end();
      if (
        req.method === "PUT" &&
        req.headers["content-md5"] !== check.digest("base64")
      )
        return send({}, 400);
      const part = +url.searchParams.get("partNumber");
      if (part) {
        parts.push(part);
        if (part === 2 && failPart) {
          failPart = false;
          return send({}, 503);
        }
        res.setHeader("etag", '"part' + part + '"');
        return res.end();
      }
      if (req.method === "POST" && !url.searchParams.has("uploadId")) {
        stats.headers = req.headers;
        return res.end("<Response><UploadId>session</UploadId></Response>");
      }
      const h = req.method === "PUT" ? req.headers : stats.headers;
      uploads.set(key, {
        "x-amz-meta-original-filename-utf8":
          h["x-amz-meta-original-filename-utf8"],
        "x-amz-meta-upload-id": h["x-amz-meta-upload-id"],
        "x-amz-meta-sha256": key.split("/").pop(),
        etag: '"test"',
        "content-length": req.method === "PUT" ? size : 96000000,
      });
      res.setHeader("etag", '"test"');
      return res.end('<Response><ETag>"test"</ETag></Response>');
    }
    const name = url.pathname.slice(5) || "index.html";
    if (!/^[a-z]+\.[a-z]+$/.test(name)) return send({}, 404);
    try {
      const file = await readFile("dist/web/" + name);
      res.writeHead(200, {
        "Content-Type": types[name.split(".")[1]],
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:",
      });
      res.end(file);
    } catch {
      send({}, 404);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 390, height: 820 } });
  // A script-opened tab lets Chrome run its normal close flow. Automation's
  // force-close command can skip beforeunload in headless Chrome.
  const page = popup
    ? (
        await Promise.all([
          tab.waitForEvent("popup"),
          tab.evaluate(() => {
            window.open("about:blank");
          }),
        ])
      )[0]
    : tab;
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });

  await page.goto("http://127.0.0.1:" + server.address().port + "/web/");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const see = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const shot = async (name) => {
    if (process.env.R2_SHOTS)
      await page.screenshot({
        path: join(tmpdir(), "web-r2-" + name + ".png"),
      });
  };
  return { click, see, page, errors, stats, parts, uploads, shot };
}
test("10k files, virtualized browsing, viewer, sharing, settings and failed refresh", async (t) => {
  const { page, click, see, errors, stats, shot } = await fixture(t);
  await page.locator(".tile img").first().waitFor();
  assert.ok((await page.locator(".tile").count()) < 64);
  assert.equal(stats.originals, 0);
  await shot("gallery");
  await click("Trip 0.jpg");
  await see("1 of 10000");
  await page.locator(".stage img[src]").waitFor();
  await page.locator(".toolbar .preview").waitFor();
  await page.keyboard.press("ArrowRight");
  await see("2 of 10000");
  await click("Photo details");
  await see("Trip 1.jpg");
  await click("Close");
  await click("Share image");
  await page.getByText("Share queue").first().click();
  await see("Ready to share");
  await click("Remove batch");
  await click("Back");
  await click("Search");
  await page.getByPlaceholder("Search name or upload time").fill("Trip 9999");
  await click("Trip 9999.jpg");
  await see("1 of 1");
  await click("Back");
  await click("Close search");
  await click("Images");
  await click("All uploads");
  stats.fail = true;
  await click("Refresh");
  await page.getByText(/Couldn’t load files/).waitFor();
  assert.ok((await page.locator(".tile").count()) > 0);
  await click("Settings");
  await click("Dark");
  await click("Advanced");
  await shot("settings");
  await page.getByRole("button", { name: /Thumbnails/ }).click();
  await click("250 MB");
  await click("Save limit");
  await click("Auto upload");
  await click("Network and battery");
  await see("Battery");
  await page.reload();
  await see("All uploads");
  await page.locator(".tile").first().waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "Dark");
  assert.deepEqual(errors, []);
});
test("manual uploads, deduplication, and multipart retry from the first missing part", async (t) => {
  const { page, click, see, errors, parts, uploads, shot } = await fixture(t);
  await click("Upload files");
  const input = page.locator("input[type=file]");
  const bytes = Buffer.from("test data");
  for (const name of ["hello.txt", "copy.txt"]) {
    await input.setInputFiles({ name, mimeType: "text/plain", buffer: bytes });
    await click("Upload 1 file");
    await page
      .getByText(name === "hello.txt" ? / · Uploaded$/ : / · Already uploaded$/)
      .first()
      .waitFor();
  }
  assert.equal(uploads.size, 1);
  assert.ok(uploads.has(prefix + "sha256/" + sha(bytes)));
  const dir = await mkdtemp(join(tmpdir(), "r2-tests-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "large.dat");
  await writeFile(path, "");
  await truncate(path, 96000000);
  await input.setInputFiles(path);
  await click("Upload 1 file");
  await click("Retry");
  await page
    .getByText(/ · Uploaded$/)
    .nth(1)
    .waitFor();
  await shot("uploads");
  assert.deepEqual(parts, [1, 2, 2, 3]);
  await click("Successful");
  await page
    .getByText(/large.dat/)
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
});
test("native media ranges reuse 1 MiB blocks, including across a seek", async (t) => {
  const { page, stats, errors } = await fixture(t);
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  const url =
    "/web/stream?" +
    new URLSearchParams({
      key: prefix + "movie",
      version: '"media"',
      type: "video/mp4",
      size: 3000000,
    });
  const lengths = await page.evaluate(async (url) => {
    const results = [];
    for (const range of ["bytes=1000000-1100000", "bytes=2-300"]) {
      const r = await fetch(url, { headers: { Range: range } });
      results.push([r.status, (await r.arrayBuffer()).byteLength]);
    }
    return results;
  }, url);
  assert.deepEqual(lengths, [
    [206, 100001],
    [206, 299],
  ]);
  assert.equal(stats.ranges, 2);
  assert.deepEqual(errors, []);
});
test("folder scans keep duplicates and delete only a newly verified original with consent", async (t) => {
  const { page, click, see, errors, uploads } = await fixture(t);
  await click("Settings");
  await click("Auto upload");
  await page.evaluate(async (bytes) => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("photos", { create: true });
    for (const name of ["a.png", "b.png"]) {
      const entry = await folder.getFileHandle(name, { create: true });
      const out = await entry.createWritable();
      await out.write(new Uint8Array(bytes));
      await out.close();
    }
    window.showDirectoryPicker = async () => folder;
    const now = Date.now.bind(Date);
    Date.now = () => now() + 120000;
  }, Array.from(photo));
  await click("＋ Add folder");
  await see("photos");
  await page.getByText(/2 images · 0 videos · 0 over the limit/).waitFor();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("switch", { name: /Permanently delete/ }).click();
  await page.locator("input[role=switch]:checked").last().waitFor();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("label")]
        .find((e) => e.textContent.includes("Permanently delete"))
        .querySelector("input").checked,
  );
  await click("Back");
  await click("Network and battery");
  await page.locator("select").first().selectOption({ label: "Any network" });
  await click("Back");
  await page.getByRole("switch", { name: "Auto upload" }).click();
  await page.getByText(/1 new uploads/).waitFor();
  assert.equal(uploads.size, 1);
  const count = await page.evaluate(async () => {
    const folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle("photos");
    let n = 0;
    for await (const file of folder.values()) n++;
    return n;
  });
  assert.equal(count, 1);
  assert.deepEqual(errors, []);
});

const closeTab = (page) =>
  page.evaluate(() => {
    setTimeout(() => window.close(), 0);
  });
async function checkCloseWarning(page) {
  const [dialog] = await Promise.all([
    page.waitForEvent("dialog"),
    closeTab(page),
  ]);
  assert.equal(dialog.type(), "beforeunload");
  await dialog.dismiss();
  assert.equal(page.isClosed(), false);
}

test("closing the tab warns until the last overlapping transfer finishes", async (t) => {
  const { page, click, stats, errors } = await fixture(t, { popup: true });
  const photoJob = Promise.withResolvers();
  const uploadJob = Promise.withResolvers();
  t.after(() => {
    photoJob.resolve();
    uploadJob.resolve();
  });
  stats.hold = (method) =>
    method === "GET"
      ? photoJob.promise
      : method === "PUT"
        ? uploadJob.promise
        : undefined;

  const originalRequest = page.waitForRequest(
    (r) => r.method() === "GET" && r.url().includes("sha256%2F"),
  );
  await click("Trip 0.jpg");
  await originalRequest;
  await click("Back");
  await checkCloseWarning(page);

  await click("Upload files");
  await page.locator("input[type=file]").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("in progress"),
  });
  const putRequest = page.waitForRequest((r) => r.method() === "PUT");
  await click("Upload 1 file");
  await putRequest;
  photoJob.resolve();
  await page.locator(".tile .preview").first().waitFor({ state: "attached" });
  await checkCloseWarning(page);
  uploadJob.resolve();
  await page.getByText(/ · Uploaded$/).waitFor();
  assert.deepEqual(errors, []);
  page.on("dialog", async (dialog) => {
    errors.push(dialog.type());
    await dialog.accept();
  });
  const closed = page.waitForEvent("close");
  await closeTab(page);
  await closed;
  assert.deepEqual(errors, []);
});

test("sign-out asks once during a transfer and Cancel keeps the session and tab warning", async (t) => {
  const { page, click, stats, errors } = await fixture(t, { popup: true });
  const photoJob = Promise.withResolvers();
  t.after(() => photoJob.resolve());
  stats.hold = (method) => (method === "GET" ? photoJob.promise : undefined);
  const originalRequest = page.waitForRequest(
    (r) => r.method() === "GET" && r.url().includes("sha256%2F"),
  );
  await click("Trip 0.jpg");
  await originalRequest;
  await click("Back");
  await click("Settings");

  const logout = "**/cdn-cgi/access/logout";
  let redirects = 0;
  await page.route(logout, (route) => {
    redirects++;
    return route.fulfill({ contentType: "text/html", body: "Signed out" });
  });
  const dialogs = [];
  page.once("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.dismiss();
  });
  await click("Sign out");
  assert.deepEqual(dialogs, ["confirm"]);
  await checkCloseWarning(page);
  await click("Back");
  await page.getByRole("button", { name: "Trip 0.jpg" }).first().waitFor();
  assert.equal(redirects, 0);

  await click("Settings");
  dialogs.length = 0;
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.type());
    await dialog.accept();
  });
  await Promise.all([page.waitForURL(logout), click("Sign out")]);
  assert.deepEqual(dialogs, ["confirm"]);
  assert.equal(redirects, 1);
  assert.deepEqual(errors, []);
});

test("session expiry hides photos and restores only the verified gallery while refresh is pending", async (t) => {
  const { page, click, see, stats, errors, shot } = await fixture(t);
  await page.locator(".tile img").first().waitFor();
  stats.expired = true;
  await click("Refresh");
  await see("Session expired");
  assert.equal(await page.locator(".tile").count(), 0);
  await shot("expiry");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot("expiry-dark");
  stats.expired = false;
  const pending = Promise.withResolvers();
  t.after(() => pending.resolve());
  stats.listing = pending.promise;
  // No thumbnail downloads can help the gallery during this sign-in.
  await page.route("**/web/object?*", (route) => route.abort());
  await click("Sign in with Cloudflare");
  await page.locator(".tile img").first().waitFor();
  assert.equal(await page.locator(".tiles .pulse").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "Refresh" }).isDisabled(),
    true,
  );

  stats.account = "uploads/" + "b".repeat(64) + "/";
  await page.reload();
  await page.locator(".tiles .pulse").first().waitFor();
  assert.equal(await page.locator(".tile").count(), 0);
  assert.deepEqual(errors, []);
});

test("a Cloudflare login redirect opens the session screen without following it", async (t) => {
  const { page, click, see, stats, errors } = await fixture(t);
  await page.locator(".tile img").first().waitFor();
  stats.redirect = true;
  await click("Refresh");
  await see("Session expired");
  assert.equal(stats.loginRequest, undefined);
  assert.deepEqual(errors, []);
});

test("a failed session check offers a retry without showing cached photos", async (t) => {
  const { page, click, see, errors } = await fixture(t);
  await page.locator(".tile img").first().waitFor();
  await page.route(
    "**/web/session",
    (route) => route.fulfill({ status: 503, body: "unavailable" }),
    { times: 1 },
  );
  await page.reload();
  await see("Gallery unavailable");
  assert.equal(await page.locator(".tile").count(), 0);
  await click("Try again");
  await page.locator(".tile img").first().waitFor();
  assert.deepEqual(errors, []);
});
