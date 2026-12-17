// Synchro entre appareils : les clés localStorage choisies sont copiées dans un Gist privé
// du compte GitHub de Romuald (jeton « gist » collé une fois sur chaque appareil).
// Pour chaque clé, la version la plus récente gagne.
import './synchro.css';

const JETON = "antre-sync-jeton", GIST = "antre-sync-gist", DATES = "antre-sync-dates";
const FICHIER = "antre-de-romusan.json", API = "https://api.github.com/gists";
const lire = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou bloqué */ } };

export function synchro({ cles, apres }) {
  let dates = lire(DATES, {}), distant = {}, minuteur = null, enCours = null;
  const jeton = () => localStorage.getItem(JETON) || "";
  const statut = document.getElementById("sync");
  const dire = (t) => { if (statut) statut.textContent = t; };

  async function appel(url, opt = {}) {
    const r = await fetch(url, { ...opt, headers: { Authorization: "Bearer " + jeton(), Accept: "application/vnd.github+json", "Content-Type": "application/json" } });
    if (r.status === 401) throw new Error("Jeton GitHub refusé : recolle-le dans ☁ Synchro.");
    if (!r.ok) throw new Error("GitHub a répondu " + r.status + ".");
    return r.json();
  }
  async function trouverGist() {
    let id = localStorage.getItem(GIST);
    if (id) return id;
    const liste = await appel(API + "?per_page=100");
    const g = liste.find((x) => x.files && x.files[FICHIER]);
    if (g) { localStorage.setItem(GIST, g.id); return g.id; }
    return null;
  }
  async function lireDistant(id) {
    const g = await appel(API + "/" + id);
    const f = g.files && g.files[FICHIER];
    if (!f) return {};
    const texte = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
    try { return JSON.parse(texte) || {}; } catch { return {}; }
  }

  // Récupère, fusionne clé par clé (la plus récente gagne), renvoie ce qui est plus récent ici.
  async function synchroniser() {
    if (!jeton()) return;
    dire("Synchronisation…");
    let id = await trouverGist();
    distant = id ? await lireDistant(id) : {};
    let change = false, aEnvoyer = false;
    for (const c of cles) {
      const d = distant[c], t = dates[c] || 0, local = localStorage.getItem(c);
      if (d && d.t > t) {
        if (d.v !== local) { localStorage.setItem(c, d.v); change = true; }
        dates[c] = d.t;
      } else if (local !== null && (!d || t > d.t)) {
        if (!t) dates[c] = Date.now();
        distant[c] = { t: dates[c], v: local };
        aEnvoyer = true;
      }
    }
    ecrire(DATES, dates);
    if (aEnvoyer) {
      const corps = JSON.stringify({ files: { [FICHIER]: { content: JSON.stringify(distant) } } });
      if (id) await appel(API + "/" + id, { method: "PATCH", body: corps });
      else {
        const g = await appel(API, { method: "POST", body: JSON.stringify({ description: "L'antre de Romusan : synchro entre appareils", public: false, files: { [FICHIER]: { content: JSON.stringify(distant) } } }) });
        localStorage.setItem(GIST, g.id);
      }
    }
    dire("Synchronisé avec ton compte GitHub (" + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + ").");
    if (change) apres();
  }
  function lancer() {
    if (!jeton()) return Promise.resolve();
    if (enCours) return enCours;
    enCours = synchroniser().catch((e) => dire("Synchro impossible : " + e.message)).finally(() => { enCours = null; });
    return enCours;
  }

  // Bouton et fenêtre de réglage
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "sync-btn"; btn.textContent = "☁ Synchro";
  const dlg = document.createElement("dialog");
  dlg.className = "sync-dlg";
  dlg.innerHTML = '<form method="dialog"><h2>Synchro entre appareils</h2>' +
    '<p>Tes monstres cochés (et tes corrections de traduction) sont gardés dans un Gist privé de ton compte GitHub, pour les retrouver sur le téléphone comme sur le PC.</p>' +
    '<ol><li><a href="https://github.com/settings/tokens/new?scopes=gist&amp;description=L%27antre%20de%20Romusan" target="_blank" rel="noopener">Crée un jeton GitHub</a> : laisse coché seulement « gist », choisis la durée, puis « Generate token ».</li>' +
    '<li>Colle-le ici, sur chaque appareil (une seule fois).</li></ol>' +
    '<label>Jeton GitHub <input type="password" name="jeton" autocomplete="off" spellcheck="false" placeholder="ghp_…"></label>' +
    '<p class="sync-etat" role="status"></p>' +
    '<div class="sync-act"><button value="ok" class="sync-ok">Enregistrer et synchroniser</button>' +
    '<button value="off" class="sync-off">Déconnecter cet appareil</button><button value="">Fermer</button></div></form>';
  document.body.appendChild(dlg);
  if (statut) statut.after(btn);
  const champ = dlg.querySelector("input");
  btn.addEventListener("click", () => {
    champ.value = jeton();
    dlg.querySelector(".sync-etat").textContent = jeton() ? "Cet appareil est connecté." : "Cet appareil n'est pas connecté.";
    dlg.showModal();
  });
  dlg.addEventListener("close", () => {
    if (dlg.returnValue === "ok" && champ.value.trim()) {
      localStorage.setItem(JETON, champ.value.trim());
      localStorage.removeItem(GIST);
      lancer();
    } else if (dlg.returnValue === "off") {
      localStorage.removeItem(JETON); localStorage.removeItem(GIST);
      dire("Enregistrement dans ce navigateur (non synchronisé).");
    }
  });

  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") lancer(); });
  if (jeton()) lancer();

  return {
    // À appeler après chaque enregistrement local d'une clé synchronisée.
    marque(c) {
      dates[c] = Date.now(); ecrire(DATES, dates);
      if (!jeton()) return;
      clearTimeout(minuteur); minuteur = setTimeout(lancer, 1500);
    },
  };
}
