// Récupère les pages GameWith de DQM : Le royaume de Boisflétri dans brut/dqm4/ (non versionné), une page toutes
// les 3 s, sans jamais relire une page déjà en cache. Le parseur (tools/dqm4_donnees.ts) travaille ensuite hors ligne.
// Usage : deno run -A tools/dqm4_aspirer.ts          (première récupération)
//         deno run -A tools/dqm4_aspirer.ts --maj    (relit le plan du site, les listes et seulement les fiches
//                                                     modifiées depuis leur mise en cache, d'après <lastmod>)
const BASE = "https://gamewith.ai/dragon-quest-monsters-the-withered-world";
const DIR = new URL("../brut/dqm4/", import.meta.url);
const UA = { "user-agent": "Mozilla/5.0 (site perso antre-de-romusan, lecture lente)" };
await Deno.mkdir(DIR, { recursive: true });

const fichier = (chemin: string) => new URL(chemin.replace(/^\//, "").replace(/\//g, "__") + ".html", DIR);
let dernier = 0;
async function lire(chemin: string, frais = false): Promise<string> {
  if (!frais) try { return await Deno.readTextFile(fichier(chemin)); } catch { /* pas en cache */ }
  for (let essai = 1; ; essai++) {
    const attente = dernier + 3000 - Date.now();
    if (attente > 0) await new Promise((r) => setTimeout(r, attente));
    dernier = Date.now();
    const r = await fetch(BASE + chemin, { headers: UA });
    const t = await r.text();
    if (r.ok) { await Deno.writeTextFile(fichier(chemin), t); return t; }
    if (essai >= 3 || r.status === 403 || r.status === 404) throw new Error(`${chemin} : HTTP ${r.status}`);
    await new Promise((res) => setTimeout(res, 30000 * essai)); // le site sature : on attend avant de réessayer
  }
}

const maj = Deno.args[0] === "--maj";
if (maj) Deno.args.shift();

// Avec des arguments : seulement ces pages (ex. /fr/articles/synthesis-guide), puis fin.
if (Deno.args.length) {
  for (const c of Deno.args) { try { await lire(c); } catch (e) { console.error((e as Error).message); } }
  console.log(`terminé : ${Deno.args.length} pages`);
  Deno.exit(0);
}

// Listes (FR et EN) puis fiches détaillées tirées du plan du site français.
const listes = ["monsters", "talents", "traits", "abilities", "items", "map"];
for (const l of listes) for (const lang of ["fr", "en"]) await lire(`/${lang}/${l}`, maj);
// Tier list (générale et par rang) et articles d’équipes, pour tools/dqm4_tiers.ts.
for (const t of ["tier-list", ..."xsabcdefg".split("").map((r) => "tier-list/rank-" + r), "articles/best-teams", "articles/magic-burst-team"]) await lire(`/fr/${t}`, maj);
const plan = await lire("/fr/sitemap.xml", maj);
const pages = [...plan.matchAll(/<loc>[^<]*\/dragon-quest-monsters-the-withered-world(\/fr\/(?:monsters|talents)\/[^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)]
  .map((m) => ({ c: m[1], mod: m[2] ? Date.parse(m[2]) : NaN })).filter((p) => !/\/monsters\/(family|rank)\//.test(p.c));
// en mise à jour : seulement les fiches absentes du cache ou modifiées depuis leur téléchargement
async function aRelire(p: { c: string; mod: number }) {
  try { return !((await Deno.stat(fichier(p.c))).mtime!.getTime() >= p.mod); } catch { return true; }
}
const chemins: string[] = [];
for (const p of pages) if (!maj || await aRelire(p)) chemins.push(p.c);
if (maj) console.log(`fiches modifiées ou nouvelles : ${chemins.length} sur ${pages.length}`);
let n = 0, erreurs = 0;
for (const c of chemins) {
  try { await lire(c, maj); } catch (e) { erreurs++; console.error((e as Error).message); }
  if (++n % 50 === 0) console.log(`${n}/${chemins.length}`);
}
console.log(`terminé : ${chemins.length} fiches, ${erreurs} erreurs`);
