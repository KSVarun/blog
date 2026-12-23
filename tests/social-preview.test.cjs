const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { createRequestHandler } = require("@remix-run/node");
const handler = createRequestHandler(require("../build/index.js"), "production");

function decode(value) {
  return value.replace(/&(?:amp|quot|#x27|#39|lt|gt);/g, (entity) => ({
    "&amp;": "&", "&quot;": '"', "&#x27;": "'", "&#39;": "'", "&lt;": "<", "&gt;": ">",
  }[entity]));
}

async function request(url) {
  const response = await handler(new Request(new URL(url, "http://localhost")));
  return { html: await response.text(), status: response.status, headers: response.headers };
}

async function render(url) {
  const { html, status } = await request(url);
  assert.equal(status, 200, url);

  const head = html.match(/<head>(.*?)<\/head>/s)[1];
  const meta = new Map();
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/g)) {
    const attrs = Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)]
      .map(([, key, value]) => [key, decode(value)]));
    const key = attrs.property || attrs.name;
    if (!key) continue;
    assert(!meta.has(key), `Duplicate ${key} on ${url}`);
    meta.set(key, attrs.content);
  }
  return { html, head, meta };
}

function checkPreview({ head, meta }, pathname, type) {
  const url = `https://www.varunks.xyz${pathname}`;
  assert.equal(meta.get("og:url"), url);
  assert(head.includes(`<link rel="canonical" href="${url}"`));
  assert.equal(meta.get("og:type"), type);
  assert.equal(meta.get("twitter:card"), "summary_large_image");
  assert.equal(meta.get("twitter:title"), meta.get("og:title"));
  assert.equal(meta.get("description"), meta.get("og:description"));
  assert.equal(meta.get("twitter:description"), meta.get("og:description"));
  assert.equal(meta.get("twitter:image"), meta.get("og:image"));
  assert(meta.get("og:description"));
  assert(meta.get("og:image:alt"));
  assert(meta.get("twitter:image:alt"));

  const image = new URL(meta.get("og:image"));
  assert.equal(image.origin, "https://www.varunks.xyz");
  assert.match(image.pathname, /\.(png|jpe?g)$/i);
  assert(fs.existsSync(path.join(__dirname, "../public", image.pathname)), image.href);
}

for (const file of fs.readdirSync(path.join(__dirname, "../app/routes/posts"))) {
  if (!file.endsWith(".mdx")) continue;
  const pathname = `/posts/${file.replace(/\.mdx$/, "")}`;
  test(`${pathname} has its own preview in the initial HTML`, async () => {
    const page = await render(pathname);
    checkPreview(page, pathname, "article");
    const heading = decode(page.html.match(/<h1\b[^>]*>(.*?)<\/h1>/s)[1].replace(/<[^>]+>/g, ""));
    assert.equal(page.meta.get("og:title"), heading);
    assert.notEqual(page.meta.get("og:description"), "A blog about the stuff I find interesting");
    const title = decode(page.head.match(/<title>(.*?)<\/title>/s)[1]);
    assert.equal(title, heading);
  });
}

test("/ has a website preview", async () => {
  const page = await render("/");
  checkPreview(page, "/", "website");
  assert.equal(page.meta.get("og:title"), "A blog by Varun KS");
});

for (const pathname of ["/posts", "/posts/", "/posts?utm_source=shared"]) {
  test(`${pathname} permanently redirects to the canonical blog list`, async () => {
    const response = await request(pathname);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get("location"), "/");
  });
}

test("the homepage lists every post and the Blog link points home", async () => {
  const { html } = await render("/");
  assert.match(html, /<a[^>]*href="\/"[^>]*>Blog<\/a>/);
  assert(!html.includes('href="/posts"'));
  for (const file of fs.readdirSync(path.join(__dirname, "../app/routes/posts"))) {
    if (file.endsWith(".mdx")) {
      assert(html.includes(`href="/posts/${file.replace(/\.mdx$/, "")}"`), file);
    }
  }
});

test("tracking parameters and trailing slashes use the clean canonical URL", async () => {
  const pathname = "/posts/dont-toss-that-thin-soap-sliver";
  checkPreview(await render(`${pathname}/?utm_source=shared`), pathname, "article");
});

test("fallback and soap previews are 1200 by 630 PNGs", () => {
  for (const image of ["blog.png", "soap-bar-wear.png"]) {
    const buffer = fs.readFileSync(path.join(__dirname, "../public/social", image));
    assert.equal(buffer.toString("ascii", 1, 4), "PNG");
    assert.equal(buffer.readUInt32BE(16), 1200);
    assert.equal(buffer.readUInt32BE(20), 630);
  }
});

for (const suffix of ["", "/book", "/lotus", "/rings", "/stars"]) {
  const route = "/engagement" + suffix;
  test(route + " serves a complete invitation without JavaScript", async () => {
    const { html, status } = await request(route);
    assert.equal(status, 200);
    assert.match(html, /<main class="garden [a-z]+-design" lang="kn">/);
    assert.match(html, /src="\/moonlit-garden\/card.webp"/);
    assert.match(html, /href="https:\/\/www.google.com\/maps\/place\/Vismay\+Party\+Hall/);
    assert.match(html, /href="\/moonlit-garden\/engagement.ics"/);
    assert.match(html, /ಮಧ್ಯಾಹ್ನ 12/);
    assert.ok(html.includes('href="https://www.varunks.xyz' + route + '"'));
    assert.doesNotMatch(html, /<header\b/);
  });
}

test("calendar uses noon in Bengaluru and the map from the revised card", () => {
  const raw = fs.readFileSync(path.join(__dirname, "../public/moonlit-garden/engagement.ics"), "utf8");
  assert.ok(raw.endsWith("END:VCALENDAR\r\n"));
  for (const line of raw.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75);
  const event = raw.replace(/\r\n /g, "");
  assert.match(event, /DTSTART:20270215T063000Z/);
  assert.match(event, /Vismay\+Party\+Hall.*0x7e007d939535ce82/);
});
