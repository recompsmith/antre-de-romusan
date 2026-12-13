// Icônes des monstres de DQM : Le royaume de Boisflétri → assets/dqm4/sprite.webp (cases de 75 px, 24 colonnes)
// + brut/dqm4/sprite.json (slug → [x, y]) repris par tools/dqm4_donnees.ts.
// Les icônes viennent de la liste GameWith en cache (brut/dqm4/fr__monsters.html) ; une image par seconde, avec cache.
// Usage : deno run -A tools/dqm4_sprite.ts
const DIR = new URL("../brut/dqm4/", import.meta.url);
const ICO = new URL("icones/", DIR);
await Deno.mkdir(ICO, { recursive: true });
const liste = await Deno.readTextFile(new URL("fr__monsters.html", DIR));

// Dans la liste, chaque monstre est suivi de son icône : <a href=".../monsters/<slug>">…</a>…<img src=".../icons/monsters/<n>.webp">
const icones: [string, string][] = [];
for (const m of liste.matchAll(/<li><p><small>N° \d+<\/small><a href="[^"]*\/monsters\/([^"]+)">[\s\S]*?<img src="([^"]+\/icons\/monsters\/\d+\.webp)"/g)) {
  if (!icones.some(([s]) => s === m[1])) icones.push([m[1], m[2]]);
}
for (const [s, url] of icones) {
  const f = new URL(`${s}.webp`, ICO);
  try { await Deno.stat(f); continue; } catch { /* à télécharger */ }
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (site perso antre-de-romusan)" } });
  if (r.ok) await Deno.writeFile(f, new Uint8Array(await r.arrayBuffer()));
  else console.error(`${s} : HTTP ${r.status}`);
  await new Promise((res) => setTimeout(res, 1000));
}

const C = 75, COLS = 24;
const pos: Record<string, [number, number]> = {};
icones.forEach(([s], i) => pos[s] = [(i % COLS) * C, Math.floor(i / COLS) * C]);
await Deno.writeTextFile(new URL("sprite.json", DIR), JSON.stringify(pos));
const py = `
import json, sys
from PIL import Image
pos = json.load(open(sys.argv[1], encoding="utf-8"))
w = 24 * ${C}; h = (max(y for x, y in pos.values()) + ${C})
out = Image.new("RGB", (w, h), (4, 10, 68))
for s, (x, y) in pos.items():
    try:
        im = Image.open(sys.argv[2] + s + ".webp").convert("RGBA")
    except FileNotFoundError:
        continue
    im.thumbnail((${C}, ${C}), Image.LANCZOS)
    out.paste(im, (x + (${C} - im.width) // 2, y + (${C} - im.height) // 2), im)
out.save(sys.argv[3], "WEBP", quality=82, method=6)
print(w, h)
`;
const script = await Deno.makeTempFile({ suffix: ".py" });
await Deno.writeTextFile(script, py);
await Deno.mkdir(new URL("../assets/dqm4/", import.meta.url), { recursive: true });
const out = await new Deno.Command("J:/Outil/IA/ComfyUI_windows_portable/python_embeded/python.exe", {
  args: ["-I", script, new URL("sprite.json", DIR).pathname.slice(1), ICO.pathname.slice(1), new URL("../assets/dqm4/sprite.webp", import.meta.url).pathname.slice(1)],
}).output();
console.log(new TextDecoder().decode(out.stdout).trim(), new TextDecoder().decode(out.stderr).trim(), `${icones.length} icônes`);
