import { warnWhile } from "./unload.js";
import { db, log, mime, signal, prefix } from "./store.js";
import { slots, upload, abort } from "./upload.js";
export const auto = {
  enabled: false,
  folders: [],
  images: "Wi-Fi only",
  videos: "Wi-Fi only",
  saver: true,
  battery: true,
  charging: false,
  videoCharging: false,
  roaming: false,
  daily: 0,
  interval: 5,
  used: 0,
  stats: { images: 0, videos: 0, bytes: 0 },
};
export const status = { busy: false, message: "" };
let timer;
export async function stopAuto() {
  auto.enabled = false;
  clearTimeout(timer);
  const stored = await db.get("state", "auto");
  if (stored)
    await db.put(
      "state",
      { ...stored, enabled: false, consent: crypto.randomUUID() },
      "auto",
    );
}
export function saveAuto(changes = {}, invalidate = false) {
  Object.assign(auto, changes);
  if (invalidate) auto.consent = crypto.randomUUID();
  signal("auto");
  return db.put("state", auto, "auto");
}
// Only one tab may own folder permissions and the deletion consent at a time.
export async function initAuto() {
  if (navigator.locks) {
    await navigator.locks.request(
      "r2-auto-" + prefix,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          status.secondary = true;
          signal("auto");
          return;
        }
        await start();
        await new Promise((resolve) =>
          window.addEventListener("pagehide", resolve, { once: true }),
        );
      },
    );
  } else await start();
}
async function start() {
  Object.assign(auto, await db.get("state", "auto"));
  signal("auto");
  schedule();
}
export function schedule() {
  clearTimeout(timer);
  if (auto.enabled)
    timer = setTimeout(scan, Math.max(0, (auto.next || 0) - Date.now()));
}
export function eligible(file, folder, now = Date.now()) {
  if (
    !file.size ||
    !file.lastModified ||
    now - file.lastModified < 60000 ||
    /\.(part|partial|crdownload|tmp|download)$/i.test(file.name)
  )
    return;
  const type = mime(file.name, file.type).split("/")[0] + "s";
  if (!["images", "videos"].includes(type) || !folder[type]) return;
  return file.size < (type === "images" ? 50000000 : 500000000)
    ? type
    : "skipped";
}
export async function* walk(folder, dir = folder.handle, path = "") {
  for await (const handle of dir.values()) {
    if (handle.kind === "directory") {
      if (folder.recursive)
        yield* walk(folder, handle, path + handle.name + "/");
      continue;
    }
    const file = await handle.getFile();
    const kind = eligible(file, folder);
    if (kind) yield { file, handle, kind, path: path + file.name };
  }
}
export async function previewFolder(folder, stop) {
  const counts = { images: 0, videos: 0, skipped: 0 };
  for await (const { kind } of walk(folder)) {
    if (stop()) return;
    counts[kind]++;
  }
  return (
    counts.images +
    " images · " +
    counts.videos +
    " videos · " +
    counts.skipped +
    " over the limit"
  );
}
export function networkPolicy(
  config,
  kind,
  connection,
  battery,
  online = true,
) {
  if (!online) return "Waiting for connectivity";
  const mobile = connection?.type === "cellular",
    wifi = connection?.type === "wifi";
  if (config[kind] === "Wi-Fi only" && !wifi)
    return "Waiting for confirmed Wi-Fi";
  if (config[kind] === "Mobile data only" && !mobile)
    return "Waiting for mobile data";
  if (!config.roaming && connection?.roaming)
    return "Waiting for a non-roaming connection";
  if (config.saver && connection?.saveData) return "Waiting for Data Saver";
  if (
    (config.charging || (kind === "videos" && config.videoCharging)) &&
    !battery?.charging
  )
    return "Waiting for charging";
  if (config.battery && battery && !battery.charging && battery.level <= 0.15)
    return "Waiting for battery above 15%";
}
async function reserve(folder, kind, bytes) {
  const battery = await navigator.getBattery?.().catch(() => null);
  if (
    !auto.enabled ||
    !auto.folders.includes(folder) ||
    !folder.active ||
    !folder[kind]
  )
    throw Error("Paused");
  const link = navigator.connection;
  const reason = networkPolicy(auto, kind, link, battery, navigator.onLine);
  if (reason) throw Error(reason);
  const today = new Date().toDateString();
  if (auto.today !== today) {
    auto.today = today;
    auto.used = 0;
  }
  if (!["wifi", "ethernet"].includes(link?.type) && bytes) {
    if (auto.daily && auto.used + bytes > auto.daily * 1000000)
      throw Error("Daily mobile limit reached");
    await saveAuto({ used: auto.used + bytes });
  }
}
async function canDelete(folder, row, consent) {
  for (const other of auto.folders) {
    if (other === folder) continue;
    const path = await other.handle.resolve(row.handle);
    if (
      path &&
      (!other.remove ||
        !other.active ||
        !other[row.kind] ||
        (path.length > 1 && !other.recursive))
    )
      return false;
  }
  const stored = await db.get("state", "auto");
  return (
    stored?.enabled &&
    stored.consent === consent &&
    auto.enabled &&
    auto.folders.includes(folder) &&
    folder.active &&
    folder.remove &&
    auto.consent === consent
  );
}
function count(stats, row, message) {
  if (message === "Local file deleted.") {
    stats.deleted = (stats.deleted || 0) + 1;
    stats.freed = (stats.freed || 0) + row.file.size;
  } else stats.kept = (stats.kept || 0) + 1;
  stats[row.kind]++;
  stats.bytes += row.file.size;
}
async function check() {
  let failures = 0,
    skipped = 0,
    success = 0;
  const blocked = new Set();
  status.busy = true;
  status.message = "Checking folders…";
  signal("auto");
  try {
    for (const folder of auto.folders) {
      if (!folder.active) continue;
      try {
        if (
          (await folder.handle.queryPermission({
            mode: folder.remove ? "readwrite" : "read",
          })) !== "granted"
        )
          throw Error("Open " + folder.name + " to renew permission.");
        const paused = new Set();
        for await (const row of walk(folder)) {
          if (!auto.enabled || !folder.active || !auto.folders.includes(folder))
            break;
          if (row.kind === "skipped") {
            skipped++;
            continue;
          }
          if (paused.has(row.kind)) continue;
          const key = "scan:" + folder.id + ":" + row.path;
          const previous = await db.get("state", key);
          const stamp = [row.file.size, row.file.lastModified].join("/");
          const same = previous?.stamp === stamp;
          if (same && (previous.done || previous.next > Date.now())) continue;
          try {
            await reserve(folder, row.kind, 0);
          } catch (e) {
            blocked.add(e.message);
            paused.add(row.kind);
            continue;
          }
          if (same) row.attempt = previous.attempt;
          else if (previous?.attempt) await abort(previous.attempt);
          const consent = same
            ? previous.consent
            : folder.remove
              ? auto.consent
              : null;
          const checkpoint = (extra = {}) =>
            db.put(
              "state",
              { stamp, consent, attempt: row.attempt, ...extra },
              key,
            );
          try {
            const result = await slots(() =>
              upload(row, {
                reserve: (bytes) => reserve(folder, row.kind, bytes),
                checkpoint,
                cleanup: consent && (() => canDelete(folder, row, consent)),
              }),
            );
            await db.put("state", { stamp, done: true }, key);
            if (!result.duplicate) {
              success++;
              count(auto.stats, row, result.message);
              count(folder.stats, row, result.message);
              await saveAuto();
            }
          } catch (e) {
            failures++;
            const tries = (same ? previous.tries || 0 : 0) + 1;
            await checkpoint({
              tries,
              next: Date.now() + Math.min(3600000, 30000 * 2 ** tries),
            });
            blocked.add(e.message);
          }
        }
      } catch (e) {
        failures++;
        blocked.add(e.message);
      }
    }
  } finally {
    status.busy = false;
    status.message =
      [...blocked].join(" ") ||
      success +
        " new uploads · " +
        skipped +
        " over the limit · " +
        failures +
        " waiting to retry";
    const interval =
      success || !auto.last || auto.interval >= 60
        ? 5
        : Math.min(60, auto.interval + 2);
    await saveAuto({
      interval,
      last: Date.now(),
      next: Date.now() + interval * 60000,
    });
    log("auto.scan", { success, failures, skipped });
    schedule();
  }
}
export async function scan() {
  if (!auto.enabled || status.busy) return;
  clearTimeout(timer);
  if (navigator.locks) {
    await navigator.locks.request(
      "r2-scan-" + prefix,
      { ifAvailable: true },
      async (lock) => {
        if (lock) await warnWhile(check());
        else {
          status.message = "Scanning in another tab";
          signal("auto");
          timer = setTimeout(scan, 60000);
        }
      },
    );
  } else await warnWhile(check());
}
