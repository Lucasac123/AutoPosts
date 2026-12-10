const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("./server");
const { renderSlides, wrap, esc } = require("./api/_lib/slidesvg");
const { buildCandidates } = require("./api/_lib/models");

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("slidesvg escapes XML entities and wraps lines accurately", () => {
  assert.equal(esc(`<a & "b">`), "&lt;a &amp; &quot;b&quot;&gt;");
  assert.deepEqual(wrap("one two three four", 9), ["one two", "three", "four"]);
  const slides = renderSlides(
    { title: "Halitose", slides: [{ n: 1, title: "Capa", text: "Conteúdo <seguro>", visual: "Ícone" }] },
    1080,
    1350
  );
  assert.equal(slides.length, 1);
  assert.match(slides[0], /width="1080" height="1350"/);
  assert.match(slides[0], /Conteúdo &lt;seguro&gt;/);
});

test("models.buildCandidates orders providers and adds deep reasoning models", () => {
  const list = buildCandidates({ openrouter: "k1", gemini: "k2" }, "profundo");
  assert.equal(list[0].provider, "openrouter");
  assert.equal(list[0].model, "deepseek/deepseek-r1:free");
  assert.ok(list.some((c) => c.provider === "gemini"));
});

test("static frontend assets are served and sensitive server files are blocked", async () => {
  const indexRes = await fetch(`${baseUrl}/`);
  assert.equal(indexRes.status, 200);
  const html = await indexRes.text();
  assert.match(html, /<title>AutoPosts<\/title>/);

  const appJsRes = await fetch(`${baseUrl}/app.js`);
  assert.equal(appJsRes.status, 200);

  const iconRes = await fetch(`${baseUrl}/icons/icon-192.png`);
  assert.equal(iconRes.status, 200);

  const serverJsRes = await fetch(`${baseUrl}/server.js`);
  assert.equal(serverJsRes.status, 404);

  const pkgRes = await fetch(`${baseUrl}/package.json`);
  assert.equal(pkgRes.status, 404);
});

test("POST /api/render generates SVG slides and validates input", async () => {
  const badRes = await fetch(`${baseUrl}/api/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(badRes.status, 400);

  const okRes = await fetch(`${baseUrl}/api/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      width: 1080,
      height: 1080,
      structure: {
        title: "Teste",
        slides: [
          { n: 1, title: "Slide 1", text: "Texto 1" },
          { n: 2, title: "Slide 2", text: "Texto 2" },
        ],
      },
    }),
  });
  assert.equal(okRes.status, 200);
  const data = await okRes.json();
  assert.equal(data.engine, "autoposts");
  assert.equal(data.slides.length, 2);
  assert.equal(data.width, 1080);
  assert.equal(data.height, 1080);
});

test("API validation errors return structured JSON for chat, canva, jobs, search, extract-pdf", async () => {
  const chatRes = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }),
  });
  assert.equal(chatRes.status, 400);
  const chatData = await chatRes.json();
  assert.match(chatData.error, /chave/i);

  const canvaRes = await fetch(`${baseUrl}/api/canva`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "me" }),
  });
  assert.equal(canvaRes.status, 400);

  const jobsMissing = await fetch(`${baseUrl}/api/jobs`);
  assert.equal(jobsMissing.status, 400);

  const jobsLost = await fetch(`${baseUrl}/api/jobs?id=nonexistent-id`);
  assert.equal(jobsLost.status, 404);
  assert.equal((await jobsLost.json()).status, "lost");

  const searchMissing = await fetch(`${baseUrl}/api/search`);
  assert.equal(searchMissing.status, 400);

  const pdfMissing = await fetch(`${baseUrl}/api/extract-pdf`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(pdfMissing.status, 400);
});
