import { openDB } from "idb";
export const MB = 1048576;
export const limits = {
  thumb: ["Thumbnails", 100, 50, 1024, [50, 100, 250, 500]],
  preview: ["Image previews", 100, 50, 2048, [100, 250, 500, 1024]],
  original: ["Original images", 500, 100, 10240, [250, 500, 1024, 2048]],
};
export const pref = (key, fallback) =>
  JSON.parse(localStorage.getItem("r2." + key) ?? "null") ?? fallback;
export const setPref = (key, value) =>
  localStorage.setItem("r2." + key, JSON.stringify(value));
export const size = (n) =>
  n < 1024
    ? n + " B"
    : n < MB
      ? (n / 1024).toFixed(1) + " KB"
      : n < 1024 * MB
        ? (n / MB).toFixed(1) + " MB"
        : (n / 1024 / MB).toFixed(2) + " GB";
export const events = new EventTarget();
export const signal = (name) => events.dispatchEvent(new Event(name));
export const log = (event, data = {}) => {
  if (!globalThis.localStorage) return;
  const logs = pref("logs", []);
  logs.push({ time: new Date().toISOString(), event, ...data });
  try {
    setPref("logs", logs.slice(-300));
  } catch {}
};
export let prefix, db;
let tabs;
export async function signOut() {
  tabs?.postMessage("logout");
  await forget();
}
async function forget() {
  signal("signedout");
  navigator.serviceWorker?.controller?.postMessage("clear");
  clearTimeout(saveTimer);
  library.clear();
  remoteThumbs.clear();
  await db.delete("state", "index");
}
export async function connect(account) {
  if (!/^uploads\/[0-9a-f]{64}\/$/.test(account))
    throw Error("Invalid account.");
  prefix = account;
  db = await openDB("r2-web-" + account, 1, {
    upgrade(d) {
      d.createObjectStore("state");
      d.createObjectStore("blobs");
      d.createObjectStore("meta").createIndex("recent", ["kind", "at"]);
    },
  });
  if (window.BroadcastChannel) {
    tabs = new BroadcastChannel("r2-" + account);
    tabs.onmessage = ({ data }) => {
      if (data === "logout") forget();
    };
  }
  const rows = await db.getAll("meta");
  for (const row of rows) {
    copies.add(row.id);
    usage[row.kind] += row.size;
  }
}
export const usage = { thumb: 0, preview: 0, original: 0 };
const copies = new Set();
export const version = (f) => f.key + "|" + f.etag;
export const has = (kind, f) => copies.has(kind + version(f));
export const limit = (kind) => pref(kind, limits[kind][1]);
export async function cached(kind, f) {
  const id = kind + version(f);
  if (!copies.has(id)) return;
  const tx = db.transaction(["meta", "blobs"], "readwrite");
  const [meta, blob] = await Promise.all([
    tx.objectStore("meta").get(id),
    tx.objectStore("blobs").get(id),
  ]);
  if (!blob || !meta) {
    copies.delete(id);
    return;
  }
  if (Date.now() - meta.at > 30000)
    await tx.objectStore("meta").put({ ...meta, at: Date.now() }, id);
  return { blob, captured: meta.captured };
}
let writes = Promise.resolve();
export function cache(kind, f, blob, captured, clear = false) {
  const run = async () => {
    const cap = clear ? 0 : limit(kind) * MB;
    if (blob?.size > cap) return;
    const tx = db.transaction(["meta", "blobs"], "readwrite");
    const meta = tx.objectStore("meta"),
      blobs = tx.objectStore("blobs");
    const removed = [];
    const id = f && kind + version(f);
    let used = usage[kind];
    if (blob) {
      const old = await meta.get(id);
      used += blob.size - (old?.size || 0);
      await meta.put(
        { kind, id, size: blob.size, captured, at: Date.now() },
        id,
      );
      await blobs.put(blob, id);
    }
    if (used > cap || clear) {
      let cursor = await meta
        .index("recent")
        .openCursor(IDBKeyRange.bound([kind, 0], [kind, Infinity]));
      while (cursor && (used > cap || clear)) {
        removed.push(cursor.primaryKey);
        used -= cursor.value.size;
        await blobs.delete(cursor.primaryKey);
        await cursor.delete();
        cursor = await cursor.continue();
      }
    }
    await tx.done;
    if (blob) copies.add(id);
    for (const key of removed) copies.delete(key);
    usage[kind] = Math.max(0, used);
    signal("cache");
  };
  writes = writes
    .then(run)
    .catch((e) => log("cache.failed", { reason: e.name }));
  return writes;
}
export function pool(count) {
  const queue = [];
  function next() {
    if (!count || !queue.length) return;
    count--;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        count++;
        next();
      });
  }
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}
export function mime(name, type) {
  const t = type?.split(";")[0].toLowerCase();
  if (t && t !== "application/octet-stream") return t;
  const ext = name?.split(".").pop().toLowerCase();
  if (ext === "dng") return "image/x-adobe-dng";
  if (/^(jpg|jpeg|png|gif|avif|webp|bmp|heic|heif|tiff|svg)$/.test(ext))
    return "image/" + (ext === "jpg" ? "jpeg" : ext);
  if (/^(mp4|mov|webm|mkv|avi|m4v|3gp)$/.test(ext)) return "video/" + ext;
  if (/^(mp3|m4a|flac|ogg|aac|wav|opus)$/.test(ext)) return "audio/" + ext;
  return ext === "pdf" ? "application/pdf" : "application/octet-stream";
}
export const isImage = (f) => f.type.startsWith("image/");
export function filename(key, value) {
  try {
    if (value) return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {}
  return key.split("/").pop() || key;
}
export const objectURL = (key, params = {}) =>
  "/web/object?" + new URLSearchParams({ key, ...params });
export function statusError(response) {
  const status = response.status;
  if (status === 401 || status === 403 || response.type === "opaqueredirect")
    signal("expired");
  log("request.failed", {
    status,
    id: response.headers.get("x-amz-request-id"),
  });
  return Object.assign(Error("Storage request failed (HTTP " + status + ")."), {
    status,
  });
}
export async function request(url, options = {}) {
  // Cloudflare Access may return a login redirect instead of a 401.
  // Detect it without sending an API request to the login page.
  const r = await fetch(url, { redirect: "manual", ...options });
  if (!r.ok) throw statusError(r);
  return r;
}
export const library = new Map(),
  remoteThumbs = new Set();
let revision = 0;
const added = new Map();
let saveTimer;
function saveIndex() {
  db.put(
    "state",
    { files: [...library.values()], thumbs: [...remoteThumbs] },
    "index",
  ).catch(() => log("index.save_failed"));
}
export function upsert(f) {
  library.set(f.key, f);
  added.set(f.key, ++revision);
  signal("files");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveIndex, 250);
}
export async function restore() {
  const data = await db.get("state", "index");
  for (const f of data?.files || []) library.set(f.key, f);
  for (const key of data?.thumbs || []) remoteThumbs.add(key);
  signal("files");
}
export async function refresh() {
  const start = revision,
    files = new Map(),
    thumbs = new Set(),
    seen = new Set();
  let cursor;
  do {
    if (seen.has(cursor)) throw Error("Repeated page. Try refreshing again.");
    seen.add(cursor);
    const r = await request(
      "/web/uploads" + (cursor ? "?" + new URLSearchParams({ cursor }) : ""),
      { method: "POST" },
    );
    const page = await r.json();
    for (const f of page.files) {
      if (!f.key.startsWith(prefix))
        throw Error("Account changed. Reload to sign in.");
      if (f.key.startsWith(prefix + "thumbnails/")) {
        thumbs.add(f.key);
        continue;
      }
      f.name = filename(f.key, f.name);
      f.type = mime(f.name, f.type);
      files.set(f.key, f);
    }
    cursor = page.cursor;
  } while (cursor);
  for (const [key, rev] of added)
    if (rev > start) files.set(key, library.get(key));
  added.clear();
  library.clear();
  remoteThumbs.clear();
  for (const [key, f] of files) library.set(key, f);
  for (const key of thumbs) remoteThumbs.add(key);
  // Save complete snapshots immediately. A login redirect can interrupt a
  // delayed write, leaving cached thumbnails without a gallery to display.
  clearTimeout(saveTimer);
  saveIndex();
  signal("files");
  log("gallery.refresh", { count: files.size });
}
