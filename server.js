const express = require("express");
const path = require("path");

const chatHandler = require("./api/chat");
const canvaHandler = require("./api/canva");
const extractPdfHandler = require("./api/extract-pdf");
const jobsHandler = require("./api/jobs");
const renderHandler = require("./api/render");
const searchHandler = require("./api/search");

const PUBLIC_FILES = new Set([
  "/index.html",
  "/styles.css",
  "/app.js",
  "/auth.js",
  "/firebase-config.js",
  "/firebase-applet-config.json",
  "/manifest.json",
  "/sw.js",
  "/lib/chat-logic.js",
  "/lib/pdf-builder.js",
]);

function createApp() {
  const app = express();

  app.use(express.json({ limit: "20mb" }));
  app.use(express.urlencoded({ extended: true, limit: "20mb" }));

  const routes = [
    ["/api/chat", chatHandler],
    ["/api/canva", canvaHandler],
    ["/api/extract-pdf", extractPdfHandler],
    ["/api/jobs", jobsHandler],
    ["/api/render", renderHandler],
    ["/api/search", searchHandler],
  ];

  for (const [route, handler] of routes) {
    app.all(route, async (req, res, next) => {
      try {
        await handler(req, res);
      } catch (err) {
        next(err);
      }
    });
  }

  app.use("/icons", express.static(path.join(__dirname, "icons")));

  app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
  });

  app.get(/^\/(?:[^/]+|lib\/[^/]+)$/, (req, res, next) => {
    if (PUBLIC_FILES.has(req.path)) {
      return res.sendFile(path.join(__dirname, req.path.slice(1)));
    }
    return next();
  });

  app.use((err, req, res, _next) => {
    if (err && err.type === "entity.too.large") {
      return res.status(413).json({ error: "Arquivo ou requisição muito grande (máx. 20 MB)." });
    }
    console.error("[server error]", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Erro interno no servidor." });
    }
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = "0.0.0.0";
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`AutoPosts listening on http://${host}:${port}`);
  });
}

module.exports = { createApp };
