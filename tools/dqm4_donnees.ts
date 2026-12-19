// Construit src/dqm4/data.json (même format que src/dqm3/data.json) à partir des pages GameWith en cache
// (brut/dqm4/, rempli par tools/dqm4_aspirer.ts). Hors ligne : ne lit aucun site.
// Usage : deno run -A tools/dqm4_donnees.ts
import { DOMParser, type Element } from "jsr:@b-fuze/deno-dom@0.1.48";

const DIR = new URL("../brut/dqm4/", import.meta.url);
const P = "/dragon-quest-monsters-the-withered-world/";
const lire = (c: string) => Deno.readTextFileSync(new URL(c.replace(/\//g, "__") + ".html", DIR));
const doc = (c: string) => new DOMParser().parseFromString(lire(c), "text/html")!;
const txt = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
const slug = (href: string | null) => (href ?? "").split("/").pop()!.split(/[?#]/)[0];
const kids = (e: Element | null | undefined, tag: string) => ([...(e?.children ?? [])] as Element[]).filter((x) => x.tagName === tag.toUpperCase());
// Liste « points SP → compétence ou bonus » d'un talent (fiche talent, ou fiche monstre pour son talent inné)
type Appr = [number, string | null, string][];
function apprentissages(root: Element | null | undefined): Appr {
  const l: Appr = [];
  // fiche talent : tableau « SP | compétence ou bonus »
  for (const tr of root?.querySelectorAll("#learns tbody tr") ?? []) {
    const td = [...(tr as Element).querySelectorAll("td")] as Element[];
    const pts = +txt(td[0]); if (!(pts >= 0) || !td[1]) continue;
    const lien = td[1].querySelector('a[href*="/abilities/"]');
    // « Automédication » + étiquette « Attribut » dans deux éléments voisins → « Automédication (attribut) »
    const parts = ([...((td[1].querySelector("div") ?? td[1]).children)] as Element[]).map((x) => txt(x)).filter(Boolean);
    const texte = parts.length > 1 ? `${parts[0]} (${parts.slice(1).join(", ").toLowerCase()})` : txt(td[1].querySelector("div") ?? td[1]);
    l.push([pts, lien ? slug(lien.getAttribute("href")) : null, lien ? "" : texte]);
  }
  if (l.length) return l;
  // fiche monstre : liste « 3 SP Souffle de feu … »
  for (const li of root?.querySelectorAll("ol > li") ?? []) {
    const pts = +(txt((li as Element).querySelector("span"))?.match(/^(\d+)/)?.[1] ?? NaN);
    if (!(pts >= 0)) continue;
    const lien = (li as Element).querySelector('a[href*="/abilities/"]');
    l.push([pts, lien ? slug(lien.getAttribute("href")) : null, lien ? "" : txt((li as Element).querySelector("span + span"))]);
  }
  return l;
}
const lienVers = (e: Element | null | undefined, type: string) => [...(e?.querySelectorAll(`a[href*="/${type}/"]`) ?? [])] as Element[]; const _x = (e: Element, type: string) => [...e.querySelectorAll(`a[href*="/${type}/"]`)] as Element[];

// --- Listes : nom FR et EN par slug, pour chaque type -----------------------------------------------------
function noms(type: string, lang: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (const a of lienVers(doc(`${lang}/${type}`).body, type)) {
    const s = slug(a.getAttribute("href")), n = txt(a);
    if (n && !r[s] && !/^(family|rank)$/.test(a.getAttribute("href")!.split("/").slice(-2, -1)[0])) r[s] = n;
  }
  return r;
}
const N = Object.fromEntries(["monsters", "talents", "traits", "abilities", "items"].map((t) => [t, { fr: noms(t, "fr"), en: noms(t, "en") }]));
const fr = (t: string, s: string) => N[t].fr[s] ?? N[t].en[s] ?? s;
const en = (t: string, s: string) => N[t].en[s] ?? s;

// Lignes des listes « base de données » : la 2e et 3e cellule servent de description / coût selon le type.
function lignes(type: string) {
  const r: Record<string, string[]> = {};
  for (const a of lienVers(doc(`fr/${type}`).body, type)) {
    const row = a.closest("tr") ?? a.closest("li");
    const s = slug(a.getAttribute("href"));
    if (row && !r[s]) r[s] = [...row.querySelectorAll("td")].map((td) => txt(td as Element));
  }
  return r;
}

const FAM: Record<string, string> = { slime: "Gluant", dragon: "Dragon", nature: "Naturel", beast: "Bête", material: "Matière", demon: "Démon", undead: "Zombie", unknown: "???" };
const FAMPL: Record<string, string> = { Gluants: "slime", Dragons: "dragon", Naturels: "nature", Bêtes: "beast", Matières: "material", Démons: "demon", Zombies: "undead", "???": "unknown" };

// --- Fiches monstres ---------------------------------------------------------------------------------------
const frId: Record<string, string> = Object.fromEntries(Object.entries(N.monsters.fr).map(([s, n]) => [n, s]));
const M: any[] = [], S: Record<string, [number, number]> = {}, icone: Record<string, string> = {};
const Pl: Record<string, string> = {}, talentsVus = new Set<string>(), objets = new Set<string>();
const manques: string[] = [];
const innes: Record<string, Appr> = {}; // talent inné → apprentissages lus sur la fiche du monstre

for (const s of Object.keys(N.monsters.fr)) {
  let d;
  try { d = doc(`fr/monsters/${s}`); } catch { manques.push(s); continue; }
  const b = d.body;
  const info = b.querySelector('ul[aria-label="Informations de base"]');
  if (!info) { manques.push(s); continue; }
  const no = +(txt(info.parentElement!.querySelector("p"))?.match(/No\.(\d+)/)?.[1] ?? 0);
  const famille = slug(info.querySelector('a[href*="/family/"]')?.getAttribute("href") ?? "");
  const rang = txt(info.querySelector('a[href*="/rank/"]')).replace("Rang ", "");
  const img = b.querySelector('#stats ~ div img[src*="/icons/monsters/"], img[src*="/icons/monsters/"][fetchpriority], img[src*="/icons/monsters/"][fetchPriority]');
  if (img) icone[s] = img.getAttribute("src")!;

  // stats : « PV ( 40 sur 573 ) 1430 »
  const t = txt(b);
  const stat = (k: string) => +(t.match(new RegExp(`${k} \\(\\d+ sur \\d+\\) ?(\\d+)`))?.[1] ?? 0);
  const st = ["PV", "PM", "Attaque", "Défense", "Agilité", "Sagesse"].map(stat);
  st.push(stat("Total") || st.reduce((a, v) => a + v, 0));

  // attributs : lien /traits/, puis « Taille S » ou « Ajout L », puis « Niv. N »
  const tr: [string, number, string][] = [];
  for (const a of lienVers(b.querySelector("#stats")?.parentElement, "traits")) {
    const li = a.closest("li"); if (!li) continue;
    const spans = [...li.querySelectorAll("span")].map((x) => txt(x as Element));
    const taille = spans.find((x) => /^(Taille|Ajout) [SLG]+$/.test(x))?.split(" ")[1] ?? "S";
    const niv = +(spans.find((x) => /^Niv\. \d+$/.test(x))?.slice(5) ?? 1);
    tr.push([taille.startsWith("L") ? "L" : "S", niv, en("traits", slug(a.getAttribute("href")))]);
  }

  // résistances (panneau taille S)
  const res: [string, number][] = [];
  for (const tier of b.querySelectorAll(".mdr-panel--S .mdr-tier")) {
    const v = +(txt((tier as Element).querySelector(".mdr-tier__label span:last-child")).replace("+", "") || 0);
    for (const e of (tier as Element).querySelectorAll(".mdr-tier__label ~ span > span")) res.push([txt(e as Element), v]);
  }

  // recettes : ligne « Synthèse : X × Y (L’un des parents est de rang F…) » + labels du choix de recette
  const syn: string[][][] = [];
  const parent = (n: string): string => frId[n] ?? (FAMPL[n] ? `${FAMPL[n]}-any` : `?${n}`);
  for (const lab of b.querySelectorAll('fieldset input[type="radio"]')) {
    const l = (lab as Element).closest("label")!;
    const parts = [...l.querySelectorAll("span > span > span")].map((x) => txt(x as Element)).filter((x) => x && x !== "×");
    const genre = txt(kids(l, "span").pop());
    if (parts.length < 2) continue;
    let ids = parts.map(parent);
    if (genre === "Famille") {
      const rg = t.match(/est de rang ([A-Z])/)?.[1]?.toLowerCase() ?? "x";
      ids = ids.map((x) => x.replace(/-any$/, `-${rg}`));
    }
    const paires: string[][] = [];
    for (let i = 0; i < ids.length; i += 2) paires.push(ids.slice(i, i + 2));
    syn.push(paires);
  }

  // une seule recette : pas de choix de recette, elle n'est que dans la phrase d'introduction
  if (!syn.length) {
    const intro = [...b.querySelectorAll("header p")].map((x) => txt(x as Element)).find((x) => /Synthèse( à 4 monstres)? :/.test(x));
    const m4 = intro?.match(/Synthèse[^:]*: \(([^)]+)\) × \(([^)]+)\)/);
    const m = m4 ? [m4[0], m4[1] + " × " + m4[2]] : intro?.match(/Synthèse(?: à 4 monstres)? : (.+?)(?: \(| ?\.$|\. )/);
    if (m) {
      const rg = intro!.match(/est de rang ([A-Z])/)?.[1]?.toLowerCase();
      const ids = m[1].split(" × ").map((n) => parent(n.trim())).map((x) => rg ? x.replace(/-any$/, `-${rg}`) : x);
      if (ids.length >= 2 && !ids.some((x) => x.startsWith("?"))) {
        const paires: string[][] = [];
        for (let i = 0; i < ids.length; i += 2) paires.push(ids.slice(i, i + 2));
        syn.push(paires);
      } else if (ids.length >= 2) manques.push(`recette illisible ${s} : ${m[1]}`);
    }
  }

  // lieux de recrutement : « Région · Lieu · Jour / Nuit · note »
  const lo: [string, number, any[], string][] = [];
  const hObt = b.querySelector("#obtain");
  const ulObt = hObt?.parentElement?.querySelector("ul"); // une note (« Après avoir terminé Palma ») peut précéder la liste
  for (const li of kids(ulObt, "li")) {
    const sp = kids(kids(li, "span")[0], "span").map((x) => txt(x));
    const [region, lieu] = sp;
    const quand = kids(kids(kids(li, "span")[0], "span")[2], "span").map((x) => txt(x)).join(" · ") || sp[2];
    if (!lieu) continue;
    Pl[lieu] = lieu;
    lo.push([lieu, 0, [], [region, quand].filter(Boolean).join(" · ")]);
  }

  // talents : inné (P) et aléatoires (W)
  const ta: [string, string][] = [];
  const hTal = b.querySelector("#talents")?.parentElement;
  for (const tr2 of hTal?.querySelectorAll("tr") ?? []) {
    const th = txt((tr2 as Element).querySelector("th"));
    for (const a of lienVers(tr2 as Element, "talents")) {
      const k = slug(a.getAttribute("href")); talentsVus.add(k);
      ta.push([en("talents", k), th.includes("inné") ? "P" : "W"]);
      if (th.includes("inné") && !innes[k]) { const l = apprentissages(hTal); if (l.length) innes[k] = l; }
    }
  }

  const it: string[] = [];
  for (const a of lienVers(b.querySelector("#drops")?.parentElement ?? null, "items")) {
    const k = slug(a.getAttribute("href")); objets.add(k); it.push(en("items", k));
  }

  // build conseillé (section « Talents recommandés et build ») : éléments seulement, pas les paragraphes de GameWith
  const etoiles = (e: Element | null) => (txt(e).match(/★/g) ?? []).length;
  // m.bd = [{ ta: [talents], acc: [[objet, étoiles]], tra: [attributs à ajouter], car: [[caractère, étoiles]] }]
  const bd: any[] = [];
  const hB = b.querySelector("#recommended-talents");
  if (hB) {
    let cur: any = null;
    for (const e of [...(hB.closest("section") ?? hB.parentElement!).querySelectorAll("h3, table, ol")] as Element[]) {
      if (e.tagName === "H3") { cur = { ta: [], acc: [], tra: [], car: [] }; bd.push(cur); continue; }
      if (!cur) continue;
      if (e.tagName === "TABLE" && !cur.ta.length) for (const a of lienVers(e, "talents")) {
        const k = slug(a.getAttribute("href")); talentsVus.add(k); cur.ta.push(en("talents", k));
      }
      if (e.tagName === "TABLE") for (const tr2 of e.querySelectorAll("tbody tr")) {
        const r = tr2 as Element, aI = r.querySelector('a[href*="/items/"]');
        if (aI) { const k = slug(aI.getAttribute("href")); objets.add(k); cur.acc.push([en("items", k), etoiles(r)]); }
        else if (/Recommandation/.test(txt(r)) && r.querySelector("th")) cur.car.push([txt(r.querySelector("th")), etoiles(r)]);
      }
      if (e.tagName === "OL") for (const li of kids(e, "li")) {
        const aT = li.querySelector('a[href*="/traits/"]'); if (aT) cur.tra.push(en("traits", slug(aT.getAttribute("href"))));
      }
    }
  }
  const bds = bd.filter((x) => x.ta.length);

  M.push({ id: s, ...(bds.length ? { bd: bds } : {}), n: N.monsters.fr[s], e: en("monsters", s), no, f: FAM[famille] ?? famille, r: rang, s: st, egg: "",
    sc: lo.length ? 1 : 0, res, syn, it, lo, tr, ta, taille: t.match(/Taille initiale[^A-Z]*Taille ([SLG]+)/)?.[1] ?? "", rare: t.includes("Monstre rare") ? 1 : 0 });
}
M.sort((a, b) => a.no - b.no || a.n.localeCompare(b.n));

// --- Attributs, compétences, objets, talents -------------------------------------------------------------
const LT = lignes("traits"), LA = lignes("abilities"), LI = lignes("items");
const T: Record<string, string[]> = {}, A: Record<string, string[]> = {}, I: Record<string, string[]> = {};
for (const s of Object.keys(N.traits.fr)) T[en("traits", s)] = [fr("traits", s), LT[s]?.[1] ?? "", en("traits", s)];
for (const s of Object.keys(N.abilities.fr)) { const l = LA[s] ?? []; A[en("abilities", s)] = [fr("abilities", s), l[3] ?? "", en("abilities", s), l[1] ? `${l[1]} PM` : ""]; }
for (const s of Object.keys(N.items.fr)) I[en("items", s)] = [fr("items", s), LI[s]?.[1] ?? "", en("items", s), LI[s]?.[2] ?? ""];

// Talents : fiches détaillées (points SP, compétences et bonus)
const K: Record<string, any> = {}, W: any[] = [];
const abFr: Record<string, string> = Object.fromEntries(Object.entries(N.abilities.fr).map(([s, n]) => [n, s]));
let depuisMonstres = 0;
for (const s of Object.keys(N.talents.fr)) {
  let l: Appr;
  try { l = apprentissages(doc(`fr/talents/${s}`).body); } catch { l = innes[s] ?? []; if (l.length) depuisMonstres++; else { manques.push(`talent ${s}`); continue; } }
  const a: [string, number][] = [], r: [number, string, string][] = [];
  for (const [pts, ab, texte] of l) {
    const nom = ab ? fr("abilities", ab) : texte;
    const cle = ab ? en("abilities", ab) : nom.replace(/\s+/g, " ");
    a.push([cle, pts]);
    if (!A[cle]) A[cle] = [nom, "", nom, ""]; // bonus de stats (« Attaque+4 ») : pas de fiche compétence
    r.push([pts, nom, ab ? (A[cle]?.[1] ?? "") : ""]);
  }
  K[en("talents", s)] = { n: fr("talents", s), e: en("talents", s), a };
  W.push({ e: en("talents", s), n: fr("talents", s), al: null, ok: 0, r });
}
console.log(`talents repris des fiches monstres : ${depuisMonstres}`);

// Toute référence d'un monstre doit exister, même si sa fiche manque encore (jeu récent, fiche absente du cache).
for (const s of talentsVus) K[en("talents", s)] ??= { n: fr("talents", s), e: en("talents", s), a: [] };
for (const m of M) for (const t of m.tr) T[t[2]] ??= [t[2], "", t[2]];
for (const s of objets) I[en("items", s)] ??= [fr("items", s), "", en("items", s), ""];

try { Object.assign(S,JSON.parse(Deno.readTextFileSync(new URL("sprite.json", DIR)))); } catch { /* sprite pas encore fait */ }

// Lieux : clé = nom FR (pas de nom anglais fiable par lieu pour l'instant)
await Deno.writeTextFile(new URL("../src/dqm4/data.json", import.meta.url),
  JSON.stringify({ M, T, A, I, K, P: Pl, S, W }).replace(/<\//g, "<\\/"));
await Deno.writeTextFile(new URL("icones.json", DIR), JSON.stringify(icone));
console.log(`monstres ${M.length}, attributs ${Object.keys(T).length}, compétences ${Object.keys(A).length}, objets ${Object.keys(I).length}, talents ${Object.keys(K).length}, lieux ${Object.keys(Pl).length}`);
if (manques.length) console.log(`absents du cache (${manques.length}) : ${manques.slice(0, 15).join(", ")}${manques.length > 15 ? "…" : ""}`);
void abFr;
await import("./dqm4_tiers.ts"); // tier list, rôles et équipes → src/dqm4/tiers.json
