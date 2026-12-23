// Follow the device only when orientation events are already available.
// Never interrupt opening the invitation with a permission prompt.
export function parallax(el: HTMLElement) {
  let x = 0,
    y = 0,
    targetX = 0,
    targetY = 0;
  let zero: { beta: number; gamma: number; angle: number } | undefined;
  function point(e: PointerEvent) {
    targetX = (2 * e.clientX) / window.innerWidth - 1;
    targetY = (2 * e.clientY) / window.innerHeight - 1;
  }
  function center() {
    targetX = targetY = 0;
  }
  function orient({ beta, gamma }: DeviceOrientationEvent) {
    if (beta == null || gamma == null) return;
    const angle = ((screen.orientation?.angle ?? 0) * Math.PI) / 180;
    if (!zero || angle !== zero.angle) zero = { beta, gamma, angle };
    const dx = (gamma - zero.gamma) / 24,
      dy = (beta - zero.beta) / 24;
    const bound = (n: number) => Math.max(-1, Math.min(1, n));
    targetX = bound(dx * Math.cos(angle) + dy * Math.sin(angle));
    targetY = bound(dy * Math.cos(angle) - dx * Math.sin(angle));
  }
  el.addEventListener("pointermove", point);
  el.addEventListener("pointerleave", center);
  if (window.isSecureContext && navigator.maxTouchPoints)
    window.addEventListener("deviceorientation", orient);
  return {
    tick(dt: number) {
      const weight = 1 - Math.exp(-6 * dt);
      x += (targetX - x) * weight;
      y += (targetY - y) * weight;
      if (Math.abs(x - targetX) + Math.abs(y - targetY) > 0.0001) {
        el.style.setProperty("--dx", x.toFixed(4));
        el.style.setProperty("--dy", y.toFixed(4));
      }
      return { x, y };
    },
    dispose() {
      el.removeEventListener("pointermove", point);
      el.removeEventListener("pointerleave", center);
      window.removeEventListener("deviceorientation", orient);
      el.style.removeProperty("--dx");
      el.style.removeProperty("--dy");
    },
  };
}
