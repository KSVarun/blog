import { isDng } from "./dng.js";
import React, { useState, useEffect, useRef } from "react";
import { Btn, Modal, useEvent, useBlob } from "./ui.jsx";
import { has, cached, version, objectURL, size } from "./store.js";
import { preview, progress, save, thumbnail } from "./media.js";
import { share } from "./queues.jsx";
export function Ticks({ file }) {
  const labels = ["thumb", "preview", "original"];
  return (
    <span className="ticks" title="Cached thumbnail, preview, original">
      {labels.map((k) => (
        <i key={k} className={has(k, file) ? k : ""} />
      ))}
    </span>
  );
}
function Meter({ file }) {
  useEvent("progress");
  const n = progress.get(version(file));
  return n !== undefined ? (
    <span className="ring" title={n + "%"} style={{ "--p": n + "%" }} />
  ) : null;
}
function Zoom({ url, name, move, toggle, detail, close, info }) {
  const ref = useRef();
  const actions = useRef();
  actions.current = { move, toggle, detail, close, info };
  useEffect(() => {
    const area = ref.current,
      img = area.firstChild,
      points = new Map();
    let x = 0,
      y = 0,
      z = 1,
      down,
      pinch,
      last = 0,
      timer;
    const clamp = (v, max) => Math.min(max, Math.max(-max, v));
    function apply(animate = false) {
      const fit = Math.min(
        area.clientWidth / img.naturalWidth,
        area.clientHeight / img.naturalHeight,
      );
      x = clamp(
        x,
        Math.max(0, (img.naturalWidth * fit * z - area.clientWidth) / 2) || 0,
      );
      y = clamp(
        y,
        Math.max(0, (img.naturalHeight * fit * z - area.clientHeight) / 2) || 0,
      );
      img.style.transition = animate ? "transform 220ms ease-out" : "none";
      img.style.transform =
        "translate3d(" + x + "px," + y + "px,0) scale(" + z + ")";
    }
    function zoom(value, cx, cy, animate = false) {
      const next = Math.max(1, Math.min(8, value));
      if (z === 1 && next > 1) actions.current.detail();
      const factor = next / z;
      x = x * factor + (cx - area.clientWidth / 2) * (1 - factor);
      y = y * factor + (cy - area.clientHeight / 2) * (1 - factor);
      z = next;
      apply(animate);
    }
    function distance() {
      const [a, b] = points.values();
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    area.onwheel = (e) => {
      e.preventDefault();
      zoom(z * Math.exp(-e.deltaY * 0.003), e.clientX, e.clientY);
    };
    area.onpointerdown = (e) => {
      area.setPointerCapture(e.pointerId);
      points.set(e.pointerId, e);
      down = points.size === 1 ? e : null;
      if (points.size === 2) {
        pinch = distance();
        clearTimeout(timer);
      }
    };
    area.onpointermove = (e) => {
      const old = points.get(e.pointerId);
      if (!old) return;
      points.set(e.pointerId, e);
      if (points.size === 2) {
        const [a, b] = points.values(),
          d = distance();
        zoom((z * d) / (pinch || d || 1), (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = d;
      } else if (z > 1) {
        x += e.x - old.x;
        y += e.y - old.y;
        apply();
      }
    };
    area.onpointercancel = (e) => {
      points.delete(e.pointerId);
      down = null;
    };
    area.onpointerup = (e) => {
      points.delete(e.pointerId);
      if (!down) return;
      const dx = e.x - down.x,
        dy = e.y - down.y;
      down = null;
      if (Math.hypot(dx, dy) < 10) {
        if (Date.now() - last < 280) {
          clearTimeout(timer);
          last = 0;
          zoom(z > 1 ? 1 : 2.5, e.x, e.y, true);
        } else {
          last = Date.now();
          timer = setTimeout(() => actions.current.toggle(), 280);
        }
      } else if (z === 1) {
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 42)
          actions.current.move(dx > 0 ? -1 : 1);
        else if (dy > 65) actions.current.close();
        else if (dy < -65) actions.current.info();
      }
    };
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="stage" ref={ref}>
      <img draggable="false" alt={name} src={url || undefined} />
    </div>
  );
}
export function Viewer({ file, index, count, move, close }) {
  useEvent("cache");
  const [controls, set] = useState(true),
    [info, show] = useState(false);
  const [thumb, placeholder] = useState(),
    [result, display] = useState(),
    [failure, error] = useState(""),
    [retry, again] = useState(0);
  const url = useBlob(result?.blob || thumb);
  useEffect(() => {
    let live = true;
    thumbnail(file)
      .then((blob) => {
        if (live) placeholder(blob);
      })
      .catch(() => {});
    preview(file)
      .then((value) => {
        if (live) display(value);
      })
      .catch(() => {
        if (live) error("Couldn’t open this image.");
      });
    return () => {
      live = false;
    };
  }, [file, retry]);
  useEffect(() => {
    function key(e) {
      if (info) return;
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
      if (e.key === "ArrowUp") show(true);
      if (e.key === "ArrowDown") close();
    }
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [move, info]);
  async function detail() {
    if (isDng(file)) return;
    const local = await cached("original", file);
    if (local) display((v) => ({ ...v, blob: local.blob }));
  }
  return (
    <Modal full close={close}>
      {!url && !failure && <div className="pulse waiting" />}
      <Zoom
        url={url}
        name={file.name}
        move={move}
        toggle={() => set((v) => !v)}
        detail={detail}
        info={() => show(true)}
        close={close}
      />
      {controls && (
        <>
          <div className="toolbar line">
            <Btn label="Back" name="back" onClick={close} />
            <span className="grow">
              {index + 1} of {count}
            </span>
            <Ticks file={file} />
            <Meter file={file} />
            <Btn name="info" label="Photo details" onClick={() => show(true)} />
            <Btn
              name="download"
              label="Download image"
              onClick={() => save(file)}
            />
            <Btn
              name="share"
              label="Share image"
              onClick={() => {
                share([file]);
                close();
              }}
            />
          </div>
          {index > 0 && (
            <Btn
              className="previous"
              name="back"
              label="Previous"
              onClick={() => move(-1)}
            />
          )}
          {index < count - 1 && (
            <Btn
              className="next"
              name="back"
              label="Next"
              onClick={() => move(1)}
            />
          )}
        </>
      )}
      {failure && (
        <div className="bottom">
          {failure}
          <button
            onClick={() => {
              error("");
              again(retry + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {info && (
        <Modal close={() => show(false)}>
          <section>
            <h1>{file.name}</h1>
            <p>
              {size(file.size)}
              {result?.captured &&
                " · " +
                  String(result.captured).replace(
                    /^(\d{4}):(\d\d):(\d\d)/,
                    "$1-$2-$3",
                  )}
            </p>
            <button onClick={() => show(false)}>Close</button>
          </section>
        </Modal>
      )}
    </Modal>
  );
}
export function Details({ file, close }) {
  const video = file.type.startsWith("video/"),
    audio = file.type.startsWith("audio/");
  const player = useRef(),
    pointer = useRef(),
    [failed, error] = useState(false);
  const [src] = useState(() =>
    navigator.serviceWorker?.controller && file.size
      ? "/web/stream?" +
        new URLSearchParams({
          key: file.key,
          version: file.etag,
          size: file.size,
          type: file.type,
        })
      : objectURL(file.key, { version: file.etag }),
  );
  useEffect(() => {
    const pause = () => player.current?.pause();
    addEventListener("blur", pause);
    return () => removeEventListener("blur", pause);
  }, []);
  const actions = (
    <>
      <Btn label="Save a copy" name="download" onClick={() => save(file)}>
        {!video && "Save a copy"}
      </Btn>
      <Btn name="close" label="Close" onClick={close} />
    </>
  );
  return (
    <Modal full={video} close={close}>
      {video ? (
        <>
          <video
            ref={player}
            controls
            playsInline
            autoPlay
            src={src}
            onError={() => error(true)}
            onPointerDown={(e) => (pointer.current = e.clientY)}
            onPointerUp={(e) => {
              if (e.clientY - pointer.current > 70) close();
            }}
          />
          <div className="line toolbar end">{actions}</div>
        </>
      ) : (
        <section>
          <h1>{file.name}</h1>
          <p>
            {size(file.size)} · {new Date(file.uploadedAt).toLocaleString()}
          </p>
          {audio && (
            <audio
              ref={player}
              controls
              autoPlay
              src={src}
              onError={() => error(true)}
            />
          )}
          <div className="line row">{actions}</div>
        </section>
      )}
      {failed && (
        <p className={video ? "bottom" : ""}>
          Playback unavailable. Save a copy to open in another app.
        </p>
      )}
    </Modal>
  );
}
