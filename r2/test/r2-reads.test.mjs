import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const prefix = "uploads/" + "a".repeat(64) + "/";
const hash = "b".repeat(64);
const key = prefix + "sha256/" + hash;
const thumb = prefix + "thumbnails/" + hash + ".webp";

// Exercise the actual Worker and R2 runtime. Stub only the session that Android
// issues after Access authentication, never the object requests themselves.
async function fixture(t, outboundService) {
  const { outputFiles } = await build({
    entryPoints: ["worker/index.js"],
    bundle: true,
    format: "esm",
    write: false,
    plugins: [
      {
        name: "fixture-session",
        setup(build) {
          build.onResolve({ filter: /^\.\/android\.js$/ }, () => ({
            path: "session",
            namespace: "test",
          }));
          build.onLoad({ filter: /.*/, namespace: "test" }, () => ({
            contents: `
      const prefix = ${JSON.stringify(prefix)}
      export default {async fetch(){
        return Response.json({prefix,endpoint:"https://example.invalid",bucket:"private",accessKeyId:"fixture",secretAccessKey:"fixture",sessionToken:"fixture"})
      }}
    `,
          }));
        },
      },
    ],
  });
  const runtime = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: "r2",
          modules: true,
          script: outputFiles[0].text,
          compatibilityDate: "2026-11-25",
          r2Buckets: ["UPLOADS"],
          outboundService,
          serviceBindings: {
            ASSETS: async (req) => {
              const name = new URL(req.url).pathname.slice(5) || "index.html";
              const types = {
                js: "text/javascript",
                css: "text/css",
                html: "text/html",
                svg: "image/svg+xml",
                webmanifest: "application/manifest+json",
              };
              if (!/^[a-z]+\.[a-z]+$/.test(name))
                return new Response(null, { status: 404 });
              return new Response(await readFile("dist/web/" + name), {
                headers: { "Content-Type": types[name.split(".")[1]] },
              });
            },
          },
        },
      ],
    }),
  );
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("UPLOADS");
  return { bucket, runtime };
}
test("R2 binding serves thumbnails, originals, HEAD and versioned video ranges", async (t) => {
  const { bucket, runtime } = await fixture(t);
  const data = "abcdefghij";
  const file = await bucket.put(key, data, {
    httpMetadata: { contentType: "video/mp4" },
    customMetadata: {
      "original-filename-utf8": "sample.mp4",
      "upload-id": "attempt",
      sha256: hash,
    },
  });
  await bucket.put(thumb, "thumbnail", {
    httpMetadata: { contentType: "image/webp" },
  });
  const get = (path, { method = "GET", version, headers = {} } = {}) => {
    const params = new URLSearchParams({ key: path });
    if (version) params.set("version", version);
    return runtime.dispatchFetch("https://example.org/web/object?" + params, {
      method,
      headers: { "cf-access-jwt-assertion": "fixture", ...headers },
    });
  };
  const thumbnail = await get(thumb);
  assert.equal(thumbnail.status, 200);
  assert.equal(thumbnail.headers.get("Content-Type"), "image/webp");
  assert.equal(await thumbnail.text(), "thumbnail");
  const head = await get(key, { method: "HEAD", version: file.httpEtag });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), String(data.length));
  assert.equal(head.headers.get("etag"), file.httpEtag);
  assert.equal(head.headers.get("x-amz-meta-upload-id"), "attempt");
  assert.equal(head.headers.get("x-amz-meta-sha256"), hash);
  assert.equal(await head.text(), "");
  const full = await get(key, { headers: { "If-Match": file.httpEtag } });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("Content-Range"), null);
  assert.equal(full.headers.get("Content-Type"), "video/mp4");
  assert.equal(await full.text(), data);
  for (const [range, expected, content] of [
    ["bytes=2-4", "bytes 2-4/10", "cde"],
    ["bytes=7-", "bytes 7-9/10", "hij"],
    ["bytes=0-9", "bytes 0-9/10", data],
    ["bytes=0-100", "bytes 0-9/10", data],
    ["bytes=-2", "bytes 8-9/10", "ij"],
  ]) {
    const partial = await get(key, {
      version: file.httpEtag,
      headers: { Range: range },
    });
    assert.equal(partial.status, 206, range);
    assert.equal(partial.headers.get("Content-Range"), expected);
    assert.equal(partial.headers.get("Content-Length"), String(content.length));
    assert.equal(await partial.text(), content);
  }
  assert.equal(
    (await get(key, { headers: { Range: "bytes=100-" } })).status,
    416,
  );
  assert.equal(
    (await get(key, { headers: { "If-Match": '"old"' } })).status,
    412,
  );
  assert.equal(
    (await get(key, { method: "HEAD", version: '"old"' })).status,
    412,
  );
  assert.equal((await get(prefix + "missing")).status, 404);
  assert.equal((await get("uploads/other/secret")).status, 403);
  const doc = prefix + "file.html";
  await bucket.put(doc, "<h1>unsafe</h1>", {
    httpMetadata: { contentType: "text/html" },
  });
  const attachment = await get(doc);
  assert.equal(
    attachment.headers.get("Content-Type"),
    "application/octet-stream",
  );
  assert.equal(attachment.headers.get("Content-Disposition"), "attachment");
  await attachment.body.cancel();
});

test("Chrome decodes the thumbnail and original, downloads unchanged bytes and plays video through the Worker", async (t) => {
  const { bucket, runtime } = await fixture(t);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4z8DwHwAFAAH/F1FwBgAAAABJRU5ErkJggg==",
    "base64",
  );
  await bucket.put(key, png, {
    httpMetadata: { contentType: "image/png" },
    customMetadata: { "original-filename-utf8": "photo.png" },
  });
  await bucket.put(thumb, png, { httpMetadata: { contentType: "image/png" } });
  await bucket.put(
    prefix + "sha256/" + "c".repeat(64),
    await readFile("test/green.mp4"),
    {
      httpMetadata: { contentType: "video/mp4" },
      customMetadata: { "original-filename-utf8": "green.mp4" },
    },
  );
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.addInitScript(() => {
    window.showSaveFilePicker = undefined;
  });
  page.on("pageerror", (e) => console.log(e.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  await page.goto(new URL("/web/", await runtime.ready).href);
  await page.waitForFunction(
    () => document.querySelector(".tile img")?.naturalWidth === 1,
  );
  await click("photo.png");
  await page.locator(".toolbar .preview").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".stage img")?.naturalWidth === 1,
  );
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    click("Download image"),
  ]);
  assert.deepEqual(await readFile(await download.path()), png);
  await click("Back");
  await click("Images");
  await click("Other files");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await click("green.mp4");
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0,
  );
  assert.equal(await page.locator("video").evaluate((v) => v.videoWidth), 160);
});

test("workerd sends signed writes without following or forwarding redirects", async (t) => {
  const requests = [];
  const { runtime } = await fixture(t, async (req) => {
    requests.push({
      url: req.url,
      method: req.method,
      headers: req.headers,
      body: await req.text(),
    });
    return requests.length === 1
      ? new Response(null, { headers: { etag: '"written"' } })
      : Response.redirect("https://redirect.invalid/", 307);
  });
  const origin = "https://example.org";
  const put = () =>
    runtime.dispatchFetch(
      origin + "/web/object?" + new URLSearchParams({ key }),
      {
        method: "PUT",
        headers: {
          origin,
          "x-r2-upload": "1",
          "cf-access-jwt-assertion": "fixture",
          "Content-Type": "image/png",
          "x-amz-meta-upload-id": "test",
          "x-amz-meta-original-filename-utf8": "file.png",
        },
        body: "file bytes",
      },
    );
  const success = await put();
  assert.equal(success.status, 200);
  assert.equal(success.headers.get("etag"), '"written"');
  assert.equal(requests[0].method, "PUT");
  assert.equal(requests[0].body, "file bytes");
  assert.equal(requests[0].headers.get("if-none-match"), "*");
  assert.equal(requests[0].headers.get("x-amz-meta-sha256"), hash);
  assert.match(requests[0].headers.get("authorization"), /^AWS4-HMAC-SHA256 /);
  assert.equal(requests[0].headers.has("cf-access-jwt-assertion"), false);
  const redirected = await put();
  assert.equal(redirected.status, 502);
  assert.equal(redirected.headers.has("location"), false);
  assert.equal(requests.length, 2);
});

test("DNG viewer reads a rotated embedded JPEG without downloading the RAW original", async (t) => {
  const { bucket, runtime } = await fixture(t);
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const jpeg = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 32;
      return canvas.toDataURL("image/jpeg").split(",")[1];
    }),
    "base64",
  );
  // A little-endian TIFF header with a directory near the end of the file.
  const raw = Buffer.alloc(65536);
  raw.write("II");
  raw.writeUInt16LE(42, 2);
  raw.writeUInt32LE(65000, 4);
  jpeg.copy(raw, 1000);
  const tags = [
    [259, 7],
    [273, 1000],
    [279, jpeg.length],
    [274, 6],
  ];
  raw.writeUInt16LE(tags.length, 65000);
  tags.forEach(([tag, value], i) => {
    const p = 65002 + 12 * i;
    raw.writeUInt16LE(tag, p);
    raw.writeUInt16LE(4, p + 2);
    raw.writeUInt32LE(1, p + 4);
    raw.writeUInt32LE(value, p + 8);
  });
  await bucket.put(key, raw, {
    httpMetadata: { contentType: "image/x-adobe-dng" },
    customMetadata: { "original-filename-utf8": "camera.dng" },
  });
  await bucket.put(thumb, jpeg, {
    httpMetadata: { contentType: "image/jpeg" },
  });
  const requests = [];
  page.on("request", (r) => {
    if (new URL(r.url()).searchParams.get("key") === key)
      requests.push(r.headers().range);
  });
  await page.goto(new URL("/web/", await runtime.ready).href);
  await page.getByRole("button", { name: "camera.dng" }).click();
  await page.locator(".toolbar .preview").waitFor();
  await page.waitForFunction(
    () => document.querySelector(".stage img")?.naturalHeight === 64,
  );
  assert.deepEqual(requests, [
    "bytes=0-7",
    "bytes=65000-65535",
    "bytes=1000-" + (999 + jpeg.length),
  ]);
  assert.equal(await page.locator(".toolbar .original").count(), 0);
});
