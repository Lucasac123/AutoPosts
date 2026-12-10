// Motor próprio do AutoPosts (plano B): estrutura -> páginas SVG no tamanho
// pedido, prontas para preview no app e conversão PNG/JPG/PDF no navegador.
// Sem dependências: roda em qualquer função serverless, sem Canva conectado.
function esc(s) {
  return String(s == null ? "" : s)
    .split("&").join("&amp;")
    .split("<").join("&lt;")
    .split(">").join("&gt;")
    .split('"').join("&quot;");
}
function wrap(text, maxChars) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; }
    else cur = (cur + " " + w).trim();
    while (cur.length > maxChars) { lines.push(cur.slice(0, maxChars)); cur = cur.slice(maxChars); }
  }
  if (cur) lines.push(cur);
  return lines;
}
function slideSvg(slide, i, total, W, H, deckTitle) {
  const portrait = H >= W;
  const pad = Math.round(W * 0.08);
  const titleSize = Math.round(W * 0.062);
  const bodySize = Math.round(W * 0.038);
  const titleLines = wrap(slide.title || deckTitle || "Carrossel", portrait ? 20 : 34).slice(0, 4);
  const bodyLines = wrap(slide.text || "", portrait ? 42 : 68).slice(0, 14);
  const eyebrow = slide.n && total > 1 ? ("SLIDE " + slide.n + " / " + total) : "AUTOPOSTS";
  let y = Math.round(H * 0.16);
  const titleTspans = titleLines.map((l) => '<tspan x="' + pad + '" dy="1.18em">' + esc(l) + "</tspan>").join("");
  const bodyStart = y + titleLines.length * titleSize * 1.25 + H * 0.045;
  const bodyTspans = bodyLines.map((l) => '<tspan x="' + pad + '" dy="1.45em">' + esc(l) + "</tspan>").join("");
  const visual = slide.visual ? esc(String(slide.visual).slice(0, 90)) : "";
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">' +
    "<defs>" +
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#0f766e"/><stop offset="55%" stop-color="#14b8a6"/><stop offset="100%" stop-color="#6366f1"/>' +
    "</linearGradient>" +
    '<linearGradient id="card" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.97"/><stop offset="100%" stop-color="#ecfdf5" stop-opacity="0.97"/>' +
    "</linearGradient></defs>" +
    '<rect width="' + W + '" height="' + H + '" fill="url(#bg)"/>' +
    '<circle cx="' + (W * 0.88) + '" cy="' + (H * 0.10) + '" r="' + (W * 0.16) + '" fill="#ffffff" opacity="0.14"/>' +
    '<circle cx="' + (W * 0.06) + '" cy="' + (H * 0.90) + '" r="' + (W * 0.13) + '" fill="#ffffff" opacity="0.10"/>' +
    '<rect x="' + pad + '" y="' + (H * 0.09) + '" width="' + (W - pad * 2) + '" height="' + (H * 0.78) + '" rx="28" fill="url(#card)"/>' +
    '<text x="' + pad + '" y="' + (H * 0.125) + '" font-family="Arial, Helvetica, sans-serif" font-size="' + Math.round(W * 0.026) + '" font-weight="bold" letter-spacing="3" fill="#0f766e">' + esc(eyebrow) + "</text>" +
    '<text x="' + pad + '" y="' + y + '" font-family="Arial, Helvetica, sans-serif" font-size="' + titleSize + '" font-weight="bold" fill="#0f172a">' + titleTspans + "</text>" +
    '<rect x="' + pad + '" y="' + (bodyStart - bodySize * 1.1) + '" width="' + Math.round(W * 0.12) + '" height="' + Math.max(4, Math.round(bodySize * 0.22)) + '" rx="4" fill="#14b8a6"/>' +
    '<text x="' + pad + '" y="' + bodyStart + '" font-family="Arial, Helvetica, sans-serif" font-size="' + bodySize + '" fill="#334155">' + bodyTspans + "</text>" +
    (visual ? '<text x="' + pad + '" y="' + (H * 0.80) + '" font-family="Arial, Helvetica, sans-serif" font-size="' + Math.round(W * 0.024) + '" fill="#64748b">' + visual + "</text>" : "") +
    '<text x="' + pad + '" y="' + (H * 0.925) + '" font-family="Arial, Helvetica, sans-serif" font-size="' + Math.round(W * 0.024) + '" fill="#0f766e" font-weight="bold">AutoPosts</text>' +
    '<text x="' + (W - pad) + '" y="' + (H * 0.925) + '" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="' + Math.round(W * 0.024) + '" fill="#64748b">' + (i + 1) + " / " + total + "</text>" +
    "</svg>"
  );
}
function renderSlides(structure, width, height) {
  const W = Math.min(2160, Math.max(270, parseInt(width, 10) || 1080));
  const H = Math.min(3840, Math.max(270, parseInt(height, 10) || 1350));
  const slides = (structure && Array.isArray(structure.slides) && structure.slides.length)
    ? structure.slides
    : [{ n: 1, title: (structure && structure.title) || "Carrossel", text: "" }];
  return slides.map((s, i) => slideSvg(s || {}, i, slides.length, W, H, structure && structure.title));
}
module.exports = { renderSlides, slideSvg, wrap, esc };
