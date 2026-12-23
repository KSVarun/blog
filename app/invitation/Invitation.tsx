import type { LinksFunction, MetaFunction } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useEffect, useRef, useState } from "react";
import { getSocialMeta } from "../social-meta";
import { GardenLights } from "./GardenLights";
import type { loader } from "./garden";
import { parallax } from "./motion";
import styles from "./invitation.css";
import lamps from "./lamps.css";

const venue =
  "https://www.google.com/maps/place/Vismay+Party+Hall/data=!4m2!3m1!1s0x3bae3dc3df211e85:0x7e007d939535ce82";
const title = "ವರುಣ್ ಮತ್ತು ಸುಷ್ಮಾ • ನಿಶ್ಚಿತಾರ್ಥದ ಆಮಂತ್ರಣ";
const details =
  "15 ಫೆಬ್ರವರಿ 2027 • ಮಧ್ಯಾಹ್ನ 12 ಗಂಟೆಗೆ • ವಿಸ್ಮಯ ಪಾರ್ಟಿ ಹಾಲ್, ವಿಜಯನಗರ, ಬೆಂಗಳೂರು";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: styles },
  { rel: "stylesheet", href: lamps },
];
export const meta: MetaFunction<typeof loader> = ({ location, data }) => [
  ...getSocialMeta({
    pathname: location.pathname,
    title,
    description: details,
    image: `/moonlit-garden/${data?.garden ?? "blue"}-card.webp?v=2`,
    imageAlt: title,
  }),
  { name: "robots", content: "noindex" },
];

// The outlines from the print invitation keep Kannada conjuncts intact.
// Each group includes the vowel signs and any marks belonging to that sound.
function Ink({
  line,
  count = 1,
  delay,
}: {
  line: string;
  count?: number;
  delay: number;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <use
          key={i}
          href={
            "/moonlit-garden/letters.svg#" + line + (count > 1 ? "-" + i : "")
          }
          style={{ animationDelay: delay + i * 56 + "ms" }}
        />
      ))}
    </>
  );
}

function InvitationText() {
  return (
    <section className="inscription">
      <div className="sr-only">
        <h1>{title}</h1>
        <p>ತಪ್ಪದೆ ಬಂದು ನಮ್ಮನ್ನು ಹರಸಿ</p>
        <p>{details}</p>
      </div>
      <svg viewBox="0 0 768 1152" aria-hidden="true">
        <Ink line="title" count={10} delay={250} />
        <g transform="translate(100.24 0)">
          <Ink line="varun" count={3} delay={510} />
        </g>
        <Ink line="and" delay={770} />
        <g transform="translate(59.16 0)">
          <Ink line="sushma" count={2} delay={910} />
        </g>
        <Ink line="blessing" delay={1120} />
        <Ink line="date" delay={1220} />
      </svg>
      <a
        href={venue}
        target="_blank"
        rel="noreferrer"
        aria-label="ವಿಸ್ಮಯ ಪಾರ್ಟಿ ಹಾಲ್, ವಿಜಯನಗರ, ಬೆಂಗಳೂರು — ನಕ್ಷೆಯಲ್ಲಿ ನೋಡಿ"
      >
        <svg viewBox="0 0 384 102" aria-hidden="true">
          <g transform="translate(-192 -471)">
            <use href="/moonlit-garden/letters.svg#place" />
            <use href="/moonlit-garden/letters.svg#city" />
          </g>
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M45 43c0 10-13 22-13 22S19 53 19 43a13 13 0 0 1 26 0Z" />
            <circle cx="32" cy="43" r="4" />
            <path d="M340 59l20-20m-19 0h19v19" />
          </g>
        </svg>
      </a>
    </section>
  );
}

function Butterflies() {
  return (
    <div className="butterflies" aria-hidden="true">
      {["left", "right"].map((side) => (
        <svg key={side} viewBox="-32 -26 64 52">
          {[-1, 1].map((sign) => (
            <g key={sign} transform={`scale(${sign} 1)`}>
              <g className="wing" stroke="#30202a" fill="currentColor">
                <path
                  strokeWidth="2.5"
                  d="M1 1Q8 -16 27 -22C34 -23 27 -2 18 2C27 8 17 26 8 19Q1 16 1 1Z"
                />
                <path
                  fill="none"
                  d="M17 2L1 1L25 -17M1 1L14 17M1 1L26 -6M1 1L18 9"
                />
                <path
                  stroke="white"
                  strokeWidth="2"
                  strokeDasharray="2 4"
                  d="M28 -19Q28 -10 23 -6M18 9Q17 15 12 18"
                />
              </g>
            </g>
          ))}
          <ellipse rx="1.6" ry="10" cy="4" fill="#30202a" />
          <path
            d="M0 -4Q-1 -10 -5 -13M0 -4Q1 -10 5 -13"
            fill="none"
            stroke="#30202a"
          />
        </svg>
      ))}
    </div>
  );
}

type Screen = "loading" | "rings" | "invitation";
export default function Invitation() {
  const { garden } = useLoaderData<typeof loader>();
  const root = useRef<HTMLElement>(null);
  const scenery = useRef<HTMLImageElement>(null);
  const gardenCanvas = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [screen, setScreen] = useState<Screen>("loading");
  useEffect(() => {
    const el = root.current!;
    const surface = canvas.current!;
    const foliage = gardenCanvas.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let stage: ReturnType<typeof import("./stage").createStage> | undefined;
    let breeze: ReturnType<typeof import("./breeze").createBreeze> | undefined;
    let motion: ReturnType<typeof parallax> | undefined;
    let frame = 0,
      previous = 0,
      elapsed = 0,
      transition = 0;
    let disposed = false;
    let current: Screen = "loading";
    let auto = true;
    // Leave the invitation readable if the 3D bundle stalls on mobile data.
    const loadingLimit = window.setTimeout(fallback, 5000);
    function show(next: Screen) {
      if (next === "rings" && !stage) return;
      if (current === next) return;
      auto = false;
      current = next;
      transition = 0;
      setScreen(next);
    }
    function animate(now: number) {
      if (!motion || !stage) return;
      const dt = Math.min(0.08, Math.max(0, (now - previous) / 1000));
      previous = now;
      elapsed += dt;
      transition += dt;
      const { x, y } = motion.tick(dt);
      breeze?.draw(elapsed);
      if (auto && elapsed >= 5.6) show("invitation");
      if (current === "rings" || transition < 0.9) {
        stage.draw(
          elapsed,
          x,
          y,
          current === "rings" ? 0 : Math.min(1, transition / 0.9)
        );
      }
      frame = requestAnimationFrame(animate);
    }
    function stop() {
      clearTimeout(loadingLimit);
      cancelAnimationFrame(frame);
      motion?.dispose();
      motion = undefined;
      breeze?.dispose();
      breeze = undefined;
      stage?.dispose();
      stage = undefined;
    }
    function fallback() {
      stop();
      show("invitation");
    }
    async function start() {
      if (reduce.matches) return fallback();
      const image = scenery.current!;
      const [{ createStage }, { createBreeze }] = await Promise.all([
        import("./stage"),
        import("./breeze"),
        image.decode(),
      ]);
      if (disposed || reduce.matches || current !== "loading") return;
      clearTimeout(loadingLimit);
      stage = createStage(surface, image, garden === "day");
      breeze = createBreeze(foliage, image, garden);
      motion = parallax(el);
      current = "rings";
      setScreen(current);
      animate(performance.now());
    }
    let down: { x: number; y: number } | undefined;
    function press(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest("a"))
        return;
      down = { x: e.clientX, y: e.clientY };
    }
    function release(e: PointerEvent) {
      if (!down || !e.isPrimary) return;
      const dx = down.x - e.clientX,
        dy = down.y - e.clientY;
      down = undefined;
      const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
      if (delta < -50) show("rings");
      else if (delta > 50 || Math.abs(delta) < 12) show("invitation");
    }
    function cancel() {
      down = undefined;
    }
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || Math.abs(e.deltaY) < 6) return;
      show(e.deltaY > 0 ? "invitation" : "rings");
    }
    function keys(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        (e.target as Element).closest("a")
      )
        return;
      if (
        ["ArrowDown", "ArrowRight", "Enter", " ", "End", "PageDown"].includes(
          e.key
        )
      )
        show("invitation");
      if (["ArrowUp", "ArrowLeft", "Home", "PageUp"].includes(e.key))
        show("rings");
    }
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("pointerup", release);
    el.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("keydown", keys);
    reduce.addEventListener("change", fallback);
    surface.addEventListener("webglcontextlost", fallback);
    foliage.addEventListener("webglcontextlost", fallback);
    start().catch(fallback);
    return () => {
      disposed = true;
      stop();
      el.removeEventListener("pointerdown", press);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("pointerup", release);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", keys);
      reduce.removeEventListener("change", fallback);
      surface.removeEventListener("webglcontextlost", fallback);
      foliage.removeEventListener("webglcontextlost", fallback);
    };
  }, [garden]);
  return (
    <main
      ref={root}
      className="moonlit"
      data-garden={garden}
      lang="kn"
      data-screen={screen}
    >
      <div className="vista">
        <div className="scenery" aria-hidden="true">
          <div className="print">
            <picture>
              <source
                media="(max-aspect-ratio: 3/5)"
                srcSet={`/moonlit-garden/${garden}-steps.webp`}
              />
              <img
                ref={scenery}
                src={`/moonlit-garden/${garden}-lake.webp`}
                alt=""
                draggable={false}
              />
            </picture>
            <canvas ref={gardenCanvas} className="garden-motion" />
            <div className="shade" />
            <GardenLights day={garden === "day"} />
          </div>
        </div>
        <Butterflies />
        <div className="moon">
          <div className="overture" aria-hidden="true">
            <canvas ref={canvas} />
            <div className="wedding-date">
              15 <span>✦</span> 02 <span>✦</span> 2027
            </div>
          </div>
          <InvitationText />
        </div>
      </div>
    </main>
  );
}
