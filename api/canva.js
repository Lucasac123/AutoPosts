// Proxy do Canva Connect API v1. Ações: me, create, autofill, export, download.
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

async function waitJob(token, path, label, tries = 40) {
  for (let i = 0; i < tries; i++) {
    const data = await canva(token, path);
    const job = data.job || data;
    if (job.status === "success") return job;
    if (job.status === "failed") {
      throw new Error((job.error && job.error.message) || `${label} falhou no Canva`);
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Tempo esgotado aguardando ${label.toLowerCase()} no Canva`);
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST apenas" });

  const token = process.env.CANVA_ACCESS_TOKEN;
  if (!token) return res.status(400).json({ error: "Canva não configurado nas variáveis de ambiente do servidor (CANVA_ACCESS_TOKEN)." });

  try {
    const { action } = req.body || {};
    if (action === "me") {
      const u = await canva(token, "/users/me");
      return res.status(200).json({ user: u.user || u });
    }
    if (action === "create") {
      const { title = "Carrossel", width = 1080, height = 1350 } = req.body;
      const d = await canva(token, "/designs", {
        method: "POST",
        body: JSON.stringify({
          design_type: { type: "custom", width: Number(width) || 1080, height: Number(height) || 1350 },
          title: String(title || "Carrossel").slice(0, 255),
        }),
      });
      return res.status(200).json({ design: d.design });
    }
    if (action === "autofill") {
      const { brandTemplateId, data, title } = req.body;
      if (!brandTemplateId) return res.status(400).json({ error: "Informe o brandTemplateId" });
      const created = await canva(token, "/autofills", {
        method: "POST",
        body: JSON.stringify({ brand_template_id: brandTemplateId, data, title }),
      });
      const job = await waitJob(token, `/autofills/${created.job.id}`, "Autopreenchimento");
      const design = job.result && job.result.design ? job.result.design : null;
      return res.status(200).json({ job, design });
    }
    if (action === "export") {
      const { designId, format = "png", pages } = req.body;
      if (!designId) return res.status(400).json({ error: "Falta designId para exportar" });
      const fmtObj = format === "jpg"
        ? { type: "jpg", quality: 92 }
        : format === "pdf"
          ? { type: "pdf" }
          : { type: "png" };
      const body = { design_id: designId, format: fmtObj };
      if (format !== "pdf" && Array.isArray(pages) && pages.length) body.pages = pages;
      const e = await canva(token, "/exports", { method: "POST", body: JSON.stringify(body) });
      const done = await waitJob(token, `/exports/${e.job.id}`, "Exportação");
      const urls = done.urls || (done.targets || []).map((t) => t.url);
      return res.status(200).json({ urls });
    }
    if (action === "download") {
      const { url } = req.body;
      if (!/^https:\/\/[a-z0-9.-]*canva\.com\//.test(url || "")) {
        return res.status(400).json({ error: "URL de exportação do Canva inválida" });
      }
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
