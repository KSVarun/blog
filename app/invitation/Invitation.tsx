import { chapters, type Design } from "./chapters";
import { useMotion } from "./motion";
import type { LinksFunction, MetaFunction } from "@remix-run/node";
import { useEffect, useRef, useState } from "react";
import styles from "./invitation.css";
import { getSocialMeta } from "../social-meta";

const venue =
  "https://www.google.com/maps/place/Vismay+Party+Hall/data=!4m2!3m1!1s0x3bae3dc3df211e85:0x7e007d939535ce82";
const title = "ವರುಣ್ ಕೆ. ಎಸ್. ಮತ್ತು ಸುಷ್ಮಾ ಎಸ್. • ನಿಶ್ಚಿತಾರ್ಥದ ಆಮಂತ್ರಣ";
const details =
  "15 ಫೆಬ್ರವರಿ 2027 • ಮಧ್ಯಾಹ್ನ 12 ಗಂಟೆಗೆ • ವಿಸ್ಮಯ ಪಾರ್ಟಿ ಹಾಲ್, ವಿಜಯನಗರ, ಬೆಂಗಳೂರು";
const card = "/moonlit-garden/card.webp";
export const links: LinksFunction = () => [{ rel: "stylesheet", href: styles }];
export const meta: MetaFunction = ({ location }) => [
  ...getSocialMeta({
    pathname: location.pathname,
    title,
    description: details,
    image: card,
    imageAlt: title,
  }),
  { name: "robots", content: "noindex" },
];

export default function Invitation({ design }: { design: Design }) {
  const garden = design === "garden";
  const host = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const restart = useRef<() => void>();
  const [ready, setReady] = useState(false);
  const [chapter, setChapter] = useState(0);
  const current = useRef(0);
  const scrub = useRef(0);
  const [opening, setOpening] = useState(false);
  const skipGarden = useRef<() => void>();
  const { aim, enabled, supported, toggle, notice } = useMotion();
  const showing = ready && !garden && chapter < 3;
  const startPoint = useRef<{ x: number; y: number }>();
  const lastWheel = useRef(-Infinity);
  function dragDistance(x: number, y: number) {
    const start = startPoint.current;
    if (!start) return 0;
    const dx = start.x - x,
      dy = start.y - y;
    return Math.abs(dx) > Math.abs(dy) ? dx : dy;
  }
  function go(next: number) {
    scrub.current = 0;
    current.current = Math.max(0, Math.min(3, next));
    setChapter(current.current);
  }
  function replay() {
    go(0);
    restart.current?.();
  }
  useEffect(() => {
    const element = host.current!;
    const image = picture.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let scene: ReturnType<typeof import("./stage").createStory> | undefined;
    let frame = 0,
      start = 0,
      x = 0,
      y = 0;
    let cancelled = false;
    function animate(now: number) {
      if (!scene) return;
      x += (aim.current.x - x) * 0.065;
      y += (aim.current.y - y) * 0.065;
      if (!garden && current.current === 3) return;
      const seconds = Math.max(0, now - start) / 1000;
      scene.draw(seconds, x, y, current.current + scrub.current);
      if (garden && seconds >= 4.7 && skipGarden.current) {
        skipGarden.current = undefined;
        setOpening(false);
      }
      frame = requestAnimationFrame(animate);
    }
    function run() {
      cancelAnimationFrame(frame);
      start = performance.now();
      if (garden) {
        setOpening(true);
        skipGarden.current = () => {
          start = performance.now() - 5000;
        };
      }
      animate(start);
    }
    function stop() {
      cancelled = true;
      cancelAnimationFrame(frame);
      scene?.dispose();
      scene = undefined;
      restart.current = undefined;
      window.removeEventListener("resize", resize);
    }
    function resize() {
      scene?.resize();
    }
    async function init() {
      if (motion.matches) return;
      const background = new Image();
      const needsArt = garden || design === "book";
      if (needsArt) background.src = "/moonlit-garden/garden.webp";
      const [build] = await Promise.all([
        design === "garden"
          ? import("./garden").then(
              (m) => () => m.createGarden(element, [background, image])
            )
          : import("./stage").then(
              (m) => () => m.createStory(element, background, design)
            ),
        needsArt && background.decode(),
        image.decode(),
      ]);
      if (cancelled) return;
      scene = build();
      window.addEventListener("resize", resize);
      restart.current = run;
      run();
      setReady(true);
    }
    function fallback() {
      stop();
      setOpening(false);
      setReady(false);
    }
    motion.addEventListener("change", fallback);
    element.addEventListener("webglcontextlost", fallback, true);
    init().catch(fallback);
    return () => {
      motion.removeEventListener("change", fallback);
      element.removeEventListener("webglcontextlost", fallback, true);
      stop();
    };
  }, [aim, design, garden]);

  useEffect(() => {
    if (!showing) return;
    function key(e: KeyboardEvent) {
      if (e.key === "ArrowRight" || e.key === "ArrowDown")
        go(current.current + 1);
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(current.current - 1);
      if (e.key === "Escape") go(3);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [showing]);

  const lines = showing ? chapters[design][chapter] : null;
  return (
    <main
      className={
        "garden " + design + "-design" + (showing ? " storytelling" : "")
      }
      lang="kn"
    >
      <div
        className="stage"
        onWheel={(event) => {
          if (
            !showing ||
            Math.abs(event.deltaY) < 16 ||
            event.timeStamp - lastWheel.current < 800
          )
            return;
          lastWheel.current = event.timeStamp;
          go(chapter + Math.sign(event.deltaY));
        }}
      >
        <div className="card" aria-hidden={showing || opening}>
          <img
            ref={picture}
            src={card}
            alt={title + " • ತಪ್ಪದೆ ಬಂದು ನಮ್ಮನ್ನು ಹರಸಿ • " + details}
          />
          <a
            className="venue"
            href={venue}
            target="_blank"
            rel="noreferrer"
            aria-label="ವಿಸ್ಮಯ ಪಾರ್ಟಿ ಹಾಲ್ ನಕ್ಷೆಯಲ್ಲಿ ನೋಡಿ"
          />
          <a
            className="map-qr"
            href={venue}
            target="_blank"
            rel="noreferrer"
            aria-label="ಗೂಗಲ್ ಮ್ಯಾಪ್ಸ್"
          />
        </div>
        <div
          className={garden ? "scene" : "theatre"}
          aria-hidden="true"
          ref={host}
        >
          {garden && (
            <div className="gates">
              <div />
              <div />
            </div>
          )}
        </div>
        {opening && (
          <button
            lang="en"
            className="skip"
            onClick={() => skipGarden.current?.()}
          >
            Skip to card
          </button>
        )}
        {lines && (
          <section lang="en" className="story">
            <div key={chapter} className="words" aria-live="polite">
              <p>{lines[0]}</p>
              <h1
                lang={
                  (chapter === 0 && design !== "book") ||
                  (design === "book" && chapter === 1)
                    ? "kn"
                    : "en"
                }
              >
                {lines[1]}
              </h1>
            </div>
            <button
              className="interact"
              aria-label={lines[2]}
              onClick={(e) => {
                if (!e.detail) go(chapter + 1);
              }}
              onPointerDown={(event) => {
                startPoint.current = { x: event.clientX, y: event.clientY };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!startPoint.current) return;
                const delta = dragDistance(event.clientX, event.clientY);
                scrub.current = Math.max(
                  -Math.min(chapter, 1),
                  Math.min(2 - chapter, 1, delta / 165)
                );
              }}
              onPointerCancel={() => {
                startPoint.current = undefined;
                scrub.current = 0;
              }}
              onPointerUp={(event) => {
                if (!startPoint.current) return;
                const delta = dragDistance(event.clientX, event.clientY);
                startPoint.current = undefined;
                scrub.current = 0;
                if (Math.abs(delta) < 12) go(chapter + 1);
                else if (Math.abs(delta) > 55) go(chapter + Math.sign(delta));
              }}
            ></button>
            <div className="steps">
              <button className="advance" onClick={() => go(chapter + 1)}>
                {lines[2]} <span aria-hidden="true">→</span>
              </button>
              <div className="pages">
                {!garden &&
                  chapters[design].map(([label], index) => (
                    <button
                      key={label}
                      onClick={() => go(index)}
                      aria-label={label}
                      aria-current={chapter === index ? "step" : undefined}
                    />
                  ))}
              </div>
            </div>
            <button className="skip" onClick={() => go(3)}>
              Skip to card
            </button>
          </section>
        )}
        {ready && supported && (garden || showing) && (
          <button
            lang="en"
            className="tilt"
            aria-pressed={enabled}
            onClick={toggle}
          >
            {enabled ? "Tilt on" : "Enable tilt"}
          </button>
        )}
        {notice && (
          <p className="notice" role="status" lang="en">
            {notice}
          </p>
        )}
      </div>
      <nav aria-label="ಆಮಂತ್ರಣ">
        <a href={venue} target="_blank" rel="noreferrer">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          ಸ್ಥಳ
        </a>
        <button disabled={!ready} aria-label="ಮತ್ತೆ ನೋಡಿ" onClick={replay}>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6" />
          </svg>
        </button>
        <a href="/moonlit-garden/engagement.ics" download>
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4" />
          </svg>
          ಕ್ಯಾಲೆಂಡರ್
        </a>
      </nav>
    </main>
  );
}
