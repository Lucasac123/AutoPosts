// Autenticacao Google + sincronizacao Firebase Firestore (Web Modular SDK v11)
import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  setPersistence,
  browserLocalPersistence,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";

const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

let app = null;
let auth = null;
let db = null;
let googleProvider = null;
let firebaseReady = false;
let currentUser = null;
let authListeners = [];

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified ?? null,
      isAnonymous: auth?.currentUser?.isAnonymous ?? null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo:
        auth?.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function loadFirebaseConfig() {
  try {
    const res = await fetch("/firebase-applet-config.json", { cache: "no-store" });
    if (res.ok) {
      const cfg = await res.json();
      if (cfg && cfg.apiKey && !/COLE_/.test(cfg.apiKey)) return cfg;
    }
  } catch (_) {}
  if (typeof window.firebaseConfig === "object" && window.firebaseConfig.apiKey && !/COLE_/.test(window.firebaseConfig.apiKey)) {
    return window.firebaseConfig;
  }
  return null;
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Verifique sua configuracao do Firebase: cliente offline.");
    }
  }
}

function sanitizeAvatarForCloud(av) {
  if (!av || typeof av !== "object") return null;
  return {
    desc: av.desc ? String(av.desc).slice(0, 300) : null,
    emoji: av.emoji ? String(av.emoji).slice(0, 24) : null,
    acc: av.acc ? String(av.acc).slice(0, 24) : null,
    c1: av.c1 ? String(av.c1).slice(0, 32) : null,
    c2: av.c2 ? String(av.c2).slice(0, 32) : null,
    style: av.style ? String(av.style).slice(0, 32) : null,
    img: av.img && String(av.img).length <= 160000 ? String(av.img) : null,
  };
}

async function ensureUserProfile(user, localState = {}) {
  if (!db || !user) return null;
  const path = `users/${user.uid}`;
  const ref = doc(db, "users", user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        email: user.email || null,
        theme: localState.theme === "dark" ? "dark" : "light",
        avatar: sanitizeAvatarForCloud(localState.avatar),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return payload;
    }
    return snap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function saveUserProfile({ theme, avatar }) {
  if (!db || !currentUser) return null;
  const path = `users/${currentUser.uid}`;
  const ref = doc(db, "users", currentUser.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return await ensureUserProfile(currentUser, { theme, avatar });
    }
    const existing = snap.data();
    const payload = {
      uid: currentUser.uid,
      email: currentUser.email || existing.email || null,
      theme: theme === "dark" ? "dark" : "light",
      avatar: avatar !== undefined ? sanitizeAvatarForCloud(avatar) : existing.avatar || null,
      createdAt: existing.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function compactMessageForCloud(msg) {
  return {
    id: String(msg.id || "").slice(0, 64),
    role: msg.role === "user" ? "user" : "assistant",
    text: String(msg.text || "").slice(0, 12000),
    attachments: Array.isArray(msg.attachments)
      ? msg.attachments.slice(0, 8).map((a) => ({
          name: String(a.name || "arquivo").slice(0, 120),
          kind: a.kind === "pdf" ? "pdf" : "image",
        }))
      : [],
    searches: Array.isArray(msg.searches)
      ? msg.searches.slice(0, 5).map((s) => ({
          query: String(s.query || "").slice(0, 200),
          count: Number(s.count || 0),
          results: Array.isArray(s.results)
            ? s.results.slice(0, 3).map((r) => ({
                title: String(r.title || "").slice(0, 140),
                url: String(r.url || "").slice(0, 300),
              }))
            : [],
        }))
      : [],
    model: msg.model ? String(msg.model).slice(0, 100) : null,
    swarm: Boolean(msg.swarm),
    checagem: msg.checagem ? String(msg.checagem).slice(0, 600) : null,
    carousel: msg.carousel
      ? {
          title: String(msg.carousel.title || "").slice(0, 160),
          caption: String(msg.carousel.caption || "").slice(0, 2500),
          engine: String(msg.carousel.engine || "own").slice(0, 24),
          designId: msg.carousel.designId ? String(msg.carousel.designId).slice(0, 128) : null,
          slides: Array.isArray(msg.carousel.slides)
            ? msg.carousel.slides.slice(0, 30).map((s, idx) => ({
                n: Number(s.n) || idx + 1,
                title: String(s.title || "").slice(0, 200),
                text: String(s.text || "").slice(0, 1200),
              }))
            : [],
        }
      : null,
    ts: Number(msg.ts || Date.now()),
  };
}

function sanitizeConversationSettings(s) {
  const src = s || {};
  return {
    size: String(src.size || "1080x1350").slice(0, 24),
    slides: Math.min(30, Math.max(1, Number(src.slides) || 6)),
    reasoning: ["rapido", "equilibrado", "profundo"].includes(src.reasoning) ? src.reasoning : "equilibrado",
    swarm: Boolean(src.swarm),
    web: Boolean(src.web),
    brandTemplate: String(src.brandTemplate || "").slice(0, 120),
    engine: ["auto", "canva", "own"].includes(src.engine) ? src.engine : "auto",
  };
}

async function loadConversations() {
  if (!db || !currentUser) return [];
  const path = `users/${currentUser.uid}/conversations`;
  try {
    const q = query(
      collection(db, "users", currentUser.uid, "conversations"),
      where("ownerId", "==", currentUser.uid),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ...data,
        updatedAtMs: data.updatedAt && typeof data.updatedAt.toMillis === "function" ? data.updatedAt.toMillis() : Date.now(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function saveConversation(conv) {
  if (!db || !currentUser || !conv || !conv.id) return null;
  const cleanId = String(conv.id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!cleanId) return null;

  const path = `users/${currentUser.uid}/conversations/${cleanId}`;
  try {
    await ensureUserProfile(currentUser);
    const ref = doc(db, "users", currentUser.uid, "conversations", cleanId);
    const snap = await getDoc(ref);
    const existing = snap.exists() ? snap.data() : null;

    const payload = {
      id: cleanId,
      ownerId: currentUser.uid,
      title: String(conv.title || "Nova conversa").trim().slice(0, 160) || "Nova conversa",
      settings: sanitizeConversationSettings(conv.settings),
      messages: Array.isArray(conv.messages) ? conv.messages.slice(-80).map(compactMessageForCloud) : [],
      structure: conv.structure
        ? {
            title: String(conv.structure.title || "").slice(0, 160),
            caption: String(conv.structure.caption || "").slice(0, 2500),
            palette: String(conv.structure.palette || "").slice(0, 60),
            engine: conv.structure.engine ? String(conv.structure.engine).slice(0, 24) : "own",
            designId: conv.structure.designId ? String(conv.structure.designId).slice(0, 128) : null,
            slides: Array.isArray(conv.structure.slides)
              ? conv.structure.slides.slice(0, 30).map((s, idx) => ({
                  n: Number(s.n) || idx + 1,
                  title: String(s.title || "").slice(0, 200),
                  text: String(s.text || "").slice(0, 1200),
                  visual: String(s.visual || "").slice(0, 240),
                }))
              : [],
          }
        : null,
      pendingJobId: conv.pendingJobId ? String(conv.pendingJobId).slice(0, 128) : null,
      createdAt: existing && existing.createdAt ? existing.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

async function removeConversation(convId) {
  if (!db || !currentUser || !convId) return;
  const cleanId = String(convId).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const path = `users/${currentUser.uid}/conversations/${cleanId}`;
  try {
    await deleteDoc(doc(db, "users", currentUser.uid, "conversations", cleanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function initFirebase() {
  const cfg = await loadFirebaseConfig();
  if (!cfg) {
    window.authReady = true;
    authListeners.forEach((fn) => fn(null, false));
    return;
  }
  try {
    app = getApps().length ? getApp() : initializeApp(cfg);
    auth = getAuth(app);
    db = cfg.firestoreDatabaseId ? getFirestore(app, cfg.firestoreDatabaseId) : getFirestore(app);
    googleProvider = new GoogleAuthProvider();
    firebaseReady = true;
    testConnection();

    onAuthStateChanged(auth, (user) => {
      currentUser = user;
      window.cloudUser = user;
      window.authReady = true;
      authListeners.forEach((fn) => fn(user, true));
    });
  } catch (err) {
    console.warn("Firebase init error:", err);
    window.authReady = true;
    authListeners.forEach((fn) => fn(null, false));
  }
}

window.AutoPostsCloud = {
  isConfigured: () => firebaseReady,
  getUser: () => currentUser,
  onAuthChange(fn) {
    authListeners.push(fn);
    if (window.authReady) fn(currentUser, firebaseReady);
  },
  async signIn() {
    if (!auth || !googleProvider) throw new Error("Firebase não configurado neste ambiente.");
    await setPersistence(auth, browserLocalPersistence);
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  },
  async signOut() {
    if (!auth) return;
    await signOut(auth);
  },
  ensureUserProfile,
  saveUserProfile,
  loadConversations,
  saveConversation,
  removeConversation,
};

initFirebase();
