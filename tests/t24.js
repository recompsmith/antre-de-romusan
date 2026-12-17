// Synchro entre appareils (Gist GitHub simulé) : un PC et un téléphone partagent les cases cochées et les traductions.
import { chromium } from "npm:playwright@1.64.1";
const gists = {}; let n = 0;
async function fauxGitHub(route) {
  const req = route.request(), url = new URL(req.url()), m = req.method();
  if (req.headers()["authorization"] !== "Bearer jeton-test") return route.fulfill({ status: 401, body: "{}" });
  const id = url.pathname.split("/")[2];
  const rep = (o) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(o) });
  if (m === "GET" && !id) return rep(Object.values(gists));
  if (m === "POST") { const b = JSON.parse(req.postData()); const g = { id: "g" + (++n), files: {} }; for (const [k, f] of Object.entries(b.files)) g.files[k] = { content: f.content }; gists[g.id] = g; return rep(g); }
  if (m === "GET") return rep(gists[id]);
  if (m === "PATCH") { const b = JSON.parse(req.postData()); for (const [k, f] of Object.entries(b.files)) gists[id].files[k] = { content: f.content }; return rep(gists[id]); }
}
const b = await chromium.launch();
let echec = 0; const ok = (c, t) => { console.log((c ? "OK  " : "ÉCHEC ") + t); if (!c) echec++; };
for (const page of ["dqm4", "dqm3"]) {
  for (const k of Object.keys(gists)) delete gists[k];
  const url = "file:///J:/Outil/Site-jeux/docs/" + page + "/index.html";
  const ouvrir = async (opt) => { const c = await b.newContext(opt); await c.route("https://api.github.com/**", fauxGitHub); const p = await c.newPage(); await p.goto(url); await p.waitForSelector(".mon"); return p; };
  const connecter = async (p) => { await p.click(".sync-btn"); await p.fill(".sync-dlg input", "jeton-test"); await p.click(".sync-ok"); };
  const pc = await ouvrir({ viewport: { width: 1280, height: 900 } });
  const tel = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await pc.locator('.mon input[data-k="o"]').nth(0).check(); await pc.locator('.mon input[data-k="o"]').nth(2).check();
  await connecter(pc); await pc.waitForFunction(() => /Synchronisé/.test(document.getElementById("sync").textContent));
  ok(Object.keys(gists).length === 1, page + " : Gist créé au premier branchement");
  await connecter(tel); await tel.waitForLoadState(); await tel.waitForFunction(() => /Synchronisé/.test(document.getElementById("sync")?.textContent || ""), null, { timeout: 15000 });
  await tel.waitForSelector(".mon");
  ok(await tel.locator(".mon.is-own").count() === 2, page + " : le téléphone récupère les 2 monstres cochés sur le PC");
  await tel.locator('.mon input[data-k="o"]').nth(5).check();
  await tel.waitForTimeout(2500); await tel.waitForFunction(() => /Synchronisé/.test(document.getElementById("sync").textContent));
  await pc.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await pc.waitForEvent("load", { timeout: 15000 }); await pc.waitForSelector(".mon");
  ok(await pc.locator(".mon.is-own").count() === 3, page + " : le PC voit le monstre coché sur le téléphone");
  await pc.context().close(); await tel.context().close();
}
await b.close();
if (echec) { console.error(echec + " échec(s)"); Deno.exit(1); } else console.log("t24 : tout est bon");
