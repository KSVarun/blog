import { warnWhile } from "./unload.js";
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
import { SessionScreen } from "./session.jsx";
import "./styles.css";

function App() {
  const [page, show] = useState("gallery"),
    [ready, set] = useState(false),
    [loading, load] = useState(true),
    [manual, spin] = useState(false),
    [error, fail] = useState(""),
    [sessionStatus, setSessionStatus] = useState("");
  const busy = useRef(false);
  async function sync(manual = false) {
    if (busy.current) return;
    busy.current = true;
    load(true);
    spin(manual);
    fail("");
    try {
      await warnWhile(refresh());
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
    function lock(event) {
      auto.enabled = false;
      setSessionStatus(event.type);
    }
    events.addEventListener("expired", lock);
    events.addEventListener("signedout", lock);
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) location.reload();
    });
    window.addEventListener("online", () => sync());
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
        "Couldn’t open your library. Check your connection and browser storage, then try again.",
      );
    });
  }, []);
  if (!ready || sessionStatus)
    return <SessionScreen status={sessionStatus} error={error} />;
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
