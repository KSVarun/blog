import { test } from "node:test";
import assert from "node:assert/strict";
import { object } from "../worker/object.js";
import { pool } from "../src/store.js";
import { transfer } from "../src/media.js";
import { eligible, networkPolicy } from "../src/automatic.js";

const scope = {
  prefix: "uploads/" + "a".repeat(64) + "/",
  endpoint: "https://example.invalid",
  bucket: "private",
  accessKeyId: "test",
  secretAccessKey: "test",
  sessionToken: "test",
};
const key = scope.prefix + "sha256/" + "b".repeat(64);
const origin = "https://example.org";
function proxy(params, method = "GET", headers = {}) {
  return object(
    new Request(
      origin + "/web/object?" + new URLSearchParams({ key, ...params }),
      { method, headers },
    ),
    scope,
  );
}
const write = { Origin: origin, "X-R2-Upload": "1" };
test("reject cross-account keys, traversal, cross-origin writes and object deletion", async () => {
  for (const bad of ["other", scope.prefix + "../file", scope.prefix])
    assert.equal((await proxy({ key: bad })).status, 403);
  assert.equal((await proxy({}, "DELETE", write)).status, 405);
  assert.equal(
    (await proxy({}, "PUT", { ...write, Origin: "https://example.net" }))
      .status,
    403,
  );
  assert.equal((await proxy({}, "PUT", { Origin: origin })).status, 403);
});
test("stream only the authorized range and force conditional writes", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (r) => {
    calls.push(r);
    return new Response("abc", {
      headers: { "content-type": "text/html", etag: '"a"' },
    });
  });
  const response = await proxy({ version: '"a"' }, "GET", {
    Range: "bytes=0-2",
    Cookie: "private",
  });
  assert.equal(
    response.headers.get("Content-Type"),
    "application/octet-stream",
  );
  assert.equal(response.headers.get("Content-Disposition"), "attachment");
  assert.equal(calls[0].headers.get("cookie"), null);
  assert.equal(calls[0].headers.get("Range"), "bytes=0-2");
  assert.equal(calls[0].headers.get("If-Match"), '"a"');
  await proxy({}, "PUT", write);
  await proxy({ uploadId: "job" }, "POST", write);
  for (const request of calls.slice(1)) {
    assert.equal(request.headers.get("if-none-match"), "*");
    assert.ok(request.url.startsWith(scope.endpoint + "/private/" + key));
  }
});
test("resume at last received byte and reject changed versions", async (t) => {
  let n = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (++n === 1) return new Response("abc", { headers: { etag: '"a"' } });
    assert.equal(init.headers.Range, "bytes=3-");
    return new Response("def", {
      status: 206,
      headers: { etag: '"a"', "Content-Range": "bytes 3-5/6" },
    });
  });
  const chunks = [];
  await transfer({ size: 6, key, etag: '"a"' }, (bytes) => chunks.push(bytes));
  assert.equal(Buffer.concat(chunks).toString(), "abcdef");
  n = 0;
  await assert.rejects(
    transfer({ size: 6, key, etag: '"b"' }, () => {}),
    /changed/,
  );
});
test("bounded concurrent work survives failed tasks", async () => {
  let active = 0,
    maximum = 0;
  const run = pool(2);
  const jobs = Array.from({ length: 100 }, (_, i) =>
    run(async () => {
      maximum = Math.max(++active, maximum);
      await Promise.resolve();
      active--;
      if (!i) throw Error("first task failed");
    }),
  );
  assert.equal(
    (await Promise.allSettled(jobs)).filter((r) => r.status === "fulfilled")
      .length,
    99,
  );
  assert.equal(maximum, 2);
});
test("folder age, size, network and battery guards", () => {
  const folder = { images: true, videos: true };
  const image = { name: "sample.jpg", lastModified: 100000, size: 49999999 };
  assert.equal(eligible(image, folder, 159999), undefined);
  assert.equal(eligible(image, folder, 160000), "images");
  assert.equal(eligible({ ...image, size: 50000000 }, folder), "skipped");
  assert.equal(
    eligible({ ...image, name: "a.mp4", size: 500000000 }, folder),
    "skipped",
  );
  assert.ok(networkPolicy({ images: "Wi-Fi only" }, "images", {}));
  assert.ok(networkPolicy({ charging: true }, "videos", { type: "wifi" }));
  assert.equal(
    networkPolicy({ images: "Wi-Fi only" }, "images", { type: "wifi" }),
    undefined,
  );
});
