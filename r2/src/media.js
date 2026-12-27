import { isDng, dngPreview } from "./dng.js";
import { warnWhile } from "./unload.js";
import exifr from "exifr";
import {
  prefix,
  db,
  log,
  cache,
  cached,
  pool,
  has,
  remoteThumbs,
  version,
  objectURL,
  request,
  signal,
  isImage,
} from "./store.js";
const downloads = pool(2),
  thumbnails = pool(5),
  renders = pool(1);
const originals = new Map(),
  pendingThumbs = new Map();
export const progress = new Map();
export async function thumbKey(f) {
  const hash = f.key.slice((prefix + "sha256/").length);
  if (f.key.startsWith(prefix + "sha256/") && /^[a-f0-9]{64}$/.test(hash))
    return prefix + "thumbnails/" + hash + ".webp";
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("legacy:" + f.key + ":" + f.etag),
  );
  return (
    prefix +
    "thumbnails/" +
    Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("") +
    ".webp"
  );
}
export async function thumbnail(f, alive = () => true) {
  const found = await cached("thumb", f);
  if (found) return found.blob;
  const key = await thumbKey(f);
  if (!remoteThumbs.has(key)) return;
  if (pendingThumbs.has(key)) return pendingThumbs.get(key);
  if (!alive()) return;
  return thumbnails(async () => {
    if (!alive()) return;
    if (has("thumb", f)) return (await cached("thumb", f))?.blob;
    if (pendingThumbs.has(key)) return pendingThumbs.get(key);
    const p = request(objectURL(key))
      .then((r) => r.blob())
      .then(async (blob) => {
        await cache("thumb", f, blob);
        return blob;
      })
      .finally(() => pendingThumbs.delete(key));
    pendingThumbs.set(key, p);
    return p;
  });
}
let publishing = false;
export async function publish() {
  if (publishing) return;
  publishing = true;
  try {
    for (const id of await db.getAllKeys(
      "state",
      IDBKeyRange.bound("publish:", "publish;"),
    )) {
      if (!String(id).startsWith("publish:")) continue;
      const key = id.slice(8);
      const blob = await db.get("state", id);
      if (!blob) continue;
      try {
        await warnWhile(
          request(objectURL(key), {
            method: "PUT",
            headers: { "X-R2-Upload": "1" },
            body: blob,
          }),
        );
      } catch (e) {
        if (e.status !== 412) {
          log("thumbnail.publish_failed");
          continue;
        }
      }
      remoteThumbs.add(key);
      await db.delete("state", id);
    }
  } finally {
    publishing = false;
  }
}
// Map TIFF orientation to the upright image space, including mirrored shots.
const transforms = [
  null,
  [1, 0, 0, 1],
  [-1, 0, 0, 1],
  [-1, 0, 0, -1],
  [1, 0, 0, -1],
  [0, 1, 1, 0],
  [0, 1, -1, 0],
  [0, -1, -1, 0],
  [0, -1, 1, 0],
];
export async function renderImage(source, longest, orientation = 1) {
  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const matrix = transforms[orientation] || transforms[1];
    canvas.width = matrix[0] ? width : height;
    canvas.height = matrix[0] ? height : width;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.transform(...matrix, 0, 0);
    ctx.drawImage(bitmap, -width / 2, -height / 2, width, height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(Error("Could not render image.")),
        "image/webp",
        longest === 512 ? 0.82 : 0.92,
      ),
    );
  } finally {
    bitmap.close();
  }
}
export async function makeThumb(f, source) {
  if (!isImage(f)) return;
  const key = await thumbKey(f);
  if (has("thumb", f) && remoteThumbs.has(key)) return;
  const input =
    isDng(f) && source.type !== "image/webp"
      ? await embeddedPreview(f, source)
      : { blob: source };
  const blob = await renders(() =>
    renderImage(input.blob, 512, input.orientation),
  );
  await cache("thumb", f, blob);
  signal("thumb");
  if (!remoteThumbs.has(key) && blob.type === "image/webp") {
    await db.put("state", blob, "publish:" + key);
    publish();
  }
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function reconnect(attempt) {
  await wait(600 * 2 ** attempt);
  if (navigator.onLine === false)
    await new Promise((resolve) => {
      const done = () => {
        removeEventListener("online", done);
        clearTimeout(timeout);
        resolve();
      };
      const timeout = setTimeout(done, 120000);
      addEventListener("online", done);
    });
}
export function validate(r, file, offset) {
  const length = r.headers.get("Content-Length");
  if (
    !file.etag ||
    r.headers.get("etag") !== file.etag ||
    (length !== null && Number(length) !== file.size - offset) ||
    (offset
      ? r.status !== 206 ||
        r.headers.get("Content-Range") !==
          "bytes " + offset + "-" + (file.size - 1) + "/" + file.size
      : r.status !== 200)
  ) {
    throw Object.assign(Error("The file changed. Refresh and try again."), {
      invalid: true,
    });
  }
}
export async function transfer(f, write, report = () => {}) {
  let offset = 0,
    previous = -1;
  for (let retry = 0; ; retry++) {
    let reader;
    try {
      const headers = { "If-Match": f.etag };
      if (offset) {
        headers.Range = "bytes=" + offset + "-";
        log("download.resume", { offset });
      }
      const response = await request(objectURL(f.key), {
        headers,
        signal: AbortSignal.timeout(30 * 60 * 1000),
      });
      reader = response.body?.getReader();
      validate(response, f, offset);
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > f.size)
          throw Object.assign(Error("Incorrect download length."), {
            invalid: true,
          });
        try {
          await write(value);
        } catch (e) {
          throw Object.assign(Error(e.message), { invalid: true });
        }
        offset += value.length;
        const pct = Math.floor((100 * offset) / f.size);
        if (pct !== previous) {
          report(pct);
          previous = pct;
        }
      }
      if (offset !== f.size) throw Error("Incomplete download.");
      return;
    } catch (e) {
      await reader?.cancel().catch(() => {});
      if (
        e.invalid ||
        retry >= 3 ||
        (e.status && e.status < 500 && ![408, 429].includes(e.status))
      )
        throw e;
      if (offset === f.size && offset > 0) return;
      log("download.retry", { retry: retry + 1, offset });
      await reconnect(retry);
    }
  }
}
export async function cleanTemp() {
  if (!navigator.storage?.getDirectory) return;
  const root = await navigator.storage.getDirectory();
  for await (const handle of root.values()) {
    if (handle.kind !== "file" || !handle.name.startsWith("r2-temp-")) continue;
    const file = await handle.getFile();
    if (Date.now() - file.lastModified > 2 * 3600000)
      await root.removeEntry(file.name);
  }
}
export function original(f) {
  const id = version(f);
  if (originals.has(id)) return originals.get(id);
  progress.set(id, 0);
  signal("progress");
  const task = downloads(async () => {
    if (isImage(f)) {
      const stored = await cached("original", f);
      if (stored) {
        log("image.original.hit");
        return stored.blob;
      }
    }
    log("original.download_start", { bytes: f.size });
    // Large share batches must not accumulate whole videos on the JS heap.
    if (f.size > 32 * 1048576 && navigator.storage?.getDirectory) {
      const root = await navigator.storage.getDirectory();
      const path = "r2-temp-" + crypto.randomUUID();
      const entry = await root.getFileHandle(path, { create: true });
      try {
        const out = await entry.createWritable();
        try {
          await transfer(
            f,
            (part) => out.write(part),
            (pct) => {
              progress.set(id, pct);
              signal("progress");
            },
          );
          await out.close();
        } catch (e) {
          await out.abort().catch(() => {});
          throw e;
        }
        const file = await entry.getFile();
        const blob = file.slice(0, file.size, f.type);
        if (isImage(f)) await cache("original", f, blob);
        return blob;
      } catch (e) {
        await root.removeEntry(path).catch(() => {});
        throw e;
      }
    }
    const chunks = [];
    await transfer(
      f,
      (chunk) => {
        chunks.push(chunk);
      },
      (pct) => {
        progress.set(id, pct);
        signal("progress");
      },
    );
    const blob = new Blob(chunks, { type: f.type });
    if (isImage(f)) await cache("original", f, blob);
    return blob;
  }).finally(() => {
    originals.delete(id);
    progress.delete(id);
    signal("progress");
  });
  originals.set(id, task);
  return task;
}
const previews = new Map();
export function preview(f) {
  const id = version(f);
  if (!previews.has(id))
    previews.set(
      id,
      warnWhile(buildPreview(f)).finally(() => previews.delete(id)),
    );
  return previews.get(id);
}
async function embeddedPreview(f, local) {
  return dngPreview(f.size, async (offset, length) => {
    if (local) return local.slice(offset, offset + length).arrayBuffer();
    const range = offset + "-" + (offset + length - 1);
    const response = await request(objectURL(f.key), {
      headers: {
        Range: "bytes=" + range,
        "If-Match": f.etag,
      },
    });
    if (
      response.status !== 206 ||
      response.headers.get("etag") !== f.etag ||
      response.headers.get("content-range") !== "bytes " + range + "/" + f.size
    ) {
      await response.body?.cancel();
      throw Error("DNG preview changed. Refresh and retry.");
    }
    return response.arrayBuffer();
  });
}
async function buildPreview(f) {
  const hit = await cached("preview", f);
  if (hit) {
    log("image.preview.hit");
    if (!has("thumb", f))
      warnWhile(makeThumb(f, hit.blob)).catch(() => log("thumbnail.failed"));
    return hit;
  }
  const { blob: source, orientation } = isDng(f)
    ? await downloads(async () =>
        embeddedPreview(f, (await cached("original", f))?.blob),
      )
    : { blob: await original(f) };
  const info = await exifr
    .parse(source, { pick: ["DateTimeOriginal"], reviveValues: false })
    .catch(() => null);
  const captured = info?.DateTimeOriginal;
  const blob = await renders(() => renderImage(source, 2048, orientation));
  const small = await renders(() => renderImage(blob, 1440));
  await cache("preview", f, small, captured);
  warnWhile(makeThumb(f, small)).catch(() => log("thumbnail.failed"));
  return { blob, captured };
}
export function download(blob, name) {
  // Always download an inert MIME type, even when an uploaded file claims to be HTML.
  const url = URL.createObjectURL(
    blob.slice(0, blob.size, "application/octet-stream"),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export function save(f) {
  return warnWhile(saveCopy(f));
}
async function saveCopy(f) {
  try {
    if (!window.showSaveFilePicker) {
      if (!isImage(f) && f.size > 128 * 1048576) {
        const a = document.createElement("a");
        a.href = objectURL(f.key, { version: f.etag });
        a.download = f.name;
        a.click();
      } else download(await original(f), f.name);
      return;
    }
    const handle = await showSaveFilePicker({
      suggestedName: f.name.replace(/[\\/:*?"<>|]/g, "_"),
    });
    const output = await handle.createWritable();
    try {
      if (isImage(f)) await output.write(await original(f));
      else await downloads(() => transfer(f, (chunk) => output.write(chunk)));
      await output.close();
    } catch (e) {
      await output.abort().catch(() => {});
      throw e;
    }
  } catch (e) {
    if (e.name !== "AbortError") alert(e.message);
  }
}
