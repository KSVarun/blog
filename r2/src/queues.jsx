import { warnWhile } from "./unload.js";
import React, { useState, useRef, useEffect } from "react";
import { Icon, Btn, Header, useBlob, useEvent } from "./ui.jsx";
import { active, rows, addFiles, abort, enqueue, notify } from "./upload.js";
import { size, signal, isImage, version } from "./store.js";
import { original, download, progress, thumbnail } from "./media.js";
export const batches = [];
export function share(files) {
  const batch = { id: crypto.randomUUID(), files, ready: [] };
  batches.push(batch);
  warnWhile(prepare(batch));
}
async function prepare(batch) {
  batch.failed = false;
  signal("batches");
  try {
    for (const f of batch.files.slice(batch.ready.length)) {
      if (!batches.includes(batch)) return;
      const blob = await original(f);
      batch.ready.push(
        new File([blob], f.name, { type: f.type, lastModified: f.uploadedAt }),
      );
      signal("batches");
    }
    if (!batches.includes(batch)) return;
    notify("Files ready to share");
    batch.expire = setTimeout(() => remove(batch), 3600000);
  } catch {
    batch.failed = true;
    signal("batches");
  }
}
function remove(batch) {
  clearTimeout(batch.expire);
  const i = batches.indexOf(batch);
  if (i !== -1) batches.splice(i, 1);
  signal("batches");
}
const done = (b) => b.files.length === b.ready.length;
export function ShareBar({ open }) {
  useEvent("batches");
  const ready = batches.filter(done).length,
    failed = batches.filter((b) => b.failed).length,
    busy = batches.length - ready - failed;
  if (!batches.length) return null;
  return (
    <button className="sharebar" onClick={open}>
      <Icon name="layers" size={20} />
      Share queue{" "}
      <small>
        {[
          busy && busy + " preparing",
          ready && ready + " ready",
          failed && failed + " failed",
        ]
          .filter(Boolean)
          .join(" · ")}{" "}
        ›
      </small>
    </button>
  );
}
function StackImage({ f }) {
  const [blob, set] = useState();
  useEffect(() => {
    if (isImage(f))
      thumbnail(f)
        .then(set)
        .catch(() => {});
  }, [f]);
  const url = useBlob(blob);
  return url ? <img src={url} alt="" /> : <Icon name="file" />;
}
function Batch({ batch: b }) {
  useEvent("progress");
  const files = b.ready;
  const native = done(b) && navigator.canShare?.({ files });
  const [expanded, set] = useState(false);
  const current = b.files[files.length];
  async function send() {
    try {
      await navigator.share({ files });
      remove(b);
    } catch (e) {
      if (e.name !== "AbortError") set(true);
    }
  }
  return (
    <section>
      <div className="line">
        <div className="stack">
          {b.files
            .slice(0, 3)
            .reverse()
            .map((f) => (
              <span key={f.key}>
                <StackImage f={f} />
              </span>
            ))}
        </div>
        <div className="grow">
          <strong>
            {b.files.length === 1 ? b.files[0].name : b.files.length + " files"}
          </strong>
          <small>
            {b.failed
              ? "Couldn’t prepare files"
              : done(b)
                ? "Ready to share"
                : files.length + " of " + b.files.length + " ready"}
          </small>
          {current && !b.failed && (
            <progress
              value={files.length + (progress.get(version(current)) || 0) / 100}
              max={b.files.length}
            />
          )}
        </div>
        {done(b) ? (
          <button
            className="primary"
            onClick={native ? send : () => set(!expanded)}
          >
            {native ? "Share" : "Save"}
          </button>
        ) : (
          b.failed && (
            <button onClick={() => warnWhile(prepare(b))}>Retry</button>
          )
        )}
        <Btn
          name="close"
          label={done(b) || b.failed ? "Remove batch" : "Cancel batch"}
          onClick={() => remove(b)}
        />
      </div>
      {expanded && (
        <>
          <p>
            File sharing is unavailable here. Save the originals to share them
            from your device.
          </p>
          {files.map((f, i) => (
            <button key={i} onClick={() => download(f, f.name)}>
              {f.name}
            </button>
          ))}
        </>
      )}
    </section>
  );
}
export function Shares({ back }) {
  useEvent("batches");
  return (
    <main>
      <Header title="Share queue" back={back} />
      {batches.map((b) => (
        <Batch key={b.id} batch={b} />
      ))}
      <p>
        {batches.length
          ? "Downloads continue while you browse. Ready files stay here for an hour."
          : "No shares in the queue."}
      </p>
    </main>
  );
}
const filters = ["All", "In progress", "Successful", "Failed"];
export function Uploads({ back, settings }) {
  useEvent("rows");
  const [filter, set] = useState("All"),
    input = useRef();
  const [remove, toggle] = useState(false);
  const selected = rows.filter((r) => r.stage === "Selected");
  const queued = rows.filter((r) => r.stage === "Queued").length;
  const shown = rows.filter(
    (r) =>
      filter === "All" ||
      (filter === "In progress"
        ? active(r)
        : filter === "Failed"
          ? r.stage === "Failed"
          : ["Uploaded", "Already uploaded"].includes(r.stage)),
  );
  const supported =
    window.showOpenFilePicker && window.FileSystemFileHandle?.prototype.remove;
  async function choose() {
    if (!window.showOpenFilePicker) {
      input.current.click();
      return;
    }
    try {
      const handles = await showOpenFilePicker({ multiple: true });
      addFiles(
        await Promise.all(
          handles.map(async (handle) => ({
            file: await handle.getFile(),
            handle,
          })),
        ),
      );
    } catch (e) {
      if (e.name !== "AbortError") input.current.click();
    }
  }
  async function start(list) {
    const cleanup = remove;
    if (
      cleanup &&
      !confirm(
        "Permanently delete local originals after each new upload is verified? Duplicates will be kept.",
      )
    )
      return;
    if (!cleanup && window.Notification?.permission === "default")
      Notification.requestPermission().catch(() => {});
    for (const r of list) {
      if (cleanup && r.handle)
        await r.handle.requestPermission({ mode: "readwrite" }).catch(() => {});
      enqueue(r, cleanup);
    }
  }
  return (
    <main
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        addFiles(Array.from(e.dataTransfer.files, (file) => ({ file })));
      }}
    >
      <Header title="Upload files" back={back}>
        <Btn name="settings" label="Settings" onClick={settings} />
      </Header>
      <input
        hidden
        multiple
        type="file"
        ref={input}
        onChange={(e) => {
          addFiles([...e.target.files].map((file) => ({ file })));
          e.target.value = "";
        }}
      />
      <div className="line actions">
        <button className="outline" onClick={choose}>
          <Icon name="add" size={20} />
          Add files
        </button>
        <button
          className="primary"
          disabled={!selected.length}
          onClick={() => start(selected)}
        >
          <Icon name="upload" size={20} />
          Upload
          {selected.length
            ? " " +
              selected.length +
              " file" +
              (selected.length === 1 ? "" : "s")
            : ""}
        </button>
      </div>
      <label className="line delete">
        <input
          type="checkbox"
          disabled={!supported}
          checked={remove}
          onChange={(e) => toggle(e.target.checked)}
        />
        Permanently delete local files after upload
      </label>
      {!supported && (
        <small>
          Local deletion requires a browser with writable file handles.
        </small>
      )}
      <div className="line row">
        <strong>Upload queue</strong>
        <small>{selected.length} selected</small>
      </div>
      {!rows.length ? (
        <p>No files selected.</p>
      ) : (
        <>
          <small>
            {rows.filter(active).length - queued} active · {queued} queued
          </small>
          <div className="line wrap filters">
            {filters.map((v) => (
              <button
                className={filter === v ? "chip" : "outline"}
                key={v}
                onClick={() => set(v)}
              >
                {v}
              </button>
            ))}
          </div>
          {!shown.length && <p>No files in this filter.</p>}
          {shown.map((r) => (
            <div key={r.id} className="line uploadrow">
              <div className="grow">
                {r.file.name}
                <small className={r.stage === "Failed" ? "danger" : ""}>
                  {size(r.file.size)} · {r.stage}
                  {["Checking", "Uploading"].includes(r.stage)
                    ? " " + Math.floor(r.progress * 100) + "%"
                    : ""}
                </small>
                <small>{r.message}</small>
                {active(r) && <progress value={r.progress} />}
              </div>
              {r.stage === "Failed" && (
                <button onClick={() => start([r])}>Retry</button>
              )}
              {!active(r) && (
                <Btn
                  name="close"
                  label="Remove from list"
                  onClick={() => {
                    rows.splice(rows.indexOf(r), 1);
                    abort(r.attempt);
                    signal("rows");
                  }}
                />
              )}
            </div>
          ))}
        </>
      )}
    </main>
  );
}
