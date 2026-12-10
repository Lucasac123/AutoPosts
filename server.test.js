const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("./server");
const { renderSlides, wrap, esc } = require("./api/_lib/slidesvg");
const { buildCandidates, messagesFor } = require("./api/_lib/models");
const Logic = require("./lib/chat-logic");
const { buildPdfFromJpegs } = require("./lib/pdf-builder");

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

test("slidesvg escapes XML entities, wraps lines, and uses clean editorial layouts", () => {
  assert.equal(esc(`<a & "b">`), "&lt;a &amp; &quot;b&quot;&gt;");
  assert.deepEqual(wrap("one two three four", 9), ["one two", "three", "four"]);
  const slides = renderSlides(
    {
      title: "Halitose",
      slides: [
        { n: 1, title: "Capa", text: "Conteúdo <seguro>", visual: "Ícone secreto" },
        { n: 2, title: "Causas", text: "Saburra lingual", visual: "Não vazar" },
      ],
    },
    1080,
    1350
  );
  assert.equal(slides.length, 2);
  assert.match(slides[0], /width="1080" height="1350"/);
  assert.match(slides[0], /Conteúdo &lt;seguro&gt;/);
  assert.doesNotMatch(slides[0], /Ícone secreto/);
  assert.doesNotMatch(slides[1], /Não vazar/);
});

test("models.messagesFor normalizes assistant->model and merges consecutive turns for Gemini", () => {
  const out = messagesFor("gemini", "gemini-2.5-flash", [
    { role: "system", content: "System rule" },
    { role: "user", content: "Oi" },
    { role: "assistant", content: "Olá! Qual o tema?" },
    { role: "user", content: "Halitose" },
    { role: "user", content: [{ type: "text", text: "6 slides" }] },
  ]);
  assert.equal(out.systemInstruction.parts[0].text, "System rule");
  assert.equal(out.contents.length, 3);
  assert.equal(out.contents[0].role, "user");
  assert.equal(out.contents[1].role, "model");
  assert.equal(out.contents[2].role, "user");
  assert.equal(out.contents[2].parts.length, 2);
});

test("models.buildCandidates orders providers and adds deep reasoning models", () => {
  const list = buildCandidates({ openrouter: "k1", gemini: "k2" }, "profundo");
  assert.equal(list[0].provider, "openrouter");
  assert.equal(list[0].model, "deepseek/deepseek-r1:free");
  assert.ok(list.some((c) => c.provider === "gemini"));
});

test("chat-logic parses fenced JSON, directives, intents, and avatar requests safely", () => {
  const parsed = Logic.parseJsonLoose('```json\n{"title":"Post","slides":[{"n":1,"title":"A","text":"B"}]}\n```');
  assert.equal(parsed.title, "Post");

  const dir = Logic.extractDirectives("Aqui está o resumo.\nACTION: GENERATE\nAVATAR: robô azul");
  assert.equal(dir.triggerGenerate, true);
  assert.equal(dir.avatarDesc, "robô azul");
  assert.equal(dir.cleanText, "Aqui está o resumo.");

  assert.equal(Logic.classifyUserTurn("mude seu avatar para gato roxo", false), "avatar");
  assert.equal(Logic.classifyUserTurn("pode gerar o carrossel agora", false), "generate");
  assert.equal(Logic.classifyUserTurn("troque o texto do slide 2", true), "edit");
  assert.equal(Logic.classifyUserTurn("quais são as causas?", false), "chat");

  assert.equal(Logic.escapeHtml(`<script>alert("x")</script>`), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
});

test("pdf-builder generates valid multi-page PDF 1.4 binary", () => {
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
  const pdf = buildPdfFromJpegs([
    { width: 1080, height: 1350, jpegBytes: fakeJpeg },
    { width: 1080, height: 1350, jpegBytes: fakeJpeg },
  ]);
  const str = Buffer.from(pdf).toString("latin1");
  assert.ok(str.startsWith("%PDF-1.4"));
  assert.match(str, /\/Count 2/);
  assert.ok(str.trimEnd().endsWith("%%EOF"));
});

test("static frontend assets are served and sensitive server/rules files are blocked", async () => {
  const indexRes = await fetch(`${baseUrl}/`);
  assert.equal(indexRes.status, 200);
  const html = await indexRes.text();
  assert.match(html, /<title>AutoPosts<\/title>/);
  assert.doesNotMatch(html, /id="settingsModal"|id="btnSidebarSettings"|id="keyHintBtn"/);

  const logicRes = await fetch(`${baseUrl}/lib/chat-logic.js`);
  assert.equal(logicRes.status, 200);

  const fbRes = await fetch(`${baseUrl}/firebase-applet-config.json`);
  assert.equal(fbRes.status, 200);

  const rulesRes = await fetch(`${baseUrl}/firestore.rules`);
  assert.equal(rulesRes.status, 404);

  const serverJsRes = await fetch(`${baseUrl}/server.js`);
  assert.equal(serverJsRes.status, 404);

  const pkgRes = await fetch(`${baseUrl}/package.json`);
  assert.equal(pkgRes.status, 404);
});

test("API endpoints validate inputs, ignore client key headers, and expose safe env provider booleans", async () => {
  const statusRes = await fetch(`${baseUrl}/api/chat`);
  assert.equal(statusRes.status, 200);
  const statusData = await statusRes.json();
  assert.equal(typeof statusData.envProviders, "object");

  const chatRes = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Gemini-Key": "client-key-must-be-ignored",
      "X-OpenRouter-Key": "client-key-must-be-ignored",
    },
    body: JSON.stringify({ messages: [{ role: "user", content: "oi" }] }),
  });
  if (!statusData.envProviders.gemini && !statusData.envProviders.openrouter && !statusData.envProviders.mistral && !statusData.envProviders.groq) {
    assert.equal(chatRes.status, 400);
    const errBody = await chatRes.json();
    assert.match(errBody.error, /variáveis de ambiente/i);
  }

  const canvaRes = await fetch(`${baseUrl}/api/canva`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Canva-Token": "client-token-must-be-ignored",
    },
    body: JSON.stringify({ action: "me" }),
  });
  if (!statusData.envProviders.canva) {
    assert.equal(canvaRes.status, 400);
    const canvaErr = await canvaRes.json();
    assert.match(canvaErr.error, /CANVA_ACCESS_TOKEN/);
  }

  const renderRes = await fetch(`${baseUrl}/api/render`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      width: 1080,
      height: 1080,
      structure: { title: "Teste", slides: [{ n: 1, title: "S1", text: "T1" }] },
    }),
  });
  assert.equal(renderRes.status, 200);
  const renderData = await renderRes.json();
  assert.equal(renderData.slides.length, 1);
});
