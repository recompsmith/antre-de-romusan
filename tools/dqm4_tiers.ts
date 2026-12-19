// Tier list, rôles et équipes conseillées de GameWith → src/dqm4/tiers.json (hors ligne, depuis brut/dqm4/).
// On ne garde que les données (rangs de tier, rôles, monstres, talents), pas les commentaires de GameWith.
//   deno run -A tools/dqm4_tiers.ts
import { DOMParser, type Element } from "jsr:@b-fuze/deno-dom@0.1.48";

const BRUT = "brut/dqm4/";
const D = JSON.parse(Deno.readTextFileSync("src/dqm4/data.json"));
const ids = new Set(D.M.map((m: { id: string }) => m.id));
const manquants = new Set<string>();
const page = (f: string) => new DOMParser().parseFromString(Deno.readTextFileSync(BRUT + f + ".html"), "text/html")!;
const txt = (e: Element | null) => (e?.textContent || "").replace(/\s+/g, " ").trim();
const slug = (a: Element | null) => {
  const s = (a?.getAttribute("href") || "").match(/\/monsters\/([^/?#]+)/)?.[1] || "";
  if (s && !ids.has(s)) manquants.add(s);
  return ids.has(s) ? s : "";
};
const talents = (e: Element) => [...e.querySelectorAll('a[href*="/talents/"]')].map((a) => txt(a as Element)).filter(Boolean);
const suivants = (h: Element, stop: RegExp) => {
  const r: Element[] = [];
  for (let n = h.nextElementSibling; n && !stop.test(n.tagName); n = n.nextElementSibling) r.push(n);
  return r;
};

// Tiers (S, A, B…) d'une page : chaque h3 « Tier X », puis ses fiches li[id^=m-] avec leur rôle.
function tiers(f: string) {
  const d = page(f);
  return [...d.querySelectorAll("h3")].map((h) => h as Element).filter((h) => /^Tier [A-Z]/.test(txt(h))).map((h) => ({
    t: txt(h).match(/^Tier ([A-Z])/)![1],
    m: suivants(h, /^H[23]$/).flatMap((n) => [...n.querySelectorAll('li[id^="m-"]')]).map((li) => {
      const e = li as Element;
      return { id: slug(e.querySelector('h4 a[href*="/monsters/"]')), ro: txt(e.querySelector('span[style*="--role-fg"]')) };
    }).filter((x) => x.id),
  })).filter((t) => t.m.length);
}

// Histoire : une étape par h3, monstres conseillés (avec talents) et équipes d'exemple (avec rôle).
function histoire() {
  const d = page("fr__tier-list");
  const sous: Record<string, string> = {};
  for (const th of d.querySelectorAll("main table th[scope=row]")) sous[txt((th as Element).querySelector("a"))] = txt((th as Element).querySelector("span"));
  const h2 = [...d.querySelectorAll("h2")].find((h) => /Pour l.histoire/.test(txt(h as Element))) as Element;
  const etapes: unknown[] = [];
  for (const sec of [...h2.parentElement!.children].filter((x) => x.querySelector(":scope > h3") || x.children[0]?.tagName === "H3")) {
    const n = sec.children[0] as Element;
    const nom = txt(n).replace(/^Meilleurs monstres en /, "");
    const e = { nom: nom.charAt(0).toUpperCase() + nom.slice(1), sous: "", groupes: [] as unknown[], equipes: [] as unknown[] };
    e.sous = sous[e.nom] || "";
    for (const h4 of [...sec.querySelectorAll("h4")].map((x) => x as Element)) {
      const bloc = suivants(h4, /^H[234]$/);
      if (/Exemple d.équipe/.test(txt(h4))) {
        const m = bloc.flatMap((b) => [...b.querySelectorAll("li")]).map((li) => li as Element)
          .filter((li) => li.querySelector('a[href*="/monsters/"]'))
          .map((li) => ({ id: slug(li.querySelector('a[href*="/monsters/"]')), ro: txt(li.querySelector("span")) })).filter((x) => x.id);
        const titre = txt(h4).match(/\((.*)\)/)?.[1] || "";
        if (m.length) e.equipes.push({ nom: titre ? "Équipe " + titre : "Équipe conseillée", m });
      } else {
        const m = bloc.flatMap((b) => [...b.querySelectorAll("li")]).map((li) => li as Element)
          .filter((li) => li.querySelector('p > a[href*="/monsters/"]'))
          .map((li) => ({ id: slug(li.querySelector('p > a[href*="/monsters/"]')), ta: talents(li) })).filter((x) => x.id);
        if (m.length) e.groupes.push({ nom: txt(h4).replace(/ : évaluation et talents à utiliser/, ""), m });
      }
    }
    etapes.push(e);
  }
  return etapes;
}

// Équipes des articles : chaque tableau « Monstre | Obtention / Talents », titré par le h2 (et le h3) qui le précèdent.
function equipes(f: string) {
  const d = page(f);
  const r: unknown[] = [];
  let h2 = "", h3 = "", variante = "";
  for (const el of d.querySelectorAll("main h2, main h3, main p, main table")) {
    const e = el as Element;
    if (e.tagName === "H2") { h2 = txt(e); h3 = ""; variante = ""; continue; }
    if (e.tagName === "H3") { h3 = txt(e); variante = ""; continue; }
    // petit libellé en gras avant un tableau : « Taille L », « Sans DLC »…
    if (e.tagName === "P") { const b = txt(e.querySelector("strong")); if (b && b === txt(e) && b.length < 30) variante = b; continue; }
    if (!/^Monstre/i.test(txt(e.querySelector("th")))) continue;
    const m = [...e.querySelectorAll("tr")].map((tr) => tr as Element).filter((tr) => tr.querySelector("td"))
      .map((tr) => ({ id: slug(tr.querySelector('td a[href*="/monsters/"]')), ta: talents(tr) }))
      .map((x) => x.id ? x : { id: "", ta: [] });
    // une vraie équipe : au moins 2 monstres, chacun avec ses talents (les tableaux d'étapes n'en ont pas)
    if (m.filter((x) => x.id).length < 2 || m.some((x) => x.id && !x.ta.length)) continue;
    const nom = /^Exemple d.équipe recommandée$/.test(h3) || !h3 ? h2 : h3;
    r.push({ nom: nom.replace(/^Exemple d.équipe recommandée pour /, "Équipe pour ") + (variante ? " (" + variante.charAt(0).toLowerCase() + variante.slice(1).replace(" dlc"," DLC") + ")" : ""), m, src: f.replace("fr__articles__", "") });
  }
  return r;
}

const RANGS = "XSABCDEFG".split("");
const sortie = {
  enLigne: tiers("fr__tier-list"),
  rangs: Object.fromEntries(RANGS.map((r) => [r, tiers("fr__tier-list__rank-" + r.toLowerCase())])),
  histoire: histoire(),
  // même composition dans les deux articles : gardée une seule fois
  equipes: [...equipes("fr__articles__best-teams"), ...equipes("fr__articles__magic-burst-team")]
    .filter((e, i, t) => t.findIndex((x) => JSON.stringify(x.m) === JSON.stringify(e.m)) === i),
};
// Vérifications : la tier list doit avoir des monstres, et chaque rang au moins un tier.
if (!sortie.enLigne.length) throw new Error("tier list en ligne vide : la page GameWith a changé ?");
for (const r of RANGS) if (!sortie.rangs[r].length) console.warn("rang " + r + " sans tier");
Deno.writeTextFileSync("src/dqm4/tiers.json", JSON.stringify(sortie));
const n = (t: { m: unknown[] }[]) => t.reduce((s, x) => s + x.m.length, 0);
console.log("en ligne :", n(sortie.enLigne), "| par rang :", RANGS.map((r) => r + " " + n(sortie.rangs[r])).join(", "),
  "| étapes :", sortie.histoire.length, "| équipes :", sortie.equipes.length, "| inconnus :", [...manquants].join(" ") || "aucun");
