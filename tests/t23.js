// Mobile (390 px) : aucune page ni onglet ne doit déborder en largeur. Captures dans dist/mob_*.png.
const url=f=>require('url').pathToFileURL(require('path').resolve(f)).href;
const {chromium}=require('playwright');
const VUES=[
 ['accueil','docs/index.html',[]],
 ['mw4','docs/mw4/index.html',['#tab-veille']],
 ['dqm3','docs/dqm3/index.html',['#tab-syn','[data-mode=plan]','[data-mode=ult]','#tab-tal','#tab-tips']],
 ['dqm4','docs/dqm4/index.html',['#tab-syn','[data-mode=plan]','[data-mode=ult]','#tab-tal','#tab-tips','#tab-tr']],
];
(async()=>{const b=await chromium.launch({});
const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true});const e=[];p.on('pageerror',x=>e.push(x.message));
const deborde=async(nom)=>{
  const r=await p.evaluate(()=>{const W=document.documentElement.clientWidth,l=[];
    for(const el of document.querySelectorAll('body *')){const b=el.getBoundingClientRect();if(b.width&&b.right>W+1&&getComputedStyle(el).position!=='fixed'){l.push((el.id?'#'+el.id:el.tagName.toLowerCase()+(el.className&&typeof el.className==='string'?'.'+el.className.split(' ')[0]:''))+' '+Math.round(b.right))}}
    return {sw:document.documentElement.scrollWidth,W,l:[...new Set(l)].slice(0,8)}});
  console.log(`${nom}: largeur ${r.sw}/${r.W}${r.sw>r.W?' DÉBORDE':''}${r.l.length?' | '+r.l.join(', '):''}`);
};
for(const [nom,f,clics] of VUES){
  await p.goto(url(f));await p.waitForTimeout(500);
  if(nom==='dqm3'||nom==='dqm4'){const m=p.locator('.mon .more').first();if(await m.count()){await m.click();await p.waitForTimeout(200);}}
  await deborde(nom);await p.screenshot({path:`dist/mob_${nom}.png`});
  for(const c of clics){await p.click(c);await p.waitForTimeout(250);
    if(c==='[data-mode=plan]'){await p.fill('#pt',nom==='dqm3'?'Barbarus':'Zenzard');await p.waitForTimeout(300);}
    const n=c.replace(/[^a-z]/g,'');await deborde(`${nom} ${n}`);await p.screenshot({path:`dist/mob_${nom}_${n}.png`});}
}
console.log(e);await b.close();})();
