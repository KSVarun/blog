import { warnWhile } from "./unload.js";
import {
  MB,
  pool,
  log,
  signal,
  prefix,
  upsert,
  mime,
  filename,
  objectURL,
  statusError,
  request,
} from "./store.js";
import { makeThumb } from "./media.js";
const scheduleUpload = pool(2);
export const slots = (job) => warnWhile(scheduleUpload(job));
export const partSize = 32 * MB;
// Keep each HTTP body below Cloudflare's 100 MB request limit.
export const partLength = (size) =>
  size > 95000000 ? partSize : Math.max(size, 1);
export function digest(file, report = () => {}) {
  if (file.size > partSize * 10000)
    throw Error("File exceeds the multipart limit.");
  const worker = new Worker("/web/hash.js", { type: "module" });
  return new Promise((resolve, reject) => {
    worker.onerror = () => reject(Error("Could not read file."));
    worker.onmessage = ({ data }) => {
      if (data.error) reject(Error(data.error));
      else if (data.hash) resolve(data);
      else report(data.progress);
    };
    worker.postMessage({ file, part: partLength(file.size) });
  }).finally(() => worker.terminate());
}
const marker = { "X-R2-Upload": "1" };
function put(url, body, headers, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    for (const [name, value] of Object.entries({ ...headers, ...marker }))
      if (value) x.setRequestHeader(name, value);
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.timeout = 30 * 60 * 1000;
    x.onerror = x.ontimeout = () =>
      reject(Error("Transfer interrupted. Retry to continue."));
    x.onload = () => {
      if (x.status === 401 || x.status === 403) signal("expired");
      if (x.status === 404)
        reject(
          Object.assign(Error("Multipart session expired. Retry."), {
            reset: true,
          }),
        );
      else if (
        x.status < 200 ||
        x.status >= 300 ||
        !x.getResponseHeader("etag")
      )
        reject(Error("Upload failed (HTTP " + x.status + ")."));
      else resolve(x.getResponseHeader("etag"));
    };
    x.send(body);
  });
}
function xml(text, tag) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const element = doc.getElementsByTagName(tag)[0];
  if (doc.querySelector("parsererror, Error") || !element?.textContent)
    throw Error("Storage could not confirm " + tag + ".");
  return element.textContent;
}
export async function abort(attempt) {
  if (attempt?.uploadId)
    await warnWhile(
      request(objectURL(attempt.key, { uploadId: attempt.uploadId }), {
        method: "DELETE",
        headers: marker,
      }),
    ).catch(() => log("upload.abort_failed"));
}
async function send(file, attempt, checks, report, reserve, checkpoint) {
  const { key, id } = attempt;
  const headers = {
    "Content-Type": mime(file.name, file.type),
    "x-amz-meta-original-filename-utf8": encodeURIComponent(file.name),
    "x-amz-meta-upload-id": id,
  };
  const url = objectURL(key);
  if (file.size <= 95000000) {
    await reserve(file.size);
    await put(url, file, { ...headers, "Content-MD5": checks[0] }, (bytes) =>
      report("Uploading", bytes / (file.size || 1)),
    );
    return;
  }
  if (!attempt.uploadId) {
    await reserve(0);
    const r = await request(url, {
      method: "POST",
      headers: { ...headers, ...marker },
    });
    attempt.uploadId = xml(await r.text(), "UploadId");
    await checkpoint();
  }
  const { parts, uploadId } = attempt;
  for (let i = parts.length; i < checks.length; i++) {
    const offset = i * partSize;
    const body = file.slice(offset, offset + partSize);
    await reserve(body.size);
    const etag = await put(
      objectURL(key, { uploadId, partNumber: i + 1 }),
      body,
      { "Content-MD5": checks[i] },
      (n) => report("Uploading", (n + offset) / file.size),
    );
    if (!/^"[\w-]+"$/.test(etag)) throw Error("Invalid part ETag.");
    parts.push(etag);
    await checkpoint();
    log("upload.part_saved", { part: i + 1 });
  }
  await reserve(0);
  const body =
    "<CompleteMultipartUpload>" +
    parts
      .map(
        (etag, i) =>
          "<Part><PartNumber>" +
          (i + 1) +
          "</PartNumber><ETag>" +
          etag +
          "</ETag></Part>",
      )
      .join("") +
    "</CompleteMultipartUpload>";
  const r = await request(objectURL(key, { uploadId }), {
    method: "POST",
    headers: marker,
    body,
  });
  xml(await r.text(), "ETag");
}
async function head(key, file, hash) {
  const r = await fetch(objectURL(key), { method: "HEAD", redirect: "error" });
  if (r.status === 404) return;
  if (!r.ok) throw statusError(r);
  const h = r.headers;
  if (
    h.get("x-amz-meta-sha256") !== hash ||
    h.get("content-length") !== String(file.size) ||
    !h.get("etag")
  )
    throw Error("Stored file failed verification.");
  const name = filename(key, h.get("x-amz-meta-original-filename-utf8"));
  return {
    key,
    name,
    type: mime(name, file.type),
    size: file.size,
    etag: h.get("etag"),
    uploadedAt: Date.parse(h.get("last-modified")) || Date.now(),
    id: h.get("x-amz-meta-upload-id"),
  };
}
export async function upload(
  row,
  {
    report = () => {},
    reserve = () => {},
    checkpoint = () => {},
    cleanup,
  } = {},
) {
  const file = row.file;
  report("Checking", 0);
  const { hash, checks } = await digest(file, (p) => report("Checking", p));
  const key = prefix + "sha256/" + hash;
  if (row.attempt && row.attempt.key !== key)
    throw Error("The source changed. Add it again.");
  const attempt = (row.attempt ??= { key, id: crypto.randomUUID(), parts: [] });
  await checkpoint();
  await reserve(0);
  let stored = await head(key, file, hash);
  if (!stored) {
    try {
      await send(file, attempt, checks, report, reserve, checkpoint);
    } catch (e) {
      if (e.reset || e.status === 404) {
        delete attempt.uploadId;
        attempt.parts = [];
        await checkpoint();
      }
      stored = await head(key, file, hash).catch(() => null);
      if (!stored) throw e;
    }
    stored ??= await head(key, file, hash);
    if (!stored) throw Error("Upload not confirmed. Retry to verify.");
  }
  const duplicate = stored.id !== attempt.id;
  if (duplicate) await abort(attempt);
  delete attempt.uploadId;
  upsert(stored);
  try {
    await makeThumb(stored, file);
  } catch {
    log("thumbnail.failed");
  }
  let message = "";
  if (cleanup && !duplicate) {
    report("Verifying local file", 1);
    try {
      const current = await row.handle.getFile();
      if (
        current.size !== file.size ||
        current.lastModified !== file.lastModified ||
        (await digest(current)).hash !== hash
      )
        throw Error("File changed.");
      const latest = await row.handle.getFile();
      if (
        latest.size !== current.size ||
        latest.lastModified !== current.lastModified ||
        !(await cleanup())
      )
        throw Error("Permission changed.");
      await row.handle.remove();
      message = "Local file deleted.";
    } catch {
      message = "Local file kept. Cleanup unavailable or file changed.";
    }
  }
  log(duplicate ? "upload.duplicate" : "upload.success", { bytes: file.size });
  return { duplicate, message };
}
export const rows = [];
export const active = (r) =>
  !["Selected", "Uploaded", "Already uploaded", "Failed"].includes(r.stage);
export function addFiles(entries) {
  for (const entry of entries)
    rows.push({ ...entry, id: crypto.randomUUID(), stage: "Selected" });
  signal("rows");
}
export function enqueue(row, remove) {
  if (!["Selected", "Failed"].includes(row.stage)) return;
  const report = (stage, progress) => {
    Object.assign(row, { stage, progress });
    signal("rows");
  };
  row.message = "";
  report("Queued", 0);
  slots(async () => {
    try {
      const result = await upload(row, {
        report,
        cleanup: remove && (() => true),
      });
      row.message = result.message;
      report(result.duplicate ? "Already uploaded" : "Uploaded", 1);
      row.file = { name: row.file.name, size: row.file.size };
      delete row.handle;
    } catch (e) {
      row.message = e.message;
      report("Failed", 0);
      log("upload.failed", { reason: e.name });
    }
    signal("rows");
    if (!rows.some(active)) notify("Upload queue complete");
  });
}
export function notify(title) {
  if (document.hidden && window.Notification?.permission === "granted") {
    try {
      const n = new Notification(title, { icon: "/web/icon.svg" });
      n.onclick = () => window.focus();
    } catch {}
  }
}
