(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.AutoPostsLogic = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function plainText(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function seedOf(s) {
    let h = 0;
    for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return h;
  }

  const AVATAR_CREATURES = [
    [/tubarao|tubaraão/, "🦈"],
    [/gato|gatinho/, "🐱"],
    [/cachorro|cao |cão/, "🐶"],
    [/raposa/, "🦊"],
    [/panda/, "🐼"],
    [/urso/, "🐻"],
    [/coruja/, "🦉"],
    [/robo|robô|robozinho/, "🤖"],
    [/fantasma/, "👻"],
    [/dragao|dragão/, "🐉"],
    [/unicornio|unicórnio/, "🦄"],
    [/pinguim/, "🐧"],
    [/borboleta/, "🦋"],
    [/abelha/, "🐝"],
    [/dinossauro|dino/, "🦕"],
    [/jacare|jacaré/, "🐊"],
    [/peixe|beta/, "🐠"],
    [/polvo/, "🐙"],
    [/dentista|dente|odontolog/, "🦷"],
    [/formiga/, "🐜"],
    [/coelho/, "🐰"],
    [/leao|leão/, "🦁"],
    [/sapinho|sapo/, "🐸"],
    [/estrela/, "⭐"],
    [/sol/, "🌞"],
    [/lua/, "🌙"],
    [/foguete/, "🚀"],
    [/cafe|café/, "☕"],
    [/morango/, "🍓"],
    [/sorvete/, "🍦"],
  ];

  const AVATAR_COLORS = {
    azul: ["#0EA5E9", "#4F46E5"],
    roxo: ["#8B5CF6", "#EC4899"],
    rosa: ["#EC4899", "#F97316"],
    verde: ["#0F766E", "#14B8A6"],
    laranja: ["#F97316", "#EF4444"],
    vermelho: ["#EF4444", "#F59E0B"],
    amarelo: ["#F59E0B", "#FB923C"],
    dourado: ["#D97706", "#FBBF24"],
    preto: ["#334155", "#0F172A"],
    branco: ["#CCFBF1", "#E0E7FF"],
  };

  const AVATAR_PALETTES = [
    ["#0F766E", "#14B8A6"],
    ["#0284C7", "#6366F1"],
    ["#7C3AED", "#EC4899"],
    ["#0D9488", "#0284C7"],
    ["#4F46E5", "#14B8A6"],
  ];

  const AVATAR_ACC = [
    [/oculos|óculos/, "🕶️"],
    [/coroa/, "👑"],
    [/chapeu|chapéu|cowboy/, "🤠"],
    [/bone|boné/, "🧢"],
    [/fone|headphone/, "🎧"],
    [/laco|laço|arco/, "🎀"],
    [/cientista/, "🥽"],
    [/estrela/, "⭐"],
  ];

  const AVATAR_PRESETS = [
    ["Muse Orbe", "orbe verde-petróleo com brilhinhos"],
    ["Dentista", "dente dentista com coroa"],
    ["Robô roxo", "robô roxo com óculos"],
    ["Gato criativo", "gato rosa criativo"],
    ["Tubarão azul", "tubarao azul"],
    ["Panda", "panda branco"],
    ["Coruja", "coruja azul"],
    ["Foguete", "foguete laranja"],
  ];

  function deriveAvatar(desc) {
    const t = plainText(desc || "");
    let emoji = null;
    for (const [re, e] of AVATAR_CREATURES) {
      if (re.test(t)) {
        emoji = e;
        break;
      }
    }
    let acc = null;
    for (const [re, e] of AVATAR_ACC) {
      if (re.test(t)) {
        acc = e;
        break;
      }
    }
    let pal = null;
    for (const [cor, p] of Object.entries(AVATAR_COLORS)) {
      if (t.includes(plainText(cor))) {
        pal = p;
        break;
      }
    }
    if (!pal) pal = AVATAR_PALETTES[seedOf(desc) % AVATAR_PALETTES.length];
    const style = /neon/.test(t) ? "neon" : /pixel/.test(t) ? "pixel" : "";
    return {
      desc: String(desc || "Orbe Muse: gradiente vivo e expressivo.").slice(0, 300),
      emoji,
      acc,
      c1: pal[0],
      c2: pal[1],
      style,
      img: null,
    };
  }

  function detectAvatarRequest(text) {
    const t = String(text || "").trim();
    const p = plainText(t);
    if (!/(avatar|rosto|foto de perfil|sua imagem|seu visual|sua cara|seu avatar)/.test(p) && !/^(vire|vira|seja|mude para|troque para)\b/.test(p)) {
      return null;
    }
    if (/normal|original|padrao|antigo|volta/.test(p) && !/\b(para|como)\b/.test(p)) {
      return { reset: true };
    }
    const m = t.match(/(?:para|como|de que|que seja|seja|vire|vira|ficar(?: como)?)\s+(.+)$/i);
    let desc = m ? m[1].trim() : "";
    if (!desc) {
      desc = t.replace(/.*avatar/i, "").replace(/^\s*(para|como|de|:|-)+\s*/i, "").trim();
    }
    desc = desc.replace(/[.!?]+$/, "").trim();
    return { desc };
  }

  function parseJsonLoose(t) {
    const raw = String(t || "").trim();
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (_) {}
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch (_) {}
    }
    const objMatch = raw.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try {
        return JSON.parse(objMatch[0]);
      } catch (_) {}
    }
    return null;
  }

  function extractDirectives(text) {
    const raw = String(text || "");
    const avatarMatch = raw.match(/^AVATAR:\s*(.+)$/im);
    const generateMatch = /^ACTION:\s*GENERATE\b/im.test(raw);
    const editMatch = raw.match(/^ACTION:\s*EDIT(?::\s*(.+))?$/im);
    const clean = raw
      .replace(/^AVATAR:.*$/gim, "")
      .replace(/^ACTION:\s*(?:GENERATE|EDIT).*$/gim, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return {
      avatarDesc: avatarMatch ? avatarMatch[1].trim() : null,
      triggerGenerate: generateMatch,
      triggerEdit: editMatch ? (editMatch[1] || "").trim() || true : false,
      cleanText: clean || raw.trim(),
    };
  }

  function classifyUserTurn(text, hasStructure) {
    const t = String(text || "").trim();
    const p = plainText(t);
    if (detectAvatarRequest(t)) return "avatar";

    const asksGenerate =
      /\b(gerar|gere|gera|criar|crie|montar|monte|fazer|faca|produzir|produza)\b.*\b(carrossel|slides?|post|estrutura|preview)\b/.test(p) ||
      /^(gerar|gere|gera agora|pode gerar|briefing suficiente|fechar briefing|manda ver)\b/.test(p);

    if (hasStructure) {
      const asksEdit =
        /\b(edite|edita|editar|troque|troca|trocar|mude|muda|mudar|altere|altera|alterar|ajuste|ajusta|ajustar|reescreva|melhore|melhora|adicione|remova|tire|reduza|encurte|deixe|cor|paleta|legenda|cta)\b/.test(p) ||
        /\bslide\s*\d+\b/.test(p);
      if (asksEdit && !/\bnovo carrossel\b/.test(p)) return "edit";
    }
    if (asksGenerate) return "generate";
    return "chat";
  }

  function normalizeStructure(raw, fallbackSlidesCount) {
    if (!raw || !Array.isArray(raw.slides) || !raw.slides.length) return null;
    const slides = raw.slides.slice(0, 30).map((s, idx) => ({
      n: Number(s && s.n) || idx + 1,
      title: String((s && s.title) || `Slide ${idx + 1}`).trim(),
      text: String((s && s.text) || "").trim(),
      visual: String((s && s.visual) || "").trim(),
      imageSlot: String((s && s.imageSlot) || "").trim(),
    }));
    return {
      title: String(raw.title || "Carrossel Científico").trim(),
      caption: String(raw.caption || "").trim(),
      palette: String(raw.palette || "").trim(),
      slides,
      expectedCount: fallbackSlidesCount || slides.length,
    };
  }

  function createDefaultSettings() {
    return {
      size: "1080x1350",
      slides: 6,
      reasoning: "equilibrado",
      swarm: false,
      web: false,
      brandTemplate: "",
      engine: "auto",
    };
  }

  function buildConversationTitle(text, files, structure) {
    if (structure && structure.title) return String(structure.title).slice(0, 80);
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean) return clean.length > 48 ? clean.slice(0, 45) + "…" : clean;
    if (files && files.length) return String(files[0].name || "Painel científico").slice(0, 48);
    return "Nova conversa";
  }

  return {
    AVATAR_PRESETS,
    escapeHtml,
    plainText,
    deriveAvatar,
    detectAvatarRequest,
    parseJsonLoose,
    extractDirectives,
    classifyUserTurn,
    normalizeStructure,
    createDefaultSettings,
    buildConversationTitle,
  };
});
