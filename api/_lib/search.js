// Busca na web gratuita. Cadeia: instâncias SearXNG → Wikipedia API.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

function stripTags(s) {
  return s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}

async function searx(query) {
  const insts = ["https://searx.be", "https://searx.tiekoetter.com", "https://baresearch.org", "https://searxng.site"];
  for (const base of insts) {
    try {
      const res = await fetch(`${base}/search?q=${encodeURIComponent(query)}&format=json&language=pt-BR`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const j = JSON.parse(await res.text());
      const rs = (j.results || []).slice(0, 8).map((r) => ({ title: r.title, url: r.url, snippet: (r.content || "").slice(0, 300) }));
      if (rs.length) return rs;
    } catch { /* próxima instância */ }
  }
  return [];
}

async function wikipedia(query) {
  try {
    const headers = { "User-Agent": UA };
    const s = await fetch(`https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=5&format=json&origin=*`, { headers, signal: AbortSignal.timeout(8000) });
    if (!s.ok) return [];
    const sj = JSON.parse(await s.text());
    return (sj.query && sj.query.search || []).map((r) => ({
      title: r.title,
      url: `https://pt.wikipedia.org/wiki/${encodeURIComponent(r.title.replace(/ /g, "_"))}`,
      snippet: stripTags(r.snippet).slice(0, 300),
    }));
  } catch { return []; }
}

async function searchWeb(query) {
  const a = await searx(query);
  if (a.length) return a;
  return wikipedia(query);
}
module.exports = { searchWeb };
