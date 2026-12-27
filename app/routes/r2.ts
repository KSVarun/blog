import art from "../../r2/src/session-art.json";

// Keep the public entry independent of the protected Worker and blog analytics.
const illustration = art
  .map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`)
  .join("");
export function loader() {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>R2 Upload</title>
<style>
:root{color-scheme:light dark;font:16px/1.45 Roboto,system-ui,sans-serif;
background:light-dark(#f5f7f3,#101713);color:light-dark(#172620,#e1ebe4)}
body{min-height:100svh;margin:auto;display:flex;flex-direction:column;max-width:900px}
header{display:flex;align-items:center;gap:10px;padding:17px 20px 9px;font-weight:600}
header svg{border-radius:9px;background:#17644a}
main{max-width:352px;padding:24px 28px 80px;text-align:center;margin:auto}
main svg{display:block;margin:auto;max-width:100%}
h1{font-size:28px;line-height:1.3;letter-spacing:-.025em;margin:26px 0 10px;font-weight:600}
p{margin:0 0 28px;color:light-dark(#46584f,#bccdc3);text-wrap:balance}
a{display:block;padding:15px 16px;border-radius:32px;font-size:15px;font-weight:550;background:light-dark(#17644a,#8cdbb7);color:light-dark(white,#003825);text-decoration:none}
a:hover{filter:brightness(1.12)}
</style></head>
<body>
<header>
<svg width="30" height="30" viewBox="0 0 48 48" aria-hidden="true"><path fill="white" d="M24,10l-8,8 2.5,2.5 3.75,-3.75v12.25h3.5v-12.25l3.75,3.75 2.5,-2.5zM13,29h3.5v5.5h15v-5.5h3.5v9h-22z"/></svg>
R2 Upload</header>
<main>
<svg width="180" height="132" viewBox="0 0 180 132" aria-hidden="true">${illustration}</svg>
<h1>Your private gallery</h1>
<p>Sign in to view your photos and videos, upload files, and share originals.</p>
<a href="https://r2-upload-credentials.ksvarun002.workers.dev/web/">Sign in with Cloudflare</a>
</main></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
