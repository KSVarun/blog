import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useDeferredValue,
  memo,
} from "react";
import { Btn, Icon, Modal, useEvent, usePref, useBlob } from "./ui.jsx";
import { library, version, isImage } from "./store.js";
import { thumbnail } from "./media.js";
import { ShareBar, share } from "./queues.jsx";
import { Ticks, Viewer, Details } from "./viewer.jsx";
const filters = {
  "All uploads": "grid",
  Images: "photo",
  "Other files": "file",
};
const formatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
});
const dates = new WeakMap();
function matches(f, q) {
  if (!q || f.name.toLowerCase().includes(q)) return true;
  if (!dates.has(f)) {
    const d = new Date(f.uploadedAt);
    dates.set(
      f,
      (
        formatter.format(d) +
        " " +
        new Date(+d - d.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " ")
      ).toLowerCase(),
    );
  }
  return dates.get(f).includes(q);
}
function fileIcon(f) {
  if (f.type.startsWith("audio/")) return "audio";
  if (f.type.startsWith("video/")) return "video";
  if (f.type === "application/pdf") return "pdf";
  if (/\.(csv|xlsx?)$/i.test(f.name)) return "sheet";
  return /\.(zip|rar|7z|tar|gz)$/i.test(f.name) ? "archive" : "file";
}
function Photo({ f }) {
  const [blob, set] = useState();
  const rev = useEvent("thumb");
  useEffect(() => {
    let alive = true;
    if (!blob)
      thumbnail(f, () => alive)
        .then((v) => {
          if (alive) set(v);
        })
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [f, rev]);
  const url = useBlob(blob);
  useEvent("cache");
  return (
    <>
      {url ? <img draggable="false" alt="" src={url} /> : <Icon name="photo" />}
      <Ticks file={f} />
    </>
  );
}
const Tile = memo(function Tile({ file: f, n, marked, selecting, open }) {
  const icon = fileIcon(f);
  return (
    <button
      className={"tile " + (isImage(f) ? "image" : icon)}
      data-index={n}
      aria-label={f.name}
      title={f.name}
      aria-pressed={selecting ? marked : undefined}
      onClick={(e) => open(n, e)}
    >
      {isImage(f) ? (
        <Photo f={f} />
      ) : (
        <>
          <Icon name={icon} size={34} />
          <small>{f.name}</small>
        </>
      )}
      {selecting && (
        <span className={"mark " + (marked ? "checked" : "")}>
          {marked && <Icon name="check" size={17} />}
        </span>
      )}
    </button>
  );
});
function useSelection(ref, files, selected, select, refresh) {
  const suppress = useRef(false);
  const api = useRef();
  api.current = { files, selected, refresh };
  useEffect(() => {
    const grid = ref.current;
    let timer, frame, anchor, prior, point, before, initial;
    const index = (e) => e?.closest("[data-index]")?.dataset.index;
    function extend() {
      const r = grid.getBoundingClientRect();
      const { x, y } = point;
      const edge =
        y < r.top + 48
          ? y - r.top - 48
          : y > r.bottom - 48
            ? y - r.bottom + 48
            : 0;
      if (edge) grid.scrollTop += Math.max(-15, Math.min(15, edge / 3));
      const end = Number(
        index(
          document.elementFromPoint(
            Math.max(r.left + 4, Math.min(x, r.right - 5)),
            Math.max(r.top + 4, Math.min(y, r.bottom - 5)),
          ),
        ),
      );
      if (Number.isInteger(end) && end !== prior) {
        const list = api.current.files;
        const add = !before.has(list[anchor]?.key);
        const first = anchor;
        const a = prior ?? anchor;
        select((current) => {
          const next = new Set(current);
          for (let i = Math.min(a, end); i <= Math.max(a, end); i++) {
            const key = list[i]?.key;
            if (!key) continue;
            const value =
              i >= Math.min(first, end) && i <= Math.max(first, end)
                ? add
                : before.has(key);
            if (value) next.add(key);
            else next.delete(key);
          }
          return next;
        });
        prior = end;
        navigator.vibrate?.(8);
      }
      frame = requestAnimationFrame(extend);
    }
    function start(e) {
      if (!e.isPrimary || e.button !== 0) return;
      initial = e;
      point = e;
      before = api.current.selected;
      prior = null;
      suppress.current = false;
      const startIndex = index(e.target);
      if (startIndex === undefined) return;
      timer = setTimeout(() => {
        anchor = Number(startIndex);
        suppress.current = true;
        extend();
      }, 430);
    }
    function move(e) {
      point = e;
      if (initial && Math.hypot(e.x - initial.x, e.y - initial.y) > 9)
        clearTimeout(timer);
    }
    function stop() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      initial = null;
      anchor = null;
    }
    let startY = null;
    function touchStart(e) {
      startY = grid.scrollTop === 0 ? e.touches[0].clientY : null;
    }
    function touchMove(e) {
      if (anchor != null && e.cancelable) e.preventDefault();
      else if (
        startY !== null &&
        e.touches[0].clientY - startY > 85 &&
        grid.scrollTop === 0
      ) {
        startY = null;
        api.current.refresh();
      }
    }
    grid.addEventListener("pointerdown", start);
    addEventListener("pointermove", move);
    addEventListener("pointerup", stop);
    addEventListener("pointercancel", stop);
    grid.addEventListener("touchstart", touchStart, { passive: true });
    grid.addEventListener("touchmove", touchMove, { passive: false });
    return () => {
      stop();
      grid.removeEventListener("pointerdown", start);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", stop);
      removeEventListener("pointercancel", stop);
      grid.removeEventListener("touchstart", touchStart);
      grid.removeEventListener("touchmove", touchMove);
    };
  }, []);
  return suppress;
}
export function Gallery({ go, refresh, loading, manual, error }) {
  const revision = useEvent("files");
  const [filter, choose] = usePref("filter", "Images"),
    [newest, sort] = usePref("newest", true);
  const [query, search] = useState(""),
    [searching, toggle] = useState(false),
    [sheet, show] = useState("");
  const [selected, select] = useState(new Set()),
    [current, setCurrent] = useState(null);

  const [windowed, range] = useState({ start: 0, end: 48, stride: 100 });
  const grid = useRef();
  const q = useDeferredValue(query.trim().toLowerCase());
  const sorted = useMemo(
    () =>
      Array.from(library.values()).sort(
        (a, b) =>
          (newest
            ? b.uploadedAt - a.uploadedAt
            : a.uploadedAt - b.uploadedAt) || a.key.localeCompare(b.key),
      ),
    [newest, revision],
  );
  const files = useMemo(
    () =>
      sorted.filter(
        (f) =>
          (filter === "All uploads" || isImage(f) === (filter === "Images")) &&
          matches(f, q),
      ),
    [filter, sorted, q],
  );
  const suppress = useSelection(grid, files, selected, select, refresh);
  useLayoutEffect(() => {
    const el = grid.current;
    function update() {
      if (el.clientWidth < 4) return;
      const stride = (el.clientWidth - 2) / 4;
      if (!stride) return;
      const start = Math.max(0, Math.floor(el.scrollTop / stride) - 2) * 4;
      const end = start + 4 * (Math.ceil(el.clientHeight / stride) + 5);
      range((old) =>
        old.start === start && old.end === end && old.stride === stride
          ? old
          : { start, end, stride },
      );
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);
  useLayoutEffect(() => {
    grid.current.scrollTop = 0;
    select(new Set());
  }, [filter, newest, q]);
  const images = useMemo(
    () => (current && isImage(current) ? files.filter(isImage) : []),
    [files, !!current && isImage(current)],
  );
  const index = images.findIndex((f) => f.key === current?.key);
  function move(delta) {
    const file = images[index + delta];
    if (!file) return;
    setCurrent(file);
    const el = grid.current;
    const top = Math.floor(files.indexOf(file) / 4) * windowed.stride;
    if (
      top < el.scrollTop ||
      top + windowed.stride > el.scrollTop + el.clientHeight
    )
      el.scrollTop = top;
  }
  const action = useRef();
  action.current = (n, e) => {
    if (suppress.current && e.detail) {
      suppress.current = false;
      return;
    }
    const f = files[n];
    if (selected.size || e.ctrlKey || e.metaKey || e.shiftKey) {
      const next = new Set(selected);
      if (!next.delete(f.key)) {
        next.add(f.key);
        navigator.vibrate?.(8);
      }
      select(next);
    } else {
      setCurrent(f);
      history.pushState({ viewer: true }, "");
    }
  };
  const open = useMemo(() => (n, e) => action.current(n, e), []);
  const close = () => {
    setCurrent(null);
    if (history.state?.viewer) history.back();
  };
  useEffect(() => {
    const back = () => setCurrent(null);
    const escape = (e) => {
      if (e.key === "Escape" && !current) {
        search("");
        toggle(false);
        select(new Set());
      }
    };
    addEventListener("popstate", back);
    addEventListener("keydown", escape);
    return () => {
      removeEventListener("popstate", back);
      removeEventListener("keydown", escape);
    };
  }, [current]);
  const skeleton =
    loading && !files.length && !query && !error && filter !== "Other files";
  const { start, end, stride } = windowed;
  return (
    <div className="gallery">
      <div className="top">
        {selected.size > 0 ? (
          <div className="line selection">
            <Btn
              name="close"
              label="Clear selection"
              onClick={() => select(new Set())}
            />
            <strong className="grow">{selected.size} selected</strong>
            <Btn
              name="share"
              label="Share selection"
              className="primary"
              onClick={() => {
                const picked = files.filter((f) => selected.has(f.key));
                if (picked.length) share(picked);
                select(new Set());
              }}
            />
          </div>
        ) : (
          <>
            <div className="line end">
              {searching ? (
                <>
                  <input
                    autoFocus
                    placeholder="Search name or upload time"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <Btn
                    name="close"
                    label="Close search"
                    onClick={() => {
                      toggle(false);
                      search("");
                    }}
                  />
                </>
              ) : (
                <>
                  <Btn
                    name="search"
                    label="Search"
                    onClick={() => toggle(true)}
                  />
                  <Btn
                    name="refresh"
                    label="Refresh"
                    disabled={loading}
                    onClick={refresh}
                  />
                  <Btn
                    className="primary"
                    name="upload"
                    label="Upload files"
                    onClick={() => go("uploads")}
                  />
                  <Btn
                    name="settings"
                    label="Settings"
                    onClick={() => go("settings")}
                  />
                </>
              )}
            </div>
            <div className="line row">
              <button className="chip" onClick={() => show("Show")}>
                <Icon name="filter" size={18} />
                {filter}
                <Icon name="down" size={16} />
              </button>
              <button onClick={() => show("Sort")}>
                <Icon name="sort" size={18} />
                {newest ? "Newest first" : "Oldest first"}
              </button>
            </div>
          </>
        )}
      </div>
      <ShareBar open={() => go("shares")} />
      {manual && loading && <progress />}
      {error && <p className="danger">{error}</p>}
      {!files.length && !loading && !error && (
        <p>
          {query ? "No matching" : "No uploaded"}{" "}
          {filter === "Images" ? "images" : "files"}
          {query ? "" : " yet"}.
        </p>
      )}
      <div
        ref={grid}
        className="grid"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="spacer"
          style={{
            height: Math.ceil((skeleton ? 40 : files.length) / 4) * stride,
          }}
        >
          <div
            className="tiles"
            style={{ transform: "translateY(" + (start / 4) * stride + "px)" }}
          >
            {skeleton
              ? Array.from({ length: 40 }, (_, i) => (
                  <div key={i} className="pulse" />
                ))
              : files
                  .slice(start, end)
                  .map((f, i) => (
                    <Tile
                      key={version(f)}
                      n={start + i}
                      file={f}
                      marked={selected.has(f.key)}
                      selecting={!!selected.size}
                      open={open}
                    />
                  ))}
          </div>
        </div>
      </div>
      {sheet && (
        <Modal close={() => show("")}>
          <section>
            <h1>{sheet}</h1>
            {(sheet === "Show"
              ? Object.keys(filters)
              : ["Newest first", "Oldest first"]
            ).map((v) => (
              <button
                className="panel"
                key={v}
                onClick={() => {
                  if (sheet === "Show") choose(v);
                  else sort(v === "Newest first");
                  show("");
                }}
              >
                <Icon name={filters[v] || "sort"} />
                <span className="grow">{v}</span>
                {v ===
                  (sheet === "Show"
                    ? filter
                    : newest
                      ? "Newest first"
                      : "Oldest first") && <Icon name="check" />}
              </button>
            ))}
          </section>
        </Modal>
      )}
      {current &&
        (isImage(current) ? (
          <Viewer
            file={current}
            key={version(current)}
            index={index}
            count={images.length}
            close={close}
            move={move}
          />
        ) : (
          <Details file={current} close={close} />
        ))}
    </div>
  );
}
