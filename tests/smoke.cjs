// Optional integration check. Requires Playwright, sharp and a local Chrome installation.
const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const sharp=require("sharp");
const demo=pathToFileURL(require("node:path").join(__dirname,"../demo/index.html")).href;
async function fixture(width,height) {
  const buffer=await sharp({create:{width,height,channels:3,background:"#d34878"}}).png().toBuffer();
  return {name:"color.png",mimeType:"image/png",buffer};
}
(async()=>{
const browser=await chromium.launch({channel:"chrome",headless:true,args:["--enable-unsafe-swiftshader"]});
try {
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(12000);
const errors=[];
page.on("pageerror",error=>errors.push(error.message));
page.on("console",m=>{if(m.type()==='error')errors.push(m.text())});
page.on("request",r=>{if (/^https?:/i.test(r.url())) errors.push("Unexpected network request")});
await page.goto(demo);
await page.waitForFunction(()=>ready&&!dirty);
assert.equal(await page.locator("#strip button").count(),6);
assert.ok(await page.evaluate(()=>Array.from(document.querySelectorAll("#strip img")).every(img=>img.naturalWidth>0)));
const click=selector=>page.locator(selector).click();
const settle=async()=>{await page.waitForFunction(()=>!dirty);assert.equal(await page.evaluate(()=>engine.gl.getError()),0)};
const state=()=>page.evaluate(()=>[current().blurRadius,current().chromaticFringingIntensity,current().distortionStrength,+time.t.toFixed(4),$('progress').textContent.slice(-7)]);
const set=(id,v)=>page.evaluate(([id,v])=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input"))},[id,v]);
const drag=async(x,y,dx,dy)=>{
 const b=await page.locator("#screen").boundingBox();
 const px=b.x+x*b.width,py=b.y+y*b.height;
 await page.mouse.move(px,py);
 await page.mouse.down();
 await page.mouse.move(px+dx,py+dy,{steps:5});
 await page.mouse.up();
 await settle();
};
assert.deepEqual((await state()).slice(0,3),[10,-80,0]);
await click('#presets button:nth-child(2)');
await set('timeline',.7);await settle();assert.deepEqual((await state()).slice(0,3),[24,0,1]);assert.equal((await state())[4],"p 1.083");
await set("curve","out");await set("timeline",.5);await settle();assert.ok((await state())[4].endsWith("-0.052"));
for(let i of [3,4,1]){
  await click('#presets button:nth-child('+i+')');
  await set("timeline",1);await settle();assert.deepEqual((await state()).slice(0,3),i===1?[10,-80,0]:[30,-80,2.5]);
}
await click('#modes button:nth-child(2)');await drag(.5,.5,150,0);
assert.ok(await page.evaluate(()=>frame.split>.6));
await drag(.34,.33,45,20);
assert.ok(await page.evaluate(()=>current().x>.08));
await click('#brush');await drag(.22,.42,135,80);await click('#done');
assert.equal(await page.evaluate(()=>frame.painted),true);
await click('#modes button:nth-child(3)');
await click('#rawMask');await settle();
await click('#modes button:nth-child(1)');
await page.locator("summary").last().click();
await page.locator("#settings select").last().selectOption("1");
await settle();
await page.locator("#targetFile").setInputFiles(await fixture(800,600));
await page.waitForFunction(()=>frame.hasTarget);
await set('crossfade',.7);await settle();
await click('#removeTarget');
const alpha=Buffer.from([0,0,0,0,0,0,0,2,0,0,0,8,0,0,0,10]);
const png=await sharp(alpha,{raw:{width:4,height:1,channels:4}}).png().toBuffer();
await page.locator("#flagFile").setInputFiles({name:'mask.png',mimeType:'image/png',buffer:png});
await page.waitForFunction(()=>frame.hasFlags);
await click("#center");
await set("maskBlurRadius",0);await set("semanticMaskBlurRadius",0);await settle();
const values=await page.evaluate(()=>{
 let a=new Uint8Array(4),gl=engine.gl;
 return [200,600,1000,1400].map(x=>{gl.readPixels(x,450,1,1,gl.RGBA,gl.UNSIGNED_BYTE,a);return a[0]});
});
console.log('T*(1-S) test',values);assert.deepEqual(values,[255,0,0,0]);
await click("#reset");
await page.locator("#file").setInputFiles(await fixture(600,800));
await page.waitForFunction(()=>screen.width<screen.height);
await settle();

const dl=page.waitForEvent("download");await click("#export");let file=await dl;assert.equal((await sharp(await file.path()).metadata()).width,600);
await page.setViewportSize({width:390,height:844});
await click('#strip button:first-child');await page.waitForFunction(()=>screen.width>screen.height);await settle();
await page.waitForFunction(()=>document.querySelector("#screen").getBoundingClientRect().right<=390);
const b=await page.locator("#screen").boundingBox();console.log("mobile image",b);
assert.ok(b.x+b.width<=390);
assert.deepEqual(errors,[]);console.log("Smoke test passed");
} finally {await browser.close()}
})();
