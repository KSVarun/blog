const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createRequestHandler } = require("@remix-run/node");
const handler = createRequestHandler(
  require("../build/index.js"),
  "production",
);

test("R2 entry uses the Access origin and has no blog tracking", async () => {
  const res = await handler(new Request("https://www.varunks.xyz/r2"));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(
    html,
    /https:\/\/r2-upload-credentials\.ksvarun002\.workers\.dev\/web\//,
  );
  assert.match(html, /<h1>Your private gallery<\/h1>/);
  assert.match(html, /Sign in with Cloudflare<\/a>/);
  assert.doesNotMatch(html, /<script|googletagmanager|sessionToken/);
});
