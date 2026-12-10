// Motor próprio editorial do AutoPosts: gera páginas SVG limpas e bem diagramadas
// por tipo de slide (capa, conteúdo, fechamento/CTA) no tamanho pedido.

function esc(s) {
  return String(s == null ? "" : s)
    .split("&").join("&amp;")
    .split("<").join("&lt;")
    .split(">").join("&gt;")
    .split('"').join("&quot;");
}

function wrap(text, maxChars) {
  const paragraphs = String(text || "").split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length > maxChars && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = (cur + " " + w).trim();
      }
      while (cur.length > maxChars) {
        lines.push(cur.slice(0, maxChars));
        cur = cur.slice(maxChars);
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

const PALETTES = {
  teal: {
    coverBg: "#0F766E",
    coverAccent: "#2DD4BF",
    coverInk: "#FFFFFF",
    coverMuted: "#CCFBF1",
    pageBg: "#F1F5F4",
    cardBg: "#FFFFFF",
    border: "#CBD5E1",
    accent: "#0F766E",
    soft: "#E6F4F1",
    ink: "#0F172A",
    muted: "#334155",
  },
  slate: {
    coverBg: "#0F172A",
    coverAccent: "#38BDF8",
    coverInk: "#F8FAFC",
    coverMuted: "#CBD5E1",
    pageBg: "#F1F5F9",
    cardBg: "#FFFFFF",
    border: "#CBD5E1",
    accent: "#0284C7",
    soft: "#E0F2FE",
    ink: "#0F172A",
    muted: "#334155",
  },
  warm: {
    coverBg: "#134E4A",
    coverAccent: "#F59E0B",
    coverInk: "#FFFBEB",
    coverMuted: "#D1FAE5",
    pageBg: "#F5F3EE",
    cardBg: "#FFFFFF",
    border: "#D6D3D1",
    accent: "#0F766E",
    soft: "#FEF3C7",
    ink: "#1C1917",
    muted: "#44403C",
  },
};

function pickPalette(structure) {
  const hint = String((structure && (structure.palette || structure.style || structure.title)) || "").toLowerCase();
  if (/azul|blue|sky|slate|tech/.test(hint)) return PALETTES.slate;
  if (/warm|ouro|amber|bege|creme/.test(hint)) return PALETTES.warm;
  return PALETTES.teal;
}

function slideSvg(slide, i, total, W, H, deckTitle, pal) {
  const p = pal || PALETTES.teal;
  const portrait = H >= W;
  const isCover = i === 0;
  const isLast = total > 1 && i === total - 1;
  const pad = Math.round(W * 0.085);
  const contentW = W - pad * 2;
  const numLabel = String(slide.n || i + 1).padStart(2, "0");
  const totalLabel = String(total).padStart(2, "0");

  if (isCover) {
    const titleSize = Math.round(W * (portrait ? 0.068 : 0.052));
    const subSize = Math.round(W * (portrait ? 0.034 : 0.028));
    const titleLines = wrap(slide.title || deckTitle || "Carrossel Científico", portrait ? 17 : 28).slice(0, 4);
    const bodyLines = wrap(slide.text || "", portrait ? 30 : 48).slice(0, 5);
    const titleStart = Math.round(H * 0.30);
    const titleTspans = titleLines
      .map((l, idx) => `<tspan x="${pad}" dy="${idx === 0 ? "0" : "1.18em"}">${esc(l)}</tspan>`)
      .join("");
    const bodyStart = titleStart + Math.max(1, titleLines.length) * titleSize * 1.24 + Math.round(H * 0.05);
    const bodyTspans = bodyLines
      .map((l, idx) => `<tspan x="${pad}" dy="${idx === 0 ? "0" : "1.45em"}">${esc(l)}</tspan>`)
      .join("");

    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<rect width="${W}" height="${H}" fill="${p.coverBg}"/>` +
      `<circle cx="${Math.round(W * 0.92)}" cy="${Math.round(H * 0.12)}" r="${Math.round(W * 0.24)}" fill="${p.coverAccent}" opacity="0.14"/>` +
      `<circle cx="${Math.round(W * 0.08)}" cy="${Math.round(H * 0.88)}" r="${Math.round(W * 0.18)}" fill="${p.coverAccent}" opacity="0.10"/>` +
      `<rect x="${pad}" y="${Math.round(H * 0.11)}" width="${Math.round(W * 0.14)}" height="6" rx="3" fill="${p.coverAccent}"/>` +
      `<text x="${pad}" y="${Math.round(H * 0.17)}" font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(W * 0.024)}" font-weight="bold" letter-spacing="2" fill="${p.coverMuted}">ODONTOLOGIA BASEADA EM EVIDÊNCIA</text>` +
      `<text x="${pad}" y="${titleStart}" font-family="Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="bold" fill="${p.coverInk}">${titleTspans}</text>` +
      (bodyLines.length
        ? `<text x="${pad}" y="${bodyStart}" font-family="Arial, Helvetica, sans-serif" font-size="${subSize}" fill="${p.coverMuted}">${bodyTspans}</text>`
        : "") +
      `<line x1="${pad}" y1="${Math.round(H * 0.87)}" x2="${W - pad}" y2="${Math.round(H * 0.87)}" stroke="${p.coverAccent}" stroke-opacity="0.35" stroke-width="2"/>` +
      `<text x="${pad}" y="${Math.round(H * 0.915)}" font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(W * 0.025)}" font-weight="bold" fill="${p.coverInk}">AutoPosts</text>` +
      `<text x="${W - pad}" y="${Math.round(H * 0.915)}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(W * 0.025)}" font-weight="bold" fill="${p.coverAccent}">${total > 1 ? "Deslize →" : `${numLabel} / ${totalLabel}`}</text>` +
      `</svg>`
    );
  }

  const cardTop = Math.round(H * 0.08);
  const cardH = Math.round(H * 0.80);
  const innerPad = Math.round(W * 0.07);
  const x = pad + innerPad;
  const titleSize = Math.round(W * (portrait ? 0.052 : 0.042));
  const bodySize = Math.round(W * (portrait ? 0.034 : 0.027));
  const titleLines = wrap(slide.title || (isLast ? "Resumo & Próximo Passo" : `Ponto ${numLabel}`), portrait ? 19 : 30).slice(0, 4);
  const bodyLines = wrap(slide.text || "", portrait ? 29 : 46).slice(0, 12);

  const badgeY = cardTop + Math.round(H * 0.07);
  const titleStart = badgeY + Math.round(H * 0.085);
  const titleTspans = titleLines
    .map((l, idx) => `<tspan x="${x}" dy="${idx === 0 ? "0" : "1.2em"}">${esc(l)}</tspan>`)
    .join("");
  const dividerY = titleStart + Math.max(1, titleLines.length) * titleSize * 1.24 + Math.round(H * 0.025);
  const bodyStart = dividerY + Math.round(H * 0.055);
  const bodyTspans = bodyLines
    .map((l, idx) => `<tspan x="${x}" dy="${idx === 0 ? "0" : "1.48em"}">${esc(l)}</tspan>`)
    .join("");

  const bgColor = isLast ? p.coverBg : p.pageBg;
  const cardFill = p.cardBg;
  const footerInk = isLast ? p.coverInk : p.accent;
  const footerMuted = isLast ? p.coverMuted : p.muted;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${bgColor}"/>` +
    `<rect x="${pad}" y="${cardTop}" width="${contentW}" height="${cardH}" rx="28" fill="${cardFill}" stroke="${isLast ? "none" : p.border}" stroke-width="2"/>` +
    `<rect x="${x}" y="${badgeY - Math.round(W * 0.036)}" width="${Math.round(W * 0.13)}" height="${Math.round(W * 0.052)}" rx="12" fill="${p.soft}"/>` +
    `<text x="${x + Math.round(W * 0.065)}" y="${badgeY}" text-anchor="middle" font-family="monospace" font-size="${Math.round(W * 0.024)}" font-weight="bold" fill="${p.accent}">${isLast ? "CTA" : numLabel}</text>` +
    `<text x="${W - pad - innerPad}" y="${badgeY}" text-anchor="end" font-family="monospace" font-size="${Math.round(W * 0.024)}" fill="${p.muted}">${numLabel} / ${totalLabel}</text>` +
    `<text x="${x}" y="${titleStart}" font-family="Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="bold" fill="${p.ink}">${titleTspans}</text>` +
    `<rect x="${x}" y="${dividerY}" width="${Math.round(W * 0.14)}" height="5" rx="2.5" fill="${p.accent}"/>` +
    `<text x="${x}" y="${bodyStart}" font-family="Arial, Helvetica, sans-serif" font-size="${bodySize}" fill="${p.muted}">${bodyTspans}</text>` +
    `<text x="${pad}" y="${Math.round(H * 0.935)}" font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(W * 0.024)}" font-weight="bold" fill="${footerInk}">AutoPosts</text>` +
    `<text x="${W - pad}" y="${Math.round(H * 0.935)}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(W * 0.023)}" fill="${footerMuted}">${esc(String(deckTitle || "").slice(0, 32))}</text>` +
    `</svg>`
  );
}

function renderSlides(structure, width, height) {
  const W = Math.min(2160, Math.max(270, parseInt(width, 10) || 1080));
  const H = Math.min(3840, Math.max(270, parseInt(height, 10) || 1350));
  const pal = pickPalette(structure);
  const slides = (structure && Array.isArray(structure.slides) && structure.slides.length)
    ? structure.slides
    : [{ n: 1, title: (structure && structure.title) || "Carrossel", text: "" }];
  return slides.map((s, i) => slideSvg(s || {}, i, slides.length, W, H, structure && structure.title, pal));
}

module.exports = { renderSlides, slideSvg, wrap, esc };
