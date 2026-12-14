// Node >=22, Chromium executable; serve docs/morse-lab with HTTP.
// Run: node tests/morse-lab-browser.mjs http://127.0.0.1:8765/morse-lab/
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
const url=process.argv[2];
assert(url,'URL required');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
const port=await freePort();
const cache=process.env.CHROMIUM_TEST_PROFILE_ROOT||join(homedir(),'snap/chromium/common');
mkdirSync(cache,{recursive:true});
const profile=mkdtempSync(join(cache,'morse-test-'));
const chrome=spawn(process.env.CHROMIUM||'chromium',['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let ws;
try{
 let pages;
 for(let i=0;i<80;i++){try{pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();if(pages.some(p=>p.type==='page'))break}catch{}await sleep(250)}
 assert(pages?.some(p=>p.type==='page'),'Chromium CDP startup');
 ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+' '+m.params.exceptionDetails.exception?.description)});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const click=async selector=>{const {x,y}=await ev('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});};
 const sel=(id,value)=>ev('(()=>{let e=document.getElementById('+JSON.stringify(id)+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("change",{bubbles:true}))})()');
 const input=(id,value)=>ev('(()=>{let e=document.getElementById('+JSON.stringify(id)+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("input",{bubbles:true}))})()');
 const q=()=>ev('document.querySelector("#questionNo").textContent');
 const answer=()=>ev('[...document.querySelectorAll("#morse .morse-token")].map(t=>(t.querySelector(".word-sep")?" ":"")+(t.querySelector(".solution-char")?.textContent||"")).join("")');
 await send('Page.enable');await send('Runtime.enable');
 await send('Page.addScriptToEvaluateOnNewDocument',{source:'window.__originalRandom=Math.random;window.__audioProbe={osc:0,gains:[],targets:[]};const mp=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__mediaProbe=this;return mp.call(this)};window.__sessionTypes=[];Object.defineProperty(navigator,"audioSession",{configurable:true,value:{get type(){return window.__sessionTypes.at(-1)||"auto"},set type(v){window.__sessionTypes.push(v)}}});const ac=AudioContext.prototype;const cg=ac.createGain;ac.createGain=function(){const n=cg.call(this);window.__audioProbe.gains.push(n);return n};const co=ac.createOscillator;ac.createOscillator=function(){window.__audioProbe.osc++;return co.call(this)};const st=AudioParam.prototype.setTargetAtTime;AudioParam.prototype.setTargetAtTime=function(...a){window.__audioProbe.targets.push(a[0]);return st.apply(this,a)};'});
 const viewport=async (width,height,mobile)=>{await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile,screenWidth:width,screenHeight:height});await sleep(80)};
 await viewport(390,700,true);await send('Page.navigate',{url});for(let i=0;i<80;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 assert(await ev('document.querySelector("#morse").children.length>0'),'initial problem');
 assert.equal(await ev('document.querySelector("#referencePanel").hidden'),true);
 // Directly reachable character controls and compatibility transitions from initial word mode.
 assert.equal(await ev('document.querySelector("#category").value'),'auto');assert.equal(await ev('document.querySelector("#category").title'),'英単語');
 assert(await ev('[...document.querySelectorAll("#types input")].every(e=>e.getBoundingClientRect().height>0)'));
 assert.equal(await ev('document.querySelector("#types input[value=letters]").checked'),true);
 await click('#types input[value=numbers]');
 assert.equal(await ev('document.querySelector("#category").value'),'auto');assert.equal(await ev('document.querySelector("#category").title'),'任意文字列');
 assert.equal(await ev('document.querySelectorAll("#category option").length'),2);
 await click('#types input[value=numbers]');
 assert.equal(await ev('document.querySelector("#category").title'),'英単語');
 await sel('category','auto');

 // Actual layout, not just declarations: each heading above its own controls; adjacent groups share a top and have a divider.
 for(const [w,h,m] of [[320,568,true],[360,640,true],[390,700,true],[1280,720,false]]){
   await viewport(w,h,m);
   const geo=await ev('(()=>{const groups=[...document.querySelectorAll(".controls>.control-group")],b=groups.map(g=>g.getBoundingClientRect());return {horizontal:b.slice(0,4).every((r,i)=>!i||(r.left>=b[i-1].right-1&&Math.abs(r.top-b[0].top)<1)),vertical:groups.every(g=>g.children[0].getBoundingClientRect().bottom<=g.children[1].getBoundingClientRect().top+1),divided:groups.slice(1,4).every(g=>parseFloat(getComputedStyle(g).borderLeftWidth)>0),inside:groups.every(g=>g.scrollWidth<=g.clientWidth+1),page:document.documentElement.scrollWidth<=innerWidth,icons:[...document.querySelectorAll("#modes button,#types label")].every(g=>g.querySelector("svg")&&!g.textContent.trim()),rangeInSettings:document.querySelector("#settingsDialog").contains(document.querySelector("#randomRange"))}})()');
   assert(geo.horizontal&&geo.vertical&&geo.divided&&geo.inside&&geo.page&&geo.icons&&geo.rangeInSettings,JSON.stringify({w,geo}));
 }
 await viewport(390,700,true);
 const iconPoint=await ev('(()=>{const r=document.querySelector("[data-mode=audio]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',...iconPoint});await sleep(80);
 assert.equal(await ev('document.querySelector("#controlTooltip").textContent'),'音声');assert.equal(await ev('document.querySelector("#controlTooltip").hidden'),false);
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1,y:1});
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[iconPoint]});await sleep(650);
 assert.equal(await ev('document.querySelector("#controlTooltip").hidden'),false);
 await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await sleep(80);
 assert.equal(await ev('document.querySelector("[data-mode=text]").getAttribute("aria-pressed")'),'true');
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 console.log('horizontal setting groups / icon hover and long press: PASS');
 // Mobile keyboard-sized visual area, real tap and text input; no zoom restriction.
 for(const [w,h] of [[390,360],[360,300],[320,300]]){
   await viewport(w,h,true);await ev('window.scrollTo(0,0)');await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
   const g=await ev('(()=>{const r=document.querySelector("#answer").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,top:r.top,bottom:r.bottom,font:parseFloat(getComputedStyle(document.querySelector("#answer")).fontSize),checkBottom:document.querySelector("#check").getBoundingClientRect().bottom,signalTop:document.querySelector(".signal").getBoundingClientRect().top,signalBottom:document.querySelector(".signal").getBoundingClientRect().bottom,controlsTop:document.querySelector(".controls").getBoundingClientRect().top,scale:visualViewport.scale}})()');
   assert(g.font>=18&&g.top>=0&&g.bottom<=175&&g.checkBottom<h&&g.signalBottom<h&&g.controlsTop>g.bottom,JSON.stringify(g));
   await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:g.x,y:g.y}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await send('Input.insertText',{text:'A'});
   assert(await ev('document.activeElement.id==="answer" && document.querySelector("#answer").value.endsWith("A")'));
   assert.equal(await ev('visualViewport.scale'),g.scale);
   assert(await ev('(()=>{const r=document.querySelector("#answer").getBoundingClientRect();return r.top>=0&&r.bottom<=visualViewport.height})()'));
   await ev('document.querySelector("#answer").blur();document.querySelector("#answer").value=""');
 }
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});await viewport(390,700,true);
 assert(!/maximum-scale|user-scalable/i.test(await ev('document.querySelector("meta[name=viewport]").content')));
 console.log('keyboard-sized viewport focus cases: 3');
 await input('answer','DRAFT');const first=await q();
 await click('#referenceTab');assert.equal(await ev('document.querySelectorAll(".ref").length'),50);
 for(const [group,count] of Object.entries({letters:26,numbers:10,symbols:14}))assert.equal(await ev('document.querySelectorAll(".ref-list[data-group='+group+'] .ref").length'),count);
 await click('#practiceTab');assert.equal(await ev('document.querySelector("#answer").value'),'DRAFT');assert.equal(await q(),first);
 await click('#settingsOpen');assert.equal(await ev('document.querySelector("#settingsDialog").open'),true);await input('pitch','725');await click('#settingsClose');assert.equal(await ev('document.querySelector("#answer").value'),'DRAFT');
 await sel('category','auto');assert.equal(await ev('document.querySelector("#characterSetting").hidden'),false);assert.equal(await q(),first);
 // All nonempty sets, fixed length, no unsupported chars, no loss of last checkbox.
 for(let mask=1;mask<8;mask++){
  await ev('(()=>{const cs=[...document.querySelectorAll("#types input")];for(let i=0;i<3;i++)if(('+mask+'>>i)&1)if(!cs[i].checked)cs[i].click();for(let i=0;i<3;i++)if(!(('+mask+'>>i)&1))if(cs[i].checked)cs[i].click()})()');
  assert.equal(await ev('document.querySelector("#category").title'),mask===1?'英単語':'任意文字列');
  await sel('length','10');
  for(let j=0;j<4;j++){await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');const a=await answer();assert.equal(a.length,10);for(const ch of a){const bit=/[A-Z]/.test(ch)?1:/[0-9]/.test(ch)?2:4;assert(mask&bit,'type mask '+mask+' '+ch)}}
 }
 await ev('(()=>{const cs=[...document.querySelectorAll("#types input")];for(const e of cs)if(e.checked)e.click()})()');
 assert.equal(await ev('document.querySelectorAll("#types input:checked").length'),1);
 await sel('length','random');let lengths=new Set();
 for(let j=0;j<80;j++){await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');const a=await answer();assert(a.length>=1&&a.length<=20);lengths.add(a.length)}
 assert(lengths.size>=5,'random length variation');
 await ev('(()=>{const cs=[...document.querySelectorAll("#types input")];if(!cs[0].checked)cs[0].click();for(let i=1;i<3;i++)if(cs[i].checked)cs[i].click()})()');
 // Expanded bank and exhaustive fixed-length draw: no repeats until exhaustion.
 await sel('category','auto');
 const bank=await ev('import("./word-bank.mjs").then(({WORDS})=>({count:WORDS.length,unique:new Set(WORDS).size,valid:WORDS.every(w=>/^[A-Z]{3,11}$/.test(w)),counts:Object.fromEntries(Array.from({length:9},(_,i)=>[i+3,WORDS.filter(w=>w.length===i+3).length]))}))');
 assert.equal(bank.count,7359);assert.equal(bank.unique,bank.count);assert(bank.valid);
 assert.deepEqual(bank.counts,{'3':334,'4':728,'5':1001,'6':1142,'7':1182,'8':1037,'9':878,'10':640,'11':417});
 await sel('length','4');assert(await ev('document.querySelector("#settingsDialog").contains(document.querySelector("#randomRange"))'));
 const cycle=await ev('(async()=>{const {WORDS}=await import("./word-bank.mjs");const remaining=new Set(WORDS.filter(w=>w.length===4));const draws=[];let diversity=true;for(let i=0;i<=728;i++){if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click();const w=[...document.querySelectorAll("#morse .morse-token")].map(t=>(t.querySelector(".word-sep")?" ":"")+(t.querySelector(".solution-char")?.textContent||"")).join("");if(i<728){if(draws.length&&[...remaining].some(x=>x[0]!==draws.at(-1)[0])&&w[0]===draws.at(-1)[0])diversity=false;remaining.delete(w)}draws.push(w)}return {count:new Set(draws.slice(0,728)).size,remaining:remaining.size,diversity,boundary:draws[727]!==draws[728],initialBoundary:draws[727][0]!==draws[728][0]}})()');
 assert.deepEqual(cycle,{count:728,remaining:0,diversity:true,boundary:true,initialBoundary:true});
 // Independent, inclusive random ranges, equal bounds, crossing, draft preservation.
 await sel('length','random');assert(await ev('!document.querySelector(".controls").contains(document.querySelector("#randomRange"))'));
 await sel('wordLengthMin','6');await sel('wordLengthMax','8');
 const sampled=await ev('(()=>{const out=[];for(let i=0;i<90;i++){if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click();out.push([...document.querySelectorAll("#morse .morse-token")].map(t=>(t.querySelector(".word-sep")?" ":"")+(t.querySelector(".solution-char")?.textContent||"")).join(""))}return out})()');
 assert(sampled.every(w=>/^[A-Z]{6,8}$/.test(w)));assert.equal(new Set(sampled).size,sampled.length);assert.equal(new Set(sampled.map(w=>w.length)).size,3);
 await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click()');await input('answer','DRAFT');const rangeQuestion=await q();
 await sel('wordLengthMin','9');assert.equal(await ev('document.querySelector("#wordLengthMax").value'),'9');
 assert.equal(await q(),rangeQuestion);assert.equal(await ev('document.querySelector("#answer").value'),'DRAFT');
 await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');assert.equal((await answer()).length,9);
 await sel('wordLengthMax','5');assert.equal(await ev('document.querySelector("#wordLengthMin").value'),'5');
 await click('#types input[value=numbers]');await sel('category','auto');await sel('length','random');
 assert.equal(await ev('document.querySelector("#lengthMin").value'),'1');assert.equal(await ev('document.querySelector("#lengthMax").value'),'20');
 await sel('lengthMin','2');await sel('lengthMax','4');
 const strings=await ev('(()=>{const out=[];for(let i=0;i<60;i++){if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click();out.push([...document.querySelectorAll("#morse .morse-token")].map(t=>(t.querySelector(".word-sep")?" ":"")+(t.querySelector(".solution-char")?.textContent||"")).join(""))}return out})()');
 assert(strings.every(w=>/^[A-Z0-9]{2,4}$/.test(w)));assert.equal(new Set(strings.map(w=>w.length)).size,3);
 await viewport(320,568,true);await click('#settingsOpen');assert(await ev('(()=>{const r=document.querySelector("#randomRange").getBoundingClientRect(),a=document.querySelector("#lengthMin").getBoundingClientRect(),b=document.querySelector("#lengthMax").getBoundingClientRect();return a.width>0&&b.width>0&&a.right<b.left&&b.right<=r.right&&document.documentElement.scrollWidth<=innerWidth})()'));
 await click('#settingsClose');await viewport(390,700,true);
 assert.equal(await ev('document.querySelector("#wordLengthMin").value'),'5');assert.equal(await ev('document.querySelector("#wordLengthMax").value'),'5');
 await sel('wordLengthMin','3');await sel('wordLengthMax','11');
 await sel('category','auto');assert.equal(await ev('document.querySelector("#lengthMin").value'),'2');assert.equal(await ev('document.querySelector("#lengthMax").value'),'4');await sel('lengthMin','1');await sel('lengthMax','20');
 await click('#types input[value=numbers]');await sel('category','auto');await sel('length','random');let wordLengths=new Set();
 for(let j=0;j<25;j++){await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');const a=await answer();assert(/^[A-Z]{3,}$/.test(a));wordLengths.add(a.length)}
 assert(wordLengths.size>=2);
 await sel('category','phrases');assert(await ev('document.querySelector("#settingsDialog").contains(document.querySelector("#randomRange"))'));assert(await ev('document.querySelector("#lengthSetting").hidden'));assert.equal(await ev('document.querySelector("#characterSetting").hidden'),false);
 for(let i=0;i<12;i++){await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');assert(/^[A-Z ]+$/.test(await answer()),'phrase respects letters-only selection')}
 await ev('(()=>{const cs=[...document.querySelectorAll("#types input")];if(!cs[1].checked)cs[1].click();if(!cs[2].checked)cs[2].click();if(cs[0].checked)cs[0].click()})()');
 assert.equal(await ev('document.querySelector("#category").value'),'phrases');
 for(let i=0;i<5;i++){await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');assert(!/[A-Z]/.test(await answer()),'phrase respects digits/symbols selection')}
 await click('#types input[value=numbers]');
 assert.equal(await ev('document.querySelector("#category").value'),'auto');assert.equal(await ev('document.querySelector("#category").title'),'任意文字列');
 assert(await ev('document.querySelector("#category option[value=phrases]").disabled'));

 await sel('category','auto');await sel('length','10');await ev('(()=>{const cs=[...document.querySelectorAll("#types input")];if(!cs[2].checked)cs[2].click();for(let i=0;i<2;i++)if(cs[i].checked)cs[i].click();if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click()})()');
 const layouts=[];
 for(const [w,h,m] of [[390,700,true],[375,667,true],[360,640,true],[390,844,true],[1280,720,false],[844,390,true]]){
  await viewport(w,h,m);const v=await ev('(()=>{const d=document.documentElement;const n=document.querySelector("#next").getBoundingClientRect();const feedback=document.querySelector("#feedback").getBoundingClientRect();return {width:d.scrollWidth,height:d.scrollHeight,viewport:innerHeight,bottom:Math.round(Math.max(n.bottom,feedback.bottom,document.querySelector(".controls").getBoundingClientRect().bottom)),horizontal:d.scrollWidth>innerWidth}})()');layouts.push({w,h,...v});assert(!v.horizontal,'horizontal overflow '+w);if(h>=640)assert(v.bottom<=h,'practice controls offscreen '+JSON.stringify(v))
 }
 // Exhaustively exercise every existing phrase with deterministic selection.
 const phraseSource=await (await fetch(url)).text();
 const phrases=JSON.parse(phraseSource.match(/const PHRASES=(\[.*?\]);/)[1]);assert(phrases.length>=200&&new Set(phrases).size===phrases.length);
 await ev('(()=>{for(const e of document.querySelectorAll("#types input"))if(!e.checked)e.click()})()');
 await sel('category','phrases');
 // Deterministic draw, exhaustive cycle plus geometry on the original and longest examples.
 let phraseCases=0;
 const geometrySamples=new Set([...phrases.slice(0,30),...phrases.toSorted((a,b)=>b.length-a.length).slice(0,20)]);
 const seenPhrases=new Set();
 await ev('Math.random=()=>0');
 for(let i=0;i<phrases.length;i++){
   await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();document.querySelector("#reveal").click()');
   const phrase=await answer();assert(phrases.includes(phrase)&&!seenPhrases.has(phrase),'phrase cycle repeat or unknown: '+phrase);seenPhrases.add(phrase);
   if(!geometrySamples.has(phrase))continue;
   for(const [w,h,m] of [[320,568,true],[360,640,true],[390,700,true],[844,390,true],[1280,720,false]]){
     await viewport(w,h,m);
     const geo=await ev('(()=>{const host=document.querySelector("#morse"),signal=document.querySelector(".signal").getBoundingClientRect(),actions=document.querySelector(".actions").getBoundingClientRect(),tokens=[...host.querySelectorAll(".morse-token")],bounds=tokens.map(x=>x.getBoundingClientRect()),seps=[...host.querySelectorAll(".word-sep")];return {count:tokens.length,seps:seps.length,attached:seps.every(x=>x.nextElementSibling?.classList.contains("morse-pair")&&Math.abs(x.getBoundingClientRect().top-x.nextElementSibling.getBoundingClientRect().top)<25),inside:bounds.every(r=>r.left>=signal.left&&r.right<=signal.right&&r.top>=signal.top&&r.bottom<=signal.bottom),overlap:signal.bottom>actions.top,horizontal:document.documentElement.scrollWidth>innerWidth}})()');
     assert.equal(geo.count,phrase.replaceAll(' ','').length);assert.equal(geo.seps,phrase.split(' ').length-1);assert(geo.attached&&geo.inside&&!geo.overlap&&!geo.horizontal,JSON.stringify({phrase,w,h,geo}));phraseCases++;
   }
 }
 assert.equal(seenPhrases.size,phrases.length);
 await ev('Math.random=window.__originalRandom||Math.random');
 await sel('category','auto');await sel('length','10');await ev('if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click()');
 console.log('word bank, no-repeat cycle and bounded random lengths:',JSON.stringify({bank,cycle,wordRange:sampled.length,characterRange:strings.length}));
 console.log('phrase layout cases:',phraseCases);
 await viewport(390,700,true);await click('[data-mode="audio"]');await sleep(160);assert(await ev('document.querySelector("#morse").hidden'));assert(await ev('window.__audioProbe.osc>0'),'oscillator started');assert.equal(await ev('document.querySelector("#stop").disabled'),false);assert.equal(await ev('document.querySelector("#audioStatus").textContent'),'');
 const osc=await ev('window.__audioProbe.osc');
 await click('#volumeToggle');assert.equal(await ev('document.querySelector("#volumePanel").hidden'),false);
 await input('volume','65');await sleep(80);assert.equal(await ev('window.__audioProbe.targets.at(-1)'),.65);
 await click('#mute');await sleep(60);assert.equal(await ev('window.__audioProbe.targets.at(-1)'),0);
 await click('#mute');await sleep(60);assert.equal(await ev('window.__audioProbe.targets.at(-1)'),.65);assert.equal(await ev('window.__audioProbe.osc'),osc);assert.equal(await ev('document.querySelector("#volume").value'),'65');
 await click('#stop');assert(await ev('document.querySelector("#stop").disabled'));assert.equal(await ev('document.querySelector("#audioStatus").textContent'),'');
 await click('#reveal');assert.equal(await ev('document.querySelector("#morse").hidden'),false);
 await click('#referenceTab');await click('.ref');await sleep(120);assert(await ev('window.__audioProbe.osc>'+osc));await click('#refStop');
 assert.equal(await ev('document.querySelector("#refStatus").textContent'),'');
 let refCases=0;
 for(const [w,h,m] of [[320,568,true],[360,640,true],[390,700,true],[1280,720,false]]){
  await viewport(w,h,m);
  assert(await ev('(()=>{const a=document.querySelector(".ref-numbers").getBoundingClientRect(),b=document.querySelector(".ref-symbols").getBoundingClientRect();return a.right<=b.left+1&&Math.abs(a.top-b.top)<1})()'),'numbers and symbols adjacent');
  for(const group of ['letters','numbers','symbols']){

   const geo=await ev('(()=>{const refs=[...document.querySelectorAll(".ref-list[data-group='+group+'] .ref")];return {count:refs.length,columns:new Set(refs.map(e=>Math.round(e.getBoundingClientRect().left))).size,vertical:refs.every((e,i)=>i===0||(e.getBoundingClientRect().top>=refs[i-1].getBoundingClientRect().bottom-0.5||e.getBoundingClientRect().left>=refs[i-1].getBoundingClientRect().right-0.5)),inside:refs.every(e=>{const r=e.getBoundingClientRect(),a=e.firstElementChild.getBoundingClientRect(),b=e.lastElementChild.getBoundingClientRect();return a.left>=r.left&&a.right<=b.left&&b.right<=r.right}),horizontal:document.documentElement.scrollWidth>innerWidth}})()');
   assert.equal(geo.count,{letters:26,numbers:10,symbols:14}[group]);assert(geo.vertical&&geo.inside&&!geo.horizontal&&(group!=='letters'||geo.columns>=2),JSON.stringify({w,group,geo}));refCases++;if(group==='letters')console.log('letter columns at '+w+'px: '+geo.columns);
  }
 }
 await viewport(390,700,true);await input('speed','40');await click('.ref');await sleep(850);
 assert(await ev('document.querySelector("#refStop").disabled'),'natural completion disables stop');
 assert.equal(await ev('document.querySelector("#refStatus").textContent'),'');
 assert.equal(await ev('document.querySelector("#refStatus").getClientRects().length'),0);
 await click('#practiceTab');
 assert.equal(await ev('document.querySelectorAll("#signalHint,#accuracy,#wave").length'),0);
 await click('#referenceTab');await sel('refSort','length');assert(await ev('(()=>{const a=[...document.querySelectorAll(".ref-letters .ref span")].map(e=>e.textContent.length);return a.every((v,i)=>!i||v>=a[i-1])})()'));await sel('refSort','dictionary');await click('#practiceTab');console.log('reference layout cases:',refCases);
 await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 assert.equal(await ev('document.querySelector("#volume").value'),'65');
 assert.equal(await ev('navigator.audioSession.type'),'ambient');
 await click('#settingsOpen');
 await click('[data-theme-mode="dark"]');assert.equal(await ev('document.documentElement.dataset.theme'),'dark');assert.equal(await ev('getComputedStyle(document.documentElement).colorScheme'),'dark');
 await click('[data-theme-mode="light"]');assert.equal(await ev('getComputedStyle(document.documentElement).colorScheme'),'light');
 await click('[data-theme-mode="system"]');assert.equal(await ev('document.documentElement.dataset.theme||""'),'');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});assert.equal(await ev('getComputedStyle(document.documentElement).colorScheme'),'dark');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});assert.equal(await ev('getComputedStyle(document.documentElement).colorScheme'),'light');
 await click('[data-theme-mode="dark"]');
 await sel('audioMode','background');assert.equal(await ev('navigator.audioSession.type'),'ambient','exclusive session only on actual play');
 await click('#settingsClose');await click('#play');await sleep(350);
 assert.equal(await ev('navigator.audioSession.type'),'playback');assert(await ev('window.__mediaProbe instanceof HTMLAudioElement && window.__mediaProbe.currentTime>0 && Number.isFinite(window.__mediaProbe.duration) && window.__mediaProbe.duration>0 && window.__mediaProbe.src.startsWith("blob:")'),'actual finite media playback');
 assert.equal(await ev('document.querySelector("#stop").disabled'),false);
 await click('#stop');assert.equal(await ev('window.__mediaProbe.paused'),true);assert.equal(await ev('navigator.audioSession.type'),'ambient');await ev('window.__originalMediaPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return Promise.reject(new Error("test rejection"))}');await click('#play');await sleep(100);assert(await ev('document.querySelector("#audioStatus").textContent.includes("再生できません")'));assert(await ev('document.querySelector("#stop").disabled'));assert.equal(await ev('navigator.audioSession.type'),'ambient');await ev('HTMLMediaElement.prototype.play=window.__originalMediaPlay');assert(await ev('document.querySelector("#stop").disabled'));
 await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 assert.equal(await ev('document.documentElement.dataset.theme'),'dark');
 assert.equal(await ev('document.querySelector("#audioMode").value'),'background');
 assert.equal(await ev('navigator.audioSession.type'),'ambient');
 await click('#settingsOpen');await sel('audioMode','mix');await click('[data-theme-mode="system"]');await click('#settingsClose');
 assert.equal(await ev('navigator.audioSession.type'),'ambient');
 // Exercise early platform-specific viewport policy in fresh documents.
 const baseViewport='width=device-width,initial-scale=1,viewport-fit=cover';
 const appleViewport=baseViewport+',maximum-scale=1';
 const platforms=[
  {ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 Version/27.2 Mobile/15E148 Safari/604.1',platform:'iPhone',touch:1,expected:appleViewport},
  {ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.2 Safari/605.1.15',platform:'MacIntel',touch:5,expected:appleViewport},
  {ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/27.2 Safari/605.1.15',platform:'MacIntel',touch:0,expected:baseViewport},
  {ua:'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/145.0 Mobile Safari/537.36',platform:'Linux armv8l',touch:5,expected:baseViewport}
 ];
 for(const p of platforms){
  await send('Network.setUserAgentOverride',{userAgent:p.ua,platform:p.platform});
  await send('Emulation.setTouchEmulationEnabled',p.touch?{enabled:true,maxTouchPoints:p.touch}:{enabled:false});
  await send('Page.reload');
  for(let i=0;i<60;i++){if(await ev('navigator.userAgent==='+JSON.stringify(p.ua)+' && document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
  const readViewport=()=>ev('document.querySelector("meta[name=viewport]").content');
  assert.equal(await readViewport(),p.expected,p.platform+' viewport policy');
  assert.equal(await ev('parseFloat(getComputedStyle(document.querySelector("#answer")).fontSize)'),18);
  for(let j=0;j<2;j++){
   await click('#answer');await send('Input.insertText',{text:'X'});
   assert(await ev('document.activeElement.id==="answer" && document.querySelector("#answer").value.endsWith("X")'));
   assert.equal(await readViewport(),p.expected);
   await ev('document.querySelector("#answer").blur()');
  }
 }
 console.log('platform viewport policy and repeated editable focus: 4 cases');
 // Fresh practice session: verify real Enter/touch navigation and no blur/disable.
 const reset=await send('Page.addScriptToEvaluateOnNewDocument',{source:'try{localStorage.removeItem("morse-lab-session-v2")}catch{}'});
 await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:reset.identifier});
 await viewport(390,360,true);
 await ev('window.__answerNode=document.querySelector("#answer");window.__answerBlurs=0;window.__answerNode.addEventListener("blur",()=>window.__answerBlurs++)');
 const decode=()=>ev('(()=>{const map=Object.fromEntries([...document.querySelectorAll("#referenceGrid .ref")].map(b=>[b.lastElementChild.textContent,b.firstElementChild.textContent]));return [...document.querySelectorAll("#morse .symbol-group")].map(e=>map[e.textContent]).join("")})()');
 const focused=()=>ev('document.activeElement===window.__answerNode && document.querySelector("#answer")===window.__answerNode && !window.__answerNode.disabled && window.__answerBlurs===0');
 const enter=async()=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})};
 const tap=async selector=>{const pos=await ev('(()=>{const r=document.querySelector('+JSON.stringify(selector)+').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[pos]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})};
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await tap('#answer');const initial=await decode();assert.equal(initial.length,3);
 assert(await ev('document.querySelector("#previous").disabled && document.querySelector("#next").disabled'));
 assert(await ev('(()=>{const n=document.querySelector("#questionNo"),p=document.querySelector("#previous"),r=document.querySelector("#next");return n.previousElementSibling===p&&n.nextElementSibling===r&&p.textContent==="◀"&&r.textContent==="▶"&&p.getBoundingClientRect().right<=n.getBoundingClientRect().left&&n.getBoundingClientRect().right<=r.getBoundingClientRect().left})()'));
 assert(await ev('(()=>{const f=document.querySelector("#feedback");return f.closest(".signal")&&f.getClientRects().length===0&&document.querySelector("#play").textContent==="▶"&&document.querySelector("#stop").textContent==="■"&&document.querySelector("#refStop").textContent==="■"})()'));
 await tap('#next');await ev('document.querySelector("#next").dispatchEvent(new MouseEvent("click",{bubbles:true}))');assert.equal(await q(),'第 1 問');assert(await focused());
 await enter();assert.equal(await q(),'第 1 問');assert(await ev('document.querySelector("#next").disabled'));
 await send('Input.insertText',{text:'ZZZZ'});await tap('#check');
 assert(await focused());assert.equal(await q(),'第 1 問');assert.equal(await ev('document.querySelector("#answer").value'),'');assert.equal(await ev('document.querySelector("#feedback").textContent'),'不正解');assert.equal(await ev('document.querySelector("#score").textContent'),'0 / 1');assert.equal(await ev('document.querySelector("#next").disabled'),false);
 await send('Input.insertText',{text:initial});await enter();assert.equal(await q(),'第 1 問');await sleep(350);
 assert(await focused());assert.equal(await q(),'第 2 問');assert.equal(await ev('document.querySelector("#answer").value'),'');assert.equal(await ev('document.querySelector("#score").textContent'),'1 / 1');
 const second=await decode();assert(second&&second!==initial);assert(await ev('document.querySelector("#next").disabled && document.querySelector("#feedback").getClientRects().length===0'));
 await send('Input.insertText',{text:'DRAFT'});await tap('#previous');assert(await focused());assert.equal(await q(),'第 1 問');assert.equal(await decode(),initial);
 await tap('#next');assert(await focused());assert.equal(await decode(),second);assert.equal(await ev('document.querySelector("#answer").value'),'DRAFT');assert(await ev('document.querySelector("#next").disabled'));await tap('#next');assert.equal(await q(),'第 2 問');
 await input('answer',second);await enter();await sleep(350);assert(await focused());assert.equal(await q(),'第 3 問');assert.equal(await ev('document.querySelector("#score").textContent'),'2 / 2');
 const third=await decode();await tap('#previous');assert.equal(await decode(),second);await input('answer',second);await enter();await sleep(350);assert.equal(await decode(),third);assert.equal(await ev('document.querySelector("#score").textContent'),'2 / 2');assert(await focused());
 // Explicit reveal keeps focus, current question and first-attempt count stable.
 await input('answer',third[0]+'0000');await enter();assert(await focused());assert.equal(await answer(),third[0]+'●●');assert.equal(await ev('document.querySelector(".signal").dataset.result'),'bad');
 await input('answer','0000');await enter();assert.equal(await answer(),'●●●');await input('answer','0000');await enter();assert.equal(await answer(),third);
 await tap('#reveal');assert(await focused());assert.equal(await answer(),third);assert.equal(await q(),'第 3 問');assert.equal(await ev('document.querySelector("#score").textContent'),'2 / 3');assert(await ev('!document.querySelector("#next").disabled && document.querySelector(".signal").contains(document.querySelector("#feedback")) && document.querySelector("#feedback").classList.contains("solution")'));
 await tap('#reveal');assert.equal(await ev('document.querySelector("#score").textContent'),'2 / 3');await tap('#previous');await tap('#next');assert.equal(await answer(),third);assert(await focused());
 // IME composition must not submit; native input remains usable.
 await ev('document.querySelector("#answer").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",isComposing:true,bubbles:true,cancelable:true}))');
 assert.equal(await q(),'第 3 問');assert(await focused());await tap('#next');assert.equal(await q(),'第 4 問');assert(await ev('document.querySelector("#next").disabled'));assert(await focused());
 await viewport(320,568,true);assert(await ev('(()=>{const buttons=[...document.querySelectorAll(".actions button")];return buttons.every(b=>b.scrollWidth<=b.clientWidth+1)&&document.documentElement.scrollWidth<=innerWidth})()'));
 console.log('continuous answer, partial matching, three attempts, delay and focus: PASS');
 await ev('document.querySelector("#answer").blur()');await viewport(390,700,true);
 await click('#types input[value=numbers]');await sel('category','auto');await sel('length','20');await input('answer','KEEP DRAFT');await input('speed','100');await input('pitch','725');
 await click('#settingsOpen');await sel('advanceDelay','0');await sel('loopWait','150');await ev('document.querySelector("#loopEnabled").click()');await click('#settingsClose');
 await sleep(160);await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 assert.equal(await q(),'第 4 問');assert.equal(await ev('document.querySelector("#answer").value'),'KEEP DRAFT');assert.equal(await ev('document.querySelector("#score").textContent'),'2 / 3');
 assert.equal(await ev('document.querySelector("#category").value'),'auto');assert.equal(await ev('document.querySelector("#category").title'),'任意文字列');assert.equal(await ev('document.querySelector("#length").value'),'20');assert.equal(await ev('document.querySelector("#speed").value'),'100');assert.equal(await ev('document.querySelector("#pitch").value'),'725');assert.equal(await ev('document.querySelector("#advanceDelay").value'),'0');assert.equal(await ev('document.querySelector("#loopWait").value'),'150');assert(await ev('document.querySelector("#loopEnabled").checked'));
 await click('#reveal');await click('#next');assert.equal((await decode()).length,20);
 await click('#referenceTab');await click('.ref-letters .ref[aria-label="E のモールス信号を再生"]');const loopStart=await ev('window.__audioProbe.osc');await sleep(700);assert(await ev('window.__audioProbe.osc>'+loopStart));await click('#refStop');const stopped=await ev('window.__audioProbe.osc');await sleep(500);assert.equal(await ev('window.__audioProbe.osc'),stopped);
 await click('#settingsOpen');await sel('audioMode','background');await click('#settingsClose');await click('.ref-letters .ref[aria-label="E のモールス信号を再生"]');await sleep(250);assert(await ev('window.__mediaProbe.loop'));assert(await ev('Math.abs(window.__mediaProbe.duration-.162)<.025'));await click('#refStop');
 await click('#settingsOpen');await sel('audioMode','mix');await ev('document.querySelector("#loopEnabled").click()');await click('#settingsClose');await click('#practiceTab');
 await input('speed','12');await click('[data-mode="both"]');await sleep(300);await click('#reveal');await click('#next');await click('#previous');await sleep(180);await click('#stop');
 const saved=await ev('JSON.parse(localStorage.getItem("morse-lab-session-v2"))');assert(saved.history[saved.index].position>0);
 await click('#next');await click('#previous');await sleep(120);await click('#stop');const resumed=await ev('JSON.parse(localStorage.getItem("morse-lab-session-v2"))');assert(resumed.history[resumed.index].position>saved.history[saved.index].position);
 await click('#play');await sleep(100);await click('#stop');const restarted=await ev('JSON.parse(localStorage.getItem("morse-lab-session-v2"))');assert(restarted.history[restarted.index].position<resumed.history[resumed.index].position);
 console.log('persisted settings/history, loops and playback resume: PASS');

 // Exhaustive source-to-UI coverage audit. Known ITU ASCII entries and the documented ! extension.
 const expected={A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..','0':'-----','1':'.----','2':'..---','3':'...--','4':'....-','5':'.....','6':'-....','7':'--...','8':'---..','9':'----.','.':'.-.-.-',',':'--..--',':':'---...','?':'..--..',"'":'.----.','-':'-....-','/':'-..-.','(':'-.--.',')':'-.--.-','"':'.-..-.','=':'-...-','+':'.-.-.','@':'.--.-.','!':'-.-.--'};
 const refMap=await ev('Object.fromEntries([...document.querySelectorAll("#referenceGrid .ref")].map(b=>[b.firstElementChild.textContent,b.lastElementChild.textContent.replaceAll("・",".").replaceAll("―","-")]))');
 assert.deepEqual(refMap,expected);assert.equal(new Set(Object.values(refMap)).size,50);
 const groups=['ABCDEFGHIJKLMNOPQRSTUVWXYZ','0123456789',".,:?'-/()\"=+@!"];
 const poolFor=mask=>groups.flatMap((g,i)=>mask&(1<<i)?[...g]:[]);
 for(let mask=1;mask<8;mask++){
  const pool=poolFor(mask),eligible=phrases.filter(p=>[...p].every(c=>c===' '||pool.includes(c)));
  if(mask===4){assert.equal(eligible.length,0);continue}
  assert(eligible.length>0&&pool.every(c=>eligible.some(p=>p.includes(c))),'phrase data coverage mask '+mask);
 }
 const wordCoverage=await ev('import("./word-bank.mjs").then(({WORDS})=>Array.from({length:9},(_,i)=>[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].every(c=>WORDS.some(w=>w.length===i+3&&w.includes(c)))))');
 assert(wordCoverage.every(Boolean),'every letter appears at each supported word length');
 // Clean session for real generation/grade cycles; no modification of application internals.
 const clearCycle=await send('Page.addScriptToEvaluateOnNewDocument',{source:'try{localStorage.removeItem("morse-lab-session-v2")}catch{}'});
 await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:clearCycle.identifier});
 await ev('document.querySelector("#advanceDelay").value="0";document.querySelector("#advanceDelay").dispatchEvent(new Event("change",{bubbles:true}));Math.random=()=>0;document.querySelector("#reveal").click()');
 const switchMask=async mask=>ev('(()=>{const cs=[...document.querySelectorAll("#types input")];for(let i=0;i<3;i++)if(('+mask+'>>i)&1)if(!cs[i].checked)cs[i].click();for(let i=0;i<3;i++)if(!(('+mask+'>>i)&1))if(cs[i].checked)cs[i].click()})()');
 const actualDecode='(()=>{const map=Object.fromEntries([...document.querySelectorAll("#referenceGrid .ref")].map(b=>[b.lastElementChild.textContent,b.firstElementChild.textContent]));return [...document.querySelectorAll("#morse .morse-token")].map(t=>(t.querySelector(".word-sep")?" ":"")+map[t.querySelector(".symbol-group").textContent]).join("")})()';
 const nextReveal='if(document.querySelector("#next").disabled)document.querySelector("#reveal").click();document.querySelector("#next").click();';
 let charCycles=0,gradedSymbols=new Set();
 for(let mask=2;mask<8;mask++){
  const pool=poolFor(mask);
  await switchMask(mask);await sel('category','auto');await sel('length','1');
  await ev(nextReveal);
  const draws=await ev('(()=>{const out=[];for(let i=0;i<'+(pool.length*2)+';i++){const c='+actualDecode+';out.push(c);const f=document.querySelector("#answer");f.value=c==="-"?"−":c;document.querySelector("#answerForm").requestSubmit();}return out})()');
  assert.equal(draws.length,pool.length*2);
  for(let k=0;k<2;k++)assert.deepEqual([...new Set(draws.slice(k*pool.length,(k+1)*pool.length))].sort(),[...pool].sort(),'full character cycle mask '+mask);
  assert.notEqual(draws[pool.length-1],draws[pool.length],'cycle boundary');
  draws.forEach(c=>gradedSymbols.add(c));charCycles+=2;
 }
 assert.equal(gradedSymbols.size,50);assert(await ev('(()=>{const s=JSON.parse(localStorage.getItem("morse-lab-session-v2"));return s.history.slice(1).filter(e=>e.solved).length>250&&s.history.filter(e=>e.text==="-"&&e.solved).length>0})()'),'hyphen/minus normalization and all correct grades');
 // Persistence across a reload and switching pools: current question and cycle progress stay intact.
 await switchMask(4);await sel('length','3');await ev(nextReveal);
 const before=await ev('JSON.parse(localStorage.getItem("morse-lab-session-v2"))');
 const poolKey='characters:symbols';
 const beforeCycle=before.drawCycles.find(([key])=>key===poolKey)[1];
 await switchMask(2);await sel('length','1');await ev(nextReveal);
 await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 const after=await ev('JSON.parse(localStorage.getItem("morse-lab-session-v2"))');
 assert.deepEqual(after.drawCycles.find(([key])=>key===poolKey)[1],beforeCycle);
 await switchMask(4);await sel('length','random');await sel('lengthMin','1');await sel('lengthMax','20');
 const lenDraws=await ev('(()=>{const out=[];for(let i=0;i<40;i++){'+nextReveal+'out.push(document.querySelectorAll("#morse .morse-token").length)}return out})()');
 for(let k=0;k<2;k++)assert.equal(new Set(lenDraws.slice(k*20,(k+1)*20)).size,20,'random length cycle');
 assert.notEqual(lenDraws[19],lenDraws[20]);
 console.log('coverage audit: 50 unique reference/grade codes, 12 full character cycles, 6 eligible phrase masks, 9 word lengths, preserved cycle on reload/pool switch, 2 length cycles PASS');

 // Correct feedback: all modes show aligned Morse/answer pairs during delay;
 // returning to a solved-only item must still allow an unrevealed retry.
 await ev('document.querySelector("#practiceTab").click();document.querySelector("#loopEnabled").checked=false;document.querySelector("#loopEnabled").dispatchEvent(new Event("change",{bubbles:true}));');
 await sel('audioMode','mix');await sel('advanceDelay','700');
 for(const mode of ['text','audio','both']){
   await ev('document.querySelector("[data-mode='+mode+']").click()');
   const correctText=await ev('(()=>{const s=JSON.parse(localStorage.getItem("morse-lab-session-v2"));return s.history[s.index].text})()');
   const beforeNo=await q();
   await input('answer',correctText);await ev('document.querySelector("#answerForm").requestSubmit()');
   assert.equal(await q(),beforeNo);assert.equal(await answer(),correctText);
   assert(await ev('(()=>{const m=document.querySelector("#morse");return !m.hidden&&!m.classList.contains("answer-only")&&[...m.querySelectorAll(".morse-pair")].every(p=>p.querySelector(".symbol-group")&&p.querySelector(".solution-char")&&getComputedStyle(p.querySelector(".symbol-group")).display!=="none")})()'),'correct pairs visible in '+mode);
   assert.equal(await ev('document.querySelector("#feedback").textContent'),'正解');
   await input('answer','NEXT DRAFT');await sleep(800);
   assert.notEqual(await q(),beforeNo);assert.equal(await ev('document.querySelector("#answer").value'),'NEXT DRAFT');
   await ev('document.querySelector("#previous").click()');
   assert.equal(await q(),beforeNo);
   assert.equal(await ev('document.querySelectorAll("#morse .solution-char").length'),0);
   assert.equal(await ev('document.querySelector("#morse").hidden'),mode==='audio');
   await ev('document.querySelector("#next").click()');
   assert.equal(await ev('document.querySelector("#answer").value'),'NEXT DRAFT');
 }
 // Pending start must be cancellable before the audio resume promise settles.
 await ev('document.querySelector("#stop").click();document.querySelector("[data-mode=text]").click()');
 const beforeOsc=await ev('window.__audioProbe.osc');
 await ev('window.__resumeOriginal=AudioContext.prototype.resume;AudioContext.prototype.resume=function(){return new Promise(resolve=>window.__resumeResolve=resolve)};document.querySelector("#play").click()');
 assert.equal(await ev('document.querySelector("#stop").disabled'),false);
 await ev('document.querySelector("#stop").click();window.__resumeResolve();AudioContext.prototype.resume=window.__resumeOriginal');
 await sleep(100);assert.equal(await ev('window.__audioProbe.osc'),beforeOsc);
 assert(await ev('document.querySelector("#stop").disabled'));
 // Restore normalized fixed length, while refusing invalid question text.
 await ev('(()=>{const k="morse-lab-session-v2",s=JSON.parse(localStorage.getItem(k));s.config.category="words";s.config.types=["letters"];s.config.lengthByCategory.words="03";s.history=[{text:"   ",draft:"",firstResult:null}];s.index=0;localStorage.setItem(k,JSON.stringify(s));})()');
 // A pagehide handler writes current memory, so inject the fixture before the new document initializes.
 const corruptRestore=await send('Page.addScriptToEvaluateOnNewDocument',{source:'try{const k="morse-lab-session-v2",s=JSON.parse(localStorage.getItem(k));s.config.category="words";s.config.types=["letters"];s.config.lengthByCategory.words="03";s.history=[{text:"   ",draft:"",firstResult:null}];s.index=0;localStorage.setItem(k,JSON.stringify(s))}catch{}'});
 await send('Page.reload');for(let i=0;i<60;i++){if(await ev('document.querySelector("#morse")?.children.length>0').catch(()=>false))break;await sleep(100)}
 await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:corruptRestore.identifier});
 assert.equal(await ev('document.querySelector("#length").value'),'3');
 assert.equal(await ev('document.querySelectorAll("#morse .morse-token").length'),3);
 console.log('correct feedback in all output modes, draft carry, unrevealed retry, pending audio cancellation, canonical restore: PASS');
 assert.equal(errors.length,0,errors.join('\n'));
 console.log(JSON.stringify({pass:true,layouts,randomLengths:[...lengths].sort((a,b)=>a-b),wordLengths:[...wordLengths].sort((a,b)=>a-b),checkboxMasks:7,volumePersistence:true,tabDraftPersistence:true,audioOscillatorAndMasterGain:true,errors},null,2));
}finally{ws?.close();chrome.kill();await sleep(200);try{rmSync(profile,{recursive:true,force:true})}catch{}}
