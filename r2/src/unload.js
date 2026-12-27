// Background jobs can overlap and outlive the screen that started them.
// Keep the listener off idle pages, including between automatic scans.
let pending = 0;
let signingOut = false;

export function redirectAfterSignOut() {
  // The user already confirmed stopping transfers and the session is cleared.
  signingOut = true;
  window.location.replace("/cdn-cgi/access/logout");
}

function confirmLeave(event) {
  if (signingOut) return;
  event.preventDefault();
  event.returnValue = true;
}

export async function warnWhile(job) {
  if (++pending === 1) window.addEventListener("beforeunload", confirmLeave);
  try {
    return await job;
  } finally {
    if (--pending === 0)
      window.removeEventListener("beforeunload", confirmLeave);
  }
}
