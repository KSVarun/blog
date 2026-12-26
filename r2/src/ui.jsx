import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import icons from "./icons.json";
import { events, pref, setPref } from "./store.js";
export function Icon({ name, size = 24 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
      {icons[name]?.map(([d, w], i) => (
        <path
          key={i}
          d={d}
          fill={w ? "none" : "currentColor"}
          stroke={w ? "currentColor" : "none"}
          strokeWidth={w || 0}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
export function Btn({ name, label, children, ...props }) {
  return (
    <button type="button" aria-label={label} title={label} {...props}>
      <Icon name={name} />
      {children}
    </button>
  );
}
export function useEvent(name) {
  const [revision, update] = useState(0);
  useEffect(() => {
    let frame;
    const on = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = null;
          update((n) => n + 1);
        });
    };
    events.addEventListener(name, on);
    return () => {
      cancelAnimationFrame(frame);
      events.removeEventListener(name, on);
    };
  }, [name]);
  return revision;
}
export function usePref(name, fallback) {
  const [value, set] = useState(() => pref(name, fallback));
  return [
    value,
    (v) => {
      setPref(name, v);
      set(v);
    },
  ];
}
export function useBlob(blob) {
  const [url, set] = useState("");
  useLayoutEffect(() => {
    if (!blob) {
      set("");
      return;
    }
    const next = URL.createObjectURL(blob);
    set(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}
export function Header({ title, back, children }) {
  return (
    <header className="line">
      <Btn name="back" label="Back" onClick={back} />
      <h1>{title}</h1>
      {children}
    </header>
  );
}
export function Modal({ close, children, full = false }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={full ? "full" : ""}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !full) close();
      }}
    >
      {children}
    </dialog>
  );
}
export function Toggle({ label, detail, checked, change, disabled }) {
  return (
    <label className="line row">
      <span>
        {label}
        <small>{detail}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={!!checked}
        disabled={disabled}
        onChange={(e) => change(e.target.checked)}
      />
    </label>
  );
}
