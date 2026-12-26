// A standalone entry point keeps blog analytics and unrelated scripts out of
// the upload flow. Cloudflare Access owns the session on the private origin.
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
:root{color-scheme:light dark;font:16px/1.5 Roboto,system-ui,sans-serif;
background:light-dark(#f5f7f3,#101713);color:light-dark(#172620,#e1ebe4)}
body{min-height:100svh;margin:0;display:grid;place-items:center}
main{max-width:360px;padding:28px;text-align:center}
h1{font-size:26px;margin:16px 0 6px;font-weight:600}
p{margin:0 0 24px;color:light-dark(#46584f,#bccdc3)}
a{display:inline-flex;gap:12px;align-items:center;padding:12px 24px;border-radius:32px;font-weight:550;background:light-dark(#17644a,#8cdbb7);color:light-dark(white,#003825);text-decoration:none}
a:hover{filter:brightness(1.12)}
svg{border-radius:18px;background:#17644a}
</style></head>
<body><main>
<svg width="68" height="68" viewBox="0 0 48 48" aria-hidden="true"><path fill="white" d="M24,10l-8,8 2.5,2.5 3.75,-3.75v12.25h3.5v-12.25l3.75,3.75 2.5,-2.5zM13,29h3.5v5.5h15v-5.5h3.5v9h-22z"/></svg>
<h1>R2 Upload</h1>
<p>View your private gallery, upload files and share originals from this device.</p>
<a href="https://r2-upload-credentials.ksvarun002.workers.dev/web/">Sign in with Cloudflare <span aria-hidden="true">→</span></a>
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
