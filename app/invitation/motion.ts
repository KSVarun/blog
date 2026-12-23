import { useRef, useState, useEffect } from "react";

type OrientationAPI = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<string>;
};
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

export function useMotion() {
  const aim = useRef({ x: 0, y: 0 });
  const [supported, setSupported] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    setSupported(
      window.isSecureContext &&
        navigator.maxTouchPoints > 0 &&
        "DeviceOrientationEvent" in window
    );
    function point(e: PointerEvent) {
      if (enabled) return;
      aim.current = {
        x: (2 * e.clientX) / innerWidth - 1,
        y: 1 - (2 * e.clientY) / innerHeight,
      };
    }
    window.addEventListener("pointermove", point);
    return () => window.removeEventListener("pointermove", point);
  }, [enabled]);
  function unavailable() {
    setNotice("Tilt unavailable. Drag to explore.");
    setEnabled(false);
  }
  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number; angle: number } | undefined;
    const timeout = window.setTimeout(unavailable, 3000);
    function orient(e: DeviceOrientationEvent) {
      if (e.gamma === null || e.beta === null) return;
      window.clearTimeout(timeout);
      const angle = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
      if (!start || start.angle !== angle)
        start = { x: e.gamma, y: e.beta, angle };
      const dx = (e.gamma - start.x) / 22,
        dy = (e.beta - start.y) / 22;
      aim.current = {
        x: clamp(dx * Math.cos(angle) + dy * Math.sin(angle)),
        y: clamp(dx * Math.sin(angle) - dy * Math.cos(angle)),
      };
    }
    window.addEventListener("deviceorientation", orient);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener("deviceorientation", orient);
      aim.current = { x: 0, y: 0 };
    };
  }, [enabled]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);
  async function toggle() {
    if (enabled) {
      setEnabled(false);
      return;
    }
    try {
      const api = DeviceOrientationEvent as OrientationAPI;
      if (
        api.requestPermission &&
        (await api.requestPermission()) !== "granted"
      )
        return unavailable();
      setNotice("");
      setEnabled(true);
    } catch {
      unavailable();
    }
  }
  return { aim, enabled, supported, toggle, notice };
}
