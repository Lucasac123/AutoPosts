// Autenticação Google + sincronização de chaves/avatar por conta (Firebase)
window.authReady = false;
window.cloudUser = null;

const configured = typeof firebaseConfig === "object" && firebaseConfig.apiKey && !/COLE_/.test(firebaseConfig.apiKey);

function showLogin(v) { const el = document.getElementById("login"); if (el) el.hidden = !v; }

function updateAccountBtn(u) {
  const b = document.getElementById("btnAccount");
  if (!b) return;
  b.hidden = !u;
  b.textContent = u ? ("Sair (" + (u.displayName || u.email).split(" ")[0] + ")") : "";
  b.onclick = () => { if (confirm("Sair da conta?")) window.auth.signOut(); };
}

async function syncUp() {
  // salva chaves/avatar locais na nuvem, se o usuário logou e há algo local
  const u = window.cloudUser; if (!u) return;
  try {
    const db = window.db;
    const doc = await db.collection("users").doc(u.uid).get();
    const cloud = doc.exists ? doc.data() : {};
    const localKeys = JSON.parse(localStorage.getItem("keys") || "{}");
    const mergedKeys = { ...(cloud.keys || {}), ...Object.fromEntries(Object.entries(localKeys).filter(([, v]) => v)) };
    const cloudAvatar = cloud.avatar || null;
    const localAvatar = JSON.parse(localStorage.getItem("avatar") || "null");
    await db.collection("users").doc(u.uid).set({ keys: mergedKeys, avatar: localAvatar || cloudAvatar, email: u.email, updated: Date.now() }, { merge: true });
    if (JSON.stringify(mergedKeys) !== JSON.stringify(localKeys)) { localStorage.setItem("keys", JSON.stringify(mergedKeys)); location.reload(); }
    else if (cloudAvatar && !localAvatar) { localStorage.setItem("avatar", JSON.stringify(cloudAvatar)); location.reload(); }
  } catch (e) { console.warn("syncUp", e); }
}

if (configured && window.firebase) {
  try {
    firebase.initializeApp(firebaseConfig);
    window.auth = firebase.auth();
    window.db = firebase.firestore();
    showLogin(false);
    window.auth.onAuthStateChanged((u) => {
      window.cloudUser = u;
      window.authReady = true;
      updateAccountBtn(u);
      if (u) { showLogin(false); syncUp(); }
      else showLogin(true);
    });
    const bg = document.getElementById("btnGoogle");
    if (bg) bg.onclick = async () => {
      const err = document.getElementById("loginError");
      try {
        err.textContent = "";
        await window.auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        await window.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
      } catch (e) {
        err.textContent = "Não consegui entrar: " + (e.message || e.code).slice(0, 160);
      }
    };
  } catch (e) { console.warn("auth init", e); }
} else {
  // Sem Firebase configurado: app segue funcionando sem login
  window.authReady = true;
}
