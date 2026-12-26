import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  request,
  connect,
  restore,
  refresh,
  events,
  log,
  pref,
} from "./store.js";
import { initAuto, auto } from "./automatic.js";
import { publish, cleanTemp } from "./media.js";
import { Gallery } from "./gallery.jsx";
import { Settings, Auto } from "./settings.jsx";
import { Shares, Uploads } from "./queues.jsx";
import { rows, active } from "./upload.js";
import "./styles.css";

function App() {
  const [page, show] = useState("gallery"),
    [ready, set] = useState(false),
    [loading, load] = useState(true),
    [manual, spin] = useState(false),
    [error, fail] = useState(""),
    [expired, expire] = useState(false);
  const busy = useRef(false);
  async function sync(manual = false) {
    if (busy.current) return;
    busy.current = true;
    load(true);
    spin(manual);
    fail("");
    try {
      await refresh();
      publish();
    } catch (e) {
      fail("Couldn’t load files. " + e.message);
    } finally {
      busy.current = false;
      load(false);
      spin(false);
    }
  }
  function go(page) {
    history.pushState({ page }, "");
    show(page);
  }
  function back() {
    history.back();
  }
  useEffect(() => {
    history.replaceState({ page: "gallery" }, "");
    onpopstate = (e) => show(e.state?.page || "gallery");
    const theme = () =>
      (document.documentElement.dataset.theme = pref("theme", "Follow system"));
    theme();
    events.addEventListener("theme", theme);
    events.addEventListener("expired", () => {
      auto.enabled = false;
      expire(true);
    });
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) location.reload();
    });
    window.addEventListener("online", () => sync());
    window.addEventListener("beforeunload", (e) => {
      if (rows.some(active)) {
        e.preventDefault();
        e.returnValue = true;
      }
    });
    (async () => {
      const session = await request("/web/session");
      await connect((await session.json()).prefix);
      await restore();
      navigator.serviceWorker
        ?.register("/web/stream.js")
        .catch(() => log("media.native_ranges"));
      set(true);
      log("signin.restored");
      initAuto().catch(() => log("auto.start_failed"));
      sync();
      setInterval(publish, 60000);
      cleanTemp().catch(() => {});
      setInterval(() => cleanTemp().catch(() => {}), 3600000);
    })().catch((e) => {
      log("startup.failed", { reason: e.name });
      fail(
        "Couldn’t open your library. Check your connection and browser storage, then sign in again.",
      );
    });
  }, []);
  if (!ready || expired)
    return (
      <main>
        <h1>R2 Upload</h1>
        <p>
          {expired
            ? "Your Cloudflare session expired."
            : error || "Checking your Cloudflare session…"}
        </p>
        {(error || expired) && (
          <button className="primary" onClick={() => location.reload()}>
            Sign in with Cloudflare
          </button>
        )}
      </main>
    );
  const settings = () => go("settings");
  return (
    <>
      <div hidden={page !== "gallery"}>
        <Gallery
          {...{ go, loading, manual, error }}
          refresh={() => sync(true)}
        />
      </div>
      {page === "uploads" ? (
        <Uploads {...{ back, settings }} />
      ) : page === "shares" ? (
        <Shares back={back} />
      ) : page === "settings" ? (
        <Settings {...{ go, back }} />
      ) : (
        page !== "gallery" && <Auto {...{ go, page, back }} />
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
