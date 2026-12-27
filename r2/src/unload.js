// Background jobs can overlap and outlive the screen that started them.
// Keep the listener off idle pages, including between automatic scans.
let pending = 0;

function confirmLeave(event) {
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
