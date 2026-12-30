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

function checkLamps(main, garden) {
  assert.doesNotMatch(main, /temple-lamps|temple-diya|floating-lamps|shivalinga\.svg|class="sanctum"/);
  assert.match(main, /class="step-lamps"/);
  if (garden === "blue") {
    assert.equal((main.match(/class="diya"/g) || []).length, 2);
    assert.doesNotMatch(main, /shivalinga/);
  } else {
    assert(main.includes(`src="/moonlit-garden/shivalinga-${garden}.webp"`));
    // Alternate treads from the water's edge, in the original artwork pixels.
    const positions = garden === "day" ? {
      wide: [705, 726, 751, 777, 807, 844, 882, 926],
      portrait: [1152, 1175, 1209, 1250, 1301, 1366, 1429, 1503, 1590, 1693, 1802],
    } : {
      wide: [692, 704, 728, 752, 777, 808, 844, 885, 926],
      portrait: [1150, 1175, 1208, 1250, 1302, 1361, 1426, 1502, 1588, 1693, 1803],
    };
    const crops = main.split('<div class="step-lamps" data-crop="').slice(1);
    assert.equal(crops.length, 2);
    for (const crop of crops) {
      const name = crop.split('"')[0];
      const rows = crop.split('<div class="tread"').slice(1);
      const height = name === "portrait" ? 1870 : 941;
      const levels = rows.map(row => Math.round(Number(row.match(/top:([\d.]+)%/)[1]) * height / 100));
      assert.deepEqual(levels, positions[name]);
      rows.forEach((row, i) => {
        assert.equal(row.includes("data-below-water"), levels[i] >= 1440);
        assert.equal((row.match(/class="diya"/g) || []).length, 2);
      });
    }
  }
}

test("the garden has separate lamp and flame layers and both shrine renders", () => {
  for (const file of ["diya.svg", "flame.svg", "shivalinga-day.webp", "shivalinga-night.webp"]) {
    assert(fs.existsSync(path.join(__dirname, "../public/moonlit-garden", file)), file);
  }
});

for (const [pathname, expected] of [
  ["/engagement", "blue"],
  ["/engagement/green", "auto"],
  ["/engagement/day", "day"],
  ["/engagement/night", "night"],
]) {
  test(`${pathname} has its own preview, Kannada invitation and single venue link`, async () => {
    const { html, head, meta } = await render(pathname);
    const main = html.match(/<main.*?<\/main>/s)[0];
    const url = `https://www.varunks.xyz${pathname}`;
    assert.equal(meta.get("og:url"), url);
    assert(head.includes(`<link rel="canonical" href="${url}"`));
    const garden = main.match(/data-garden="(\w+)"/)[1];
    if (expected === "auto") assert.match(garden, /^(day|night)$/);
    else assert.equal(garden, expected);
    for (const crop of ["steps", "lake", "card"]) {
      const asset = `/moonlit-garden/${garden}-${crop}.webp`;
      assert(fs.existsSync(path.join(__dirname, "../public", asset)), asset);
      if (crop === "card") assert.equal(meta.get("og:image"), `https://www.varunks.xyz${asset}?v=13`);
      else assert(main.includes(asset), asset);
    }
    assert.equal(meta.get("twitter:image"), meta.get("og:image"));
    assert.match(main, /lang="kn"/);
    assert.match(main, /ವರುಣ್ ಮತ್ತು ಸುಷ್ಮಾ/);
    assert.doesNotMatch(html, /ಕೆ\.|ಎಸ್\./);
    assert.match(main, /15 ಫೆಬ್ರವರಿ 2027 • ಮಧ್ಯಾಹ್ನ 12 ಗಂಟೆಗೆ/);
    assert.match(main, /ವಿಸ್ಮಯ ಪಾರ್ಟಿ ಹಾಲ್, ವಿಜಯನಗರ, ಬೆಂಗಳೂರು/);
    assert.equal((main.match(/<a /g) || []).length, 1);
    assert.match(main, /href="https:\/\/www.google.com\/maps\/place\/Vismay\+Party\+Hall.*?0x7e007d939535ce82"/);
    assert.doesNotMatch(main, /<button|\.ics|map-qr|<nav|glimmers/);
    assert.match(main, /class="garden-motion"/);
    checkLamps(main, garden);
    const fireflies = main.match(/<i class="firefly"[^>]*>/g) || [];
    assert.equal(fireflies.length > 0, garden !== "day");
    if (fireflies.length) {
      const delays = fireflies.map(light => light.match(/animation-delay:([^;]+)/)?.[1]);
      assert(new Set(delays).size > 1, "Fireflies have staggered flight and glow timings");
    }
    assert.doesNotMatch(html, /<header\b/);
    const letters = fs.readFileSync(path.join(__dirname, "../public/moonlit-garden/letters.svg"), "utf8");
    const ids = [...main.matchAll(/letters\.svg#([\w-]+)/g)].map(match => match[1]);
    assert.deepEqual(ids.filter(id => /^(varun|sushma)-/.test(id)), [
      "varun-0", "varun-1", "varun-2", "sushma-0", "sushma-1",
    ]);
    for (const id of ids) assert.ok(letters.includes('id="' + id + '"'), id);
  });

  for (const lang of ["en", "kn"]) {
    test(`${pathname}?lang=${lang} localizes the invitation and share preview`, async () => {
      const { html, head, meta } = await render(`${pathname}?utm_source=shared&lang=${lang}`);
      const main = html.match(/<main.*?<\/main>/s)[0];
      const garden = main.match(/data-garden="(\w+)"/)[1];
      if (expected === "auto") assert.match(garden, /^(day|night)$/);
      else assert.equal(garden, expected);
      const url = `https://www.varunks.xyz${pathname}?lang=${lang}`;
      assert.equal(meta.get("og:url"), url);
      assert(head.includes(`<link rel="canonical" href="${url}"`));
      assert(html.includes(`<html lang="${lang}"`));
      assert(main.includes(`lang="${lang}"`));
      const card = `/moonlit-garden/${garden}-card${lang === "en" ? "-en" : ""}.webp`;
      assert(fs.existsSync(path.join(__dirname, "../public", card)), card);
      assert.equal(meta.get("og:image"), `https://www.varunks.xyz${card}?v=13`);
      assert.equal(meta.get("twitter:image"), meta.get("og:image"));
      assert.equal(meta.get("twitter:title"), meta.get("og:title"));
      checkLamps(main, garden);
      assert.equal((main.match(/<a /g) || []).length, 1);
      assert.match(main, /href="https:\/\/www.google.com\/maps\/place\/Vismay\+Party\+Hall.*?0x7e007d939535ce82"/);
      if (lang === "en") {
        assert.match(meta.get("og:title"), /Varun and Sushma/);
        assert.match(meta.get("description"), /15 February 2027 • 12 noon • Vismay Party Hall, Vijayanagar, Bengaluru/);
        assert.doesNotMatch(main, /[\u0C80-\u0CFF]|letters\.svg/);
        const lettering = main.match(/<section class="inscription">.*?(<svg.*?<\/svg>)/s)[1].replace(/<[^>]+>/g, "");
        assert.match(lettering, /Varun.*Sushma.*15 February 2027 • 12 noon/);
        assert.match(main, /aria-label="Vismay Party Hall, Vijayanagar, Bengaluru — View on Google Maps"/);
      } else {
        assert.match(meta.get("og:title"), /ವರುಣ್ ಮತ್ತು ಸುಷ್ಮಾ/);
        assert.match(main, /letters\.svg#sushma-1/);
        assert.match(main, /ನಕ್ಷೆಯಲ್ಲಿ ನೋಡಿ/);
        assert.doesNotMatch(main, /ENGAGEMENT INVITATION/);
      }
    });
  }
}

test("unknown languages keep the original Kannada invitation and URL", async () => {
  const { html, meta } = await render("/engagement/green?lang=other");
  assert.match(html, /<html lang="kn"/);
  assert.match(html, /letters\.svg#varun-0/);
  assert.equal(meta.get("og:url"), "https://www.varunks.xyz/engagement/green");
});

test("the green garden follows Bengaluru time and its share card matches", async (t) => {
  let now;
  t.mock.method(Date, "now", () => now);
  for (const [time, garden] of [
    ["05:59", "night"],
    ["06:00", "day"],
    ["17:59", "day"],
    ["18:00", "night"],
  ]) {
    now = Date.parse(`2027-02-15T${time}:00+05:30`);
    const { html, meta } = await render("/engagement/green");
    assert.ok(html.includes(`data-garden="${garden}"`), time);
    assert.ok(new URL(meta.get("og:image")).pathname.endsWith(`/${garden}-card.webp`), time);
  }
});

test("previous invitation previews open the two-screen design", async () => {
  for (const design of ["book", "lotus", "rings", "stars"]) {
    const response = await request("/engagement/" + design);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/engagement");
    for (const lang of ["en", "kn"]) {
      const localized = await request(`/engagement/${design}?lang=${lang}&utm_source=shared`);
      assert.equal(localized.headers.get("location"), `/engagement?lang=${lang}`);
    }
  }
  assert.equal((await request("/engagement/unknown")).status, 404);
});
