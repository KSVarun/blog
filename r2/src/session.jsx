import React from "react";
import art from "./session-art.json";

export function SessionScreen({ status, error }) {
  if (!status && !error)
    return (
      <main className="opening" role="status">
        <img width="48" height="48" alt="" src="icon.svg" />
        Opening your gallery…
      </main>
    );
  const expired = status === "expired";
  return (
    <main className="session">
      <div className="brand">
        <img width="30" height="30" alt="" src="icon.svg" />
        R2 Upload
      </div>
      <div className="signin" role="status">
        <svg aria-hidden="true" width="180" height="132" viewBox="0 0 180 132">
          {art.map(([fill, d], i) => (
            <path key={i} fill={fill} d={d} />
          ))}
        </svg>
        <h1>
          {expired
            ? "Session expired"
            : status
              ? "Your private gallery"
              : "Gallery unavailable"}
        </h1>
        <p>
          {expired
            ? "Sign in again to reopen your gallery and continue uploading."
            : status
              ? "Sign in to view your photos and videos, upload files, and share originals."
              : error}
        </p>
        <button className="primary" onClick={() => location.reload()}>
          {status ? "Sign in with Cloudflare" : "Try again"}
        </button>
      </div>
    </main>
  );
}
