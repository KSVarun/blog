// Serve native media elements from bounded, version-checked R2 ranges.
// Keep only a small LRU in memory. Every new playback checks Access first.
const chunk = 1024 * 1024;
const blocks = new Map();
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("message", (event) => {
  if (event.data === "clear") blocks.clear();
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin === location.origin && url.pathname === "/web/stream")
    event.respondWith(stream(event.request, url));
});
async function stream(request, url) {
  const params = url.searchParams;
  const size = Number(params.get("size")),
    version = params.get("version");
  const type = params.get("type");
  if (
    !Number.isSafeInteger(size) ||
    size <= 0 ||
    !version ||
    !/^(video|audio)\/[\w.+-]+$/.test(type)
  )
    return Response.error();
  const range = request.headers.get("range");
  const match = range?.match(/^bytes=(\d+)-(\d*)$/i);
  let start = Number(match?.[1] || 0);
  const end = Math.min(size - 1, Number(match?.[2] || size - 1));
  if (start > end || (range && !match))
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */" + size },
    });
  const target =
    "/web/object?" + new URLSearchParams({ key: params.get("key"), version });
  const head = await fetch(target, { method: "HEAD", redirect: "error" });
  if (
    !head.ok ||
    head.headers.get("ETag") !== version ||
    Number(head.headers.get("Content-Length")) !== size
  )
    return Response.error();
  const headers = {
    "Content-Type": type,
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (range)
    headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
  let cancelled = false;
  const body = new ReadableStream({
    async pull(controller) {
      const offset = Math.floor(start / chunk) * chunk;
      const last = Math.min(offset + chunk, size) - 1;
      const key = target + ":" + offset;
      let data = blocks.get(key);
      if (!data) {
        const response = await fetch(target, {
          headers: { Range: "bytes=" + offset + "-" + last },
          redirect: "error",
        });
        if (
          response.status !== 206 ||
          response.headers.get("ETag") !== version ||
          response.headers.get("Content-Range") !==
            "bytes " + offset + "-" + last + "/" + size
        )
          throw Error("Media changed.");
        data = new Uint8Array(await response.arrayBuffer());
        if (data.length !== last - offset + 1) throw Error("Incomplete range.");
      }
      if (cancelled) return;
      blocks.delete(key);
      blocks.set(key, data);
      while (blocks.size > 16) blocks.delete(blocks.keys().next().value);
      const next = Math.min(last, end) + 1;
      controller.enqueue(data.slice(start - offset, next - offset));
      start = next;
      if (start > end) controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  return new Response(body, { status: range ? 206 : 200, headers });
}
