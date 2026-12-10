// Proxy do Canva Connect API. Ações: create, autofill, export, export_status, download, me.
const BASE = "https://api.canva.com/rest/v1";

function canvaHeaders(token) {
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

async function canva(token, path, init = {}) {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { ...canvaHeaders(token), ...(init.headers || {}) } });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    const e = new Error(`Canva ${res.status}: ${(data && (data.message || data.error)) || text.slice(0, 200)}`);
    e.status = res.status;
    throw e;
  }
  return data;
}

async function waitExport(token, jobId, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const job = await canva(token, `/exports/${jobId}`);
    if (job.job.status === "success") return job.job;
    if (job.job.status === "failed") throw new Error("Exportação falhou no Canva");
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("Tempo esgotado aguardando exportação");
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Canva-Token");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST apenas" });
  const token = req.headers["x-canva-token"] || process.env.CANVA_ACCESS_TOKEN;
  if (!token) return res.status(400).json({ error: "Conecte o Canva nas configurações (token de acesso)." });
  try {
    const { action } = req.body || {};
    if (action === "me") {
      const u = await canva(token, "/users/me");
      return res.status(200).json({ user: u.user });
    }
    if (action === "create") {
      const { title = "Carrossel", width = 1080, height = 1350, pageCount = 1 } = req.body;
      const d = await canva(token, "/designs", {
        method: "POST",
        body: JSON.stringify({ title, design: { width, height, page_count: Math.min(pageCount, 30) } }),
      });
      return res.status(200).json({ design: d.design });
    }
    if (action === "autofill") {
      const { brandTemplateId, data, title } = req.body;
      const r = await canva(token, "/autofill", {
        method: "POST",
        body: JSON.stringify({ brand_template_id: brandTemplateId, data, title }),
      });
      return res.status(200).json({ job: r.job });
    }
    if (action === "export") {
      const { designId, format = "png", pages } = req.body;
      const body = { design_id: designId, format: format === "jpg" ? "jpg" : format === "pdf" ? "pdf" : "png" };
      if (format !== "pdf" && Array.isArray(pages) && pages.length) body.pages = pages;
      const e = await canva(token, "/exports", { method: "POST", body: JSON.stringify(body) });
      const done = await waitExport(token, e.job.id);
      return res.status(200).json({ urls: (done.targets || []).map((t) => t.url) });
    }
    if (action === "download") {
      const { url } = req.body;
      if (!/^https:\/\/export\.canva\.com\//.test(url || "")) return res.status(400).json({ error: "URL inválida" });
      const r = await fetch(url);
      if (!r.ok) return res.status(502).json({ error: `Falha ao baixar (${r.status})` });
      const buf = Buffer.from(await r.arrayBuffer());
      res.setHeader("Content-Type", r.headers.get("content-type") || "application/octet-stream");
      res.setHeader("Access-Control-Expose-Headers", "Content-Type");
      return res.status(200).send(buf);
    }
    return res.status(400).json({ error: "Ação desconhecida" });
  } catch (err) {
    res.status(err.status || 502).json({ error: String(err.message || err) });
  }
};
