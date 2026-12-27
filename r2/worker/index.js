import android from "./android.js";
import { object, privateHeaders } from "./object.js";
// Use the same verified Access subject and short-lived, prefix-restricted credentials
// as Android. Never forward the browser's cookies or authorization headers to S3.
async function session(request, env) {
  const headers = new Headers();
  headers.set(
    "Cf-Access-Jwt-Assertion",
    request.headers.get("Cf-Access-Jwt-Assertion") || "",
  );
  return android.fetch(
    new Request(new URL("/v1/storage-session", request.url), {
      headers,
      method: "POST",
    }),
    env,
  );
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/web/"))
      return android.fetch(request, env, ctx);
    const token = await session(request, env);
    if (!token.ok) return token;
    const scope = await token.json();
    if (url.pathname === "/web/session")
      return Response.json(
        { prefix: scope.prefix },
        { headers: privateHeaders },
      );
    if (url.pathname === "/web/object")
      return object(request, scope, env.UPLOADS);
    const asset = await env.ASSETS.fetch(request);
    const headers = new Headers(asset.headers);
    for (const [name, value] of Object.entries(privateHeaders))
      headers.set(name, value);
    headers.set(
      "Content-Security-Policy",
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:",
    );
    return new Response(asset.body, { status: asset.status, headers });
  },
};
