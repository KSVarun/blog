import { redirectAfterSignOut, warnWhile } from "./unload.js";
import React, { useState, useEffect } from "react";
import { Header, Icon, Modal, Toggle, useEvent, usePref } from "./ui.jsx";
import {
  size,
  signOut,
  limits,
  limit,
  cache,
  usage,
  pref,
  setPref,
  signal,
} from "./store.js";
import { download } from "./media.js";
import {
  auto,
  status,
  stopAuto,
  saveAuto,
  scan,
  schedule,
  previewFolder,
} from "./automatic.js";
function CacheEditor({ kind, close }) {
  const [label, , min, max, choices] = limits[kind];
  const [value, set] = useState(limit(kind));
  return (
    <Modal close={close}>
      <section>
        <h1>{label}</h1>
        <p>{size(usage[kind])} cached on this device</p>
        <div className="line wrap">
          {choices.map((n) => (
            <button
              key={n}
              className={value === n ? "chip" : "outline"}
              onClick={() => set(n)}
            >
              {n} MB
            </button>
          ))}
        </div>
        <label>
          Custom size ({min}–{max} MB)
          <input
            type="number"
            min={min}
            max={max}
            value={value}
            onChange={(e) => set(Number(e.target.value))}
          />
        </label>
        <p>
          Lower limits remove the least recently viewed copies first. Originals
          stay in R2.
        </p>
        <button
          className="danger"
          onClick={() => {
            if (confirm("Clear local copies in this cache?")) {
              cache(kind, null, null, null, true);
              close();
            }
          }}
        >
          Clear {label.toLowerCase()}
        </button>
        <div className="line end">
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={!Number.isInteger(value) || value < min || value > max}
            onClick={() => {
              setPref(kind, value);
              cache(kind);
              close();
            }}
          >
            Save limit
          </button>
        </div>
      </section>
    </Modal>
  );
}
export function Settings({ back, go }) {
  const [theme, set] = usePref("theme", "Follow system");
  const [signingOut, setSigningOut] = useState(false);
  const [advanced, toggle] = useState(false),
    [editing, edit] = useState(null),
    [free, space] = useState(null);
  const changes = useEvent("cache");
  useEffect(() => {
    if (advanced)
      navigator.storage?.estimate().then((s) => space(size(s.quota - s.usage)));
  }, [changes, advanced]);
  return (
    <main>
      <Header title="Settings" back={back} />
      <h2>Theme</h2>
      <div className="themes">
        {["Follow system", "Light", "Dark"].map((v, i) => (
          <button
            key={v}
            className={theme === v ? "chosen" : ""}
            onClick={() => {
              set(v);
              signal("theme");
            }}
          >
            <i className={"sample sample" + i}>
              <b />
              <b />
              <b />
              <b />
            </i>
            {v}
          </button>
        ))}
      </div>
      <h2>Uploads</h2>
      <button className="panel" onClick={() => go("auto")}>
        Auto upload <span aria-hidden="true">›</span>
      </button>
      <h2>Diagnostics</h2>
      <button
        className="panel"
        onClick={() =>
          download(
            new Blob([
              pref("logs", [])
                .map((e) => JSON.stringify(e))
                .join("\n"),
            ]),
            "r2-upload.log",
          )
        }
      >
        Export logs <Icon name="download" />
      </button>
      <h2 />
      <button
        className="panel"
        aria-expanded={advanced}
        onClick={() => toggle(!advanced)}
      >
        Advanced{" "}
        <span style={{ transform: advanced ? "rotate(180deg)" : "" }}>
          <Icon name="down" />
        </span>
      </button>
      {advanced && (
        <section>
          <div className="line row">
            <strong>Cache limits</strong>
            {free && <small>{free} free</small>}
          </div>
          {Object.entries(limits).map(([kind, [label]]) => (
            <button key={kind} className="panel" onClick={() => edit(kind)}>
              <span>
                {label}
                <small>{size(usage[kind])} used</small>
              </span>
              {limit(kind)} MB ›
            </button>
          ))}
          <div className="line wrap">
            <button
              onClick={() => {
                if (
                  confirm(
                    "Reset limits to 100, 100 and 500 MB? Older copies may be removed.",
                  )
                )
                  for (const [kind, [, n]] of Object.entries(limits)) {
                    setPref(kind, n);
                    cache(kind);
                  }
              }}
            >
              Reset limits
            </button>
            <button
              className="danger"
              onClick={() => {
                if (confirm("Clear all local caches? Originals stay in R2."))
                  for (const k of Object.keys(limits))
                    cache(k, null, null, null, true);
              }}
            >
              Clear all caches
            </button>
          </div>
        </section>
      )}
      {editing && <CacheEditor kind={editing} close={() => edit(null)} />}
      <button
        disabled={signingOut}
        onClick={() => {
          if (
            !confirm("Stop transfers, disable automatic uploads and sign out?")
          )
            return;
          setSigningOut(true);
          stopAuto().then(signOut).finally(redirectAfterSignOut);
        }}
      >
        Sign out
      </button>
    </main>
  );
}
function Stats({ stats }) {
  return (
    <small>
      {stats.images} images · {stats.videos} videos uploaded ·{" "}
      {size(stats.bytes)}
      <br />
      {stats.kept || 0} kept · {stats.deleted || 0} deleted ·{" "}
      {size(stats.freed || 0)} freed
    </small>
  );
}
function Network({ back }) {
  useEvent("auto");
  const toggle = (key, label) => (
    <Toggle
      label={label}
      checked={auto[key]}
      change={(v) => saveAuto({ [key]: v })}
    />
  );
  return (
    <main>
      <Header title="Network and battery" back={back} />
      {["images", "videos"].map((k) => (
        <label key={k} className="panel">
          Upload {k}
          <select
            value={auto[k]}
            onChange={(e) => saveAuto({ [k]: e.target.value })}
          >
            {["Wi-Fi only", "Mobile data only", "Any network"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      ))}
      <p>
        Some browsers hide connection type, roaming or battery status. Specific
        network and charging requirements wait for confirmation. Any network
        counts unknown connections against the mobile limit. Roaming, Data Saver
        and low battery checks need browser support.
      </p>
      <h2>Mobile data</h2>
      <section>
        {toggle("roaming", "Allow roaming")}
        {toggle("saver", "Respect Data Saver")}
        <label>
          Daily limit in MB (0 for unlimited)
          <input
            type="number"
            min="0"
            value={auto.daily}
            onChange={(e) =>
              saveAuto({ daily: Math.max(0, Math.floor(+e.target.value)) })
            }
          />
        </label>
        <small>
          {size(auto.today === new Date().toDateString() ? auto.used : 0)} used
          today, including retries. Resets at local midnight.
        </small>
      </section>
      <h2>Battery</h2>
      <section>
        {toggle("battery", "Pause when battery is low")}
        {toggle("charging", "Upload only while charging")}
        {toggle("videoCharging", "Upload videos only while charging")}
      </section>
    </main>
  );
}
function Folder({ id, back }) {
  useEvent("auto");
  const folder = auto.folders.find((f) => f.id === id);
  const [preview, set] = useState("Checking folder…");
  useEffect(() => {
    let stale = false;
    warnWhile(previewFolder(folder, () => stale))
      .then((s) => {
        if (!stale) set(s);
      })
      .catch(() => set("Folder preview unavailable"));
    return () => {
      stale = true;
    };
  }, [folder.images, folder.videos, folder.recursive]);
  function toggle(key, label, detail, disabled) {
    return (
      <Toggle
        {...{ label, detail, disabled }}
        checked={folder[key]}
        change={async (value) => {
          if (key === "remove" && value) {
            if (
              !confirm(
                "Permanently delete each new local original after R2 verifies the upload? This includes existing files. Duplicates stay on this device. Deletion cannot be undone.",
              )
            )
              return;
            if (
              (await folder.handle.requestPermission({ mode: "readwrite" })) !==
              "granted"
            )
              return;
          }
          folder[key] = value;
          saveAuto({}, true);
        }}
      />
    );
  }
  return (
    <main>
      <Header title={folder.name} back={back} />
      <section>
        {toggle("active", "Auto upload")}
        {toggle("recursive", "Include subfolders")}
        <Stats stats={folder.stats} />
      </section>
      <h2>What to upload</h2>
      <section>
        {toggle("images", "Images", "Under 50 MB", !folder.videos)}
        {toggle("videos", "Videos", "Under 500 MB", !folder.images)}
        <p>{preview}</p>
      </section>
      <h2>Local storage</h2>
      <section>
        {toggle(
          "remove",
          "Permanently delete after upload",
          "Applies only to new, verified uploads.",
          !FileSystemFileHandle.prototype.remove,
        )}
      </section>
      <button
        className="danger"
        onClick={() => {
          if (confirm("Stop watching this folder and keep its files?")) {
            back();
            saveAuto(
              { folders: auto.folders.filter((f) => f !== folder) },
              true,
            );
          }
        }}
      >
        Remove folder
      </button>
    </main>
  );
}
export function Auto({ back, go, page }) {
  useEvent("auto");
  if (status.secondary)
    return (
      <main>
        <Header title="Auto upload" back={back} />
        <p>
          Another R2 tab manages automatic uploads. Use that tab or close it and
          reload here.
        </p>
      </main>
    );
  if (page === "network") return <Network back={back} />;
  if (page.startsWith("folder:"))
    return <Folder id={page.slice(7)} back={back} />;
  if (page === "schedule")
    return (
      <main>
        <Header title="Polling schedule" back={back} />
        <section>
          All folders share one schedule. The first check runs as soon as
          conditions allow. After an upload, check again in 5 minutes. Empty
          checks add 2 minutes up to 60, then reset to 5.
          <p>Current interval · {auto.interval} min</p>
        </section>
      </main>
    );
  async function add() {
    try {
      const handle = await showDirectoryPicker();
      for (const f of auto.folders)
        if (await handle.isSameEntry(f.handle)) {
          go("folder:" + f.id);
          return;
        }
      const folder = {
        handle,
        name: handle.name,
        id: crypto.randomUUID(),
        images: true,
        videos: true,
        active: !auto.enabled,
        recursive: false,
        remove: false,
        stats: { images: 0, videos: 0, bytes: 0 },
      };
      await saveAuto({ folders: [...auto.folders, folder] }, true);
      go("folder:" + folder.id);
    } catch (e) {
      if (e.name !== "AbortError") alert(e.message);
    }
  }
  return (
    <main>
      <Header title="Auto upload" back={back} />
      <section>
        <Toggle
          label="Auto upload"
          checked={auto.enabled}
          disabled={!auto.folders.length && !auto.enabled}
          change={(enabled) => {
            saveAuto({ enabled, next: 0, interval: 5 }, true);
            schedule();
          }}
        />
        <Stats stats={auto.stats} />
        <p>{!auto.enabled ? "Paused" : status.message}</p>
        {auto.last > 0 && (
          <small>Last check {new Date(auto.last).toLocaleString()}</small>
        )}
        {auto.enabled && auto.next > 0 && (
          <small>
            Next check around {new Date(auto.next).toLocaleTimeString()}
          </small>
        )}
        {auto.enabled && (
          <button disabled={status.busy} onClick={scan}>
            Check now
          </button>
        )}
      </section>
      <p>
        Keep this tab open for automatic uploads. Browsers can suspend checks in
        the background. New files wait at least one minute.
      </p>
      <h2>Folders</h2>
      {auto.folders.map((f) => (
        <button
          className="panel"
          key={f.id}
          onClick={async () => {
            await f.handle.requestPermission({
              mode: f.remove ? "readwrite" : "read",
            });
            go("folder:" + f.id);
          }}
        >
          {f.name}
          <small>
            {f.active
              ? [f.images && "Images", f.videos && "Videos"]
                  .filter(Boolean)
                  .join(" · ")
              : "Paused"}{" "}
            ›
          </small>
        </button>
      ))}
      {window.showDirectoryPicker ? (
        <button className="outline" onClick={add}>
          ＋ Add folder
        </button>
      ) : (
        <p>
          This browser cannot watch folders. Use desktop Chrome or Edge, or add
          files manually.
        </p>
      )}
      <h2>Preferences</h2>
      <button className="panel" onClick={() => go("network")}>
        Network and battery <span aria-hidden="true">›</span>
      </button>
      <button className="panel" onClick={() => go("schedule")}>
        Polling schedule <span>5–60 min ›</span>
      </button>
    </main>
  );
}
