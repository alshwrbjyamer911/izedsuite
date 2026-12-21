import { spawn } from 'node:child_process';
import fs from 'node:fs';
const DEMO='/home/hatch/workspace/IZSuite/demo';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let chrome, server, ws, msgId=0; const pending=new Map(); const events=[];
export const frames=[]; let frameDir=null, t0=Date.now();
async function startAll(){
  server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{cwd:'/home/hatch/workspace/IZSuite/ZedSuite/out',stdio:'ignore'});
  fs.rmSync('/tmp/izchrome',{recursive:true,force:true});
  chrome=spawn('/home/hatch/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome',
    ['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-port=9223','--user-data-dir=/tmp/izchrome','--window-size=1600,1000','--hide-scrollbars','about:blank'],{stdio:'ignore'});
  let targets;
  for(let i=0;i<60;i++){ try{ targets=await (await fetch('http://127.0.0.1:9223/json')).json(); if(targets.length) break;}catch{} await sleep(250); }
  const page=targets.find(t=>t.type==='page');
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  ws.onmessage=e=>{ const m=JSON.parse(e.data);
    if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}
    else if(m.method==='Page.screencastFrame'){ const {data,sessionId,metadata}=m.params;
      if(frameDir){ const t=(Date.now()-t0)/1000; const fn=`${frameDir}/f${String(frames.length).padStart(5,'0')}.jpg`;
        fs.writeFileSync(fn,Buffer.from(data,'base64')); frames.push({t,file:fn}); }
      send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    } else events.push(m);
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
  try{ const ver=await (await fetch('http://127.0.0.1:9223/json/version')).json();
    const bws=new WebSocket(ver.webSocketDebuggerUrl); await new Promise(r=>bws.onopen=r);
    bws.send(JSON.stringify({id:1,method:'Browser.setDownloadBehavior',params:{behavior:'allow',downloadPath:DEMO+'/downloads',eventsEnabled:true}}));
    bws.onmessage=e=>console.log('BROWSER-EVENT',e.data.slice(0,300));
    await sleep(500); console.log('download behavior set via browser ws');
  }catch(e){console.log('dl behavior err',e.message)}
  await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:DEMO+'/downloads'}).catch(e=>console.log('page dl err',e.message));
}
function send(method,params={}){ const id=++msgId; return new Promise((res,rej)=>{pending.set(id,m=>m.error?rej(new Error(method+JSON.stringify(m.error))):res(m.result)); ws.send(JSON.stringify({id,method,params}));}); }
async function ev(expr){ const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
  if(r.exceptionDetails) throw new Error('EVAL '+JSON.stringify(r.exceptionDetails).slice(0,800));
  return r.result.value; }
async function nav(url){ await send('Page.navigate',{url}); await sleep(2500); }
async function shot(name){ const r=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(`${DEMO}/${name}.png`,Buffer.from(r.data,'base64')); console.log('shot',name); }
async function caption(text){ await ev(`(()=>{let c=document.getElementById('izcap');if(!c){c=document.createElement('div');c.id='izcap';c.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:999999;background:rgba(0,0,0,.88);color:#fff;font:600 26px Arial;padding:14px 28px;text-align:center;pointer-events:none';document.body.appendChild(c);
  let cur=document.createElement('div');cur.id='izcur';cur.style.cssText='position:fixed;z-index:1000000;width:22px;height:22px;border:3px solid red;border-radius:50%;background:rgba(255,0,0,.35);pointer-events:none;left:0;top:0;transform:translate(-50%,-50%)';document.body.appendChild(cur);
  window.__izmove=(x,y)=>{cur.style.left=x+'px';cur.style.top=y+'px'};}
  c.textContent=${JSON.stringify('')};c.textContent=${'CAPTION'};return true})()`.replace('CAPTION',JSON.stringify(text))).catch(e=>console.log('cap err',e.message));
  await sleep(900); }
async function moveClick(x,y){ // animated cursor
  for(let i=1;i<=8;i++){ const cx=Math.round(x*i/8), cy=Math.round(y*i/8);
    await ev(`window.__izmove&&window.__izmove(${cx},${cy})`).catch(()=>{}); await sleep(60); }
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});
  await sleep(120);
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});
  await sleep(700);
}
async function clickText(text,exact=false){ const pt=await ev(`(()=>{const els=[...document.querySelectorAll('button,a,[role=button],div,span,td,label')].filter(e=>e.offsetParent!==null||e.getClientRects().length);
  const norm=s=>(s||'').trim().replace(/\\s+/g,' ');
  const T=${JSON.stringify(text)}; let c=els.filter(e=>${exact?'norm(e.innerText)===T':'norm(e.innerText).includes(T)'});
  c.sort((a,b)=>((b.tagName==='BUTTON')-(a.tagName==='BUTTON'))||norm(a.innerText).length-norm(b.innerText).length);
  if(!c.length) return null; const r=c[0].getBoundingClientRect(); c[0].scrollIntoView({block:'center'});
  const r2=c[0].getBoundingClientRect(); return {x:Math.round(r2.left+r2.width/2),y:Math.round(r2.top+r2.height/2),txt:norm(c[0].innerText).slice(0,120),tag:c[0].tagName};})()`);
  console.log('clickText',text,pt); if(!pt) throw new Error('not found: '+text);
  await moveClick(pt.x,pt.y); return pt; }
async function dump(label){ const d=await ev(`(()=>({url:location.href,title:document.title,
  text:document.body.innerText.slice(0,4000),
  buttons:[...document.querySelectorAll('button')].filter(e=>e.getClientRects().length).map(e=>e.innerText.trim().slice(0,60)).slice(0,80),
  inputs:[...document.querySelectorAll('input')].map(e=>({type:e.type,ph:e.placeholder,accept:e.accept,vis:!!e.getClientRects().length})),
  ls:Object.keys(localStorage)}))()`);
  console.log('===',label,JSON.stringify(d,null,1)); return d; }
async function waitText(text,timeout=30000){ const s=Date.now(); while(Date.now()-s<timeout){ if(await ev(`document.body.innerText.includes(${JSON.stringify(text)})`)) return true; await sleep(500);} return false; }


async function setFile(selector,path){ const doc=await send('DOM.getDocument',{depth:-1});
 const q=await send('DOM.querySelector',{nodeId:doc.root.nodeId,selector});
 console.log('setFile',selector,q.nodeId,path);
 await send('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[path]}); await sleep(1500); }
async function typeInto(selector,text){ await ev(`(()=>{const e=document.querySelector(${JSON.stringify('SEL')});e.focus();e.select&&e.select();return e.tagName})()`.replace('SEL',selector));
 await send('Input.insertText',{text}); await sleep(400); }

const mode=process.argv[2]||'explore';
await startAll();
if(mode==='explore'){
  await nav('http://127.0.0.1:8765/');
  await dump('home'); await shot('explore1');
} else if(mode==='explore2'){
  await nav('http://127.0.0.1:8765/');
  await caption('test caption');
  // English + Light + Start (guess labels, dump first)
  await dump('home');
  await clickText('English',true).catch(e=>console.log(e.message));
  await clickText('Light').catch(e=>console.log(e.message));
  await shot('explore2-firstrun');
  await clickText('Start',true).catch(async e=>{console.log(e.message); await clickText('Start');});
  await sleep(2000); await dump('dashboard'); await shot('explore2-dash');
}
else if(mode==='explore3'){
  await nav('http://127.0.0.1:8765/');
  await clickText('English',true); await clickText('Light',true); await clickText('Start',true);
  await sleep(1000); await clickText('Upload',true); await sleep(1000);
  await dump('upload-modal'); await shot('explore3-upload');
  await setFile('input[type=file]',DEMO+'/n20_stock.bin');
  await sleep(3000); await dump('after-bin'); await shot('explore3-afterbin');
}
else if(mode==='explore4'||mode==='explore5'){
  await nav('http://127.0.0.1:8765/');
  await clickText('English',true); await clickText('Light',true); await clickText('Start',true);
  await clickText('Upload',true); await sleep(800);
  await setFile('input[type=file]',DEMO+'/n20_stock.bin'); await sleep(2500);
  // project name = 2nd visible text input
  const pt=await ev(`(()=>{const e=[...document.querySelectorAll('input[type=text]')][1];const r=e.getBoundingClientRect();return{x:r.left+80,y:r.top+r.height/2,val:e.value}})()`);
  console.log('projname',pt); await moveClick(pt.x,pt.y);
  await send('Input.insertText',{text:'BMW N20 MEVD17 KF_PEDAL_2 demo'}); await sleep(500);
  await clickText('Create Project & Detect Maps',true);
  await sleep(6000); await dump('editor'); await shot('explore4-editor');
  const tImp=Date.now();
  await setFile('input[type=file]',DEMO+'/n20.definitions.json');
  for(let i=0;i<24;i++){ await sleep(5000); const has=await ev(`document.body.innerText.includes('KF_PEDAL')||document.body.innerText.includes('imported')`);
    console.log('import wait',i*5+5,'s has=',has, await ev(`document.body.innerText.slice(0,300).split(String.fromCharCode(10)).join(' | ')`)); if(has) break; }
  console.log('import ms',Date.now()-tImp);
  await dump('after-import'); await shot('explore4-imported');
  if(mode==='explore5'){
    const sp=await ev(`(()=>{const e=document.querySelector('input[placeholder="Search a map"]');const r=e.getBoundingClientRect();return{x:r.left+60,y:r.top+r.height/2}})()`);
    await moveClick(sp.x,sp.y); await send('Input.insertText',{text:'KF_PEDAL_2'}); await sleep(2500);
    await dump('search'); await shot('explore5-search');
    await clickText('KF_PEDAL_2'); await sleep(3000);
    await dump('map-open'); await shot('explore5-map');
    const cells=await ev(`(()=>{const els=[...document.querySelectorAll('td,div,span')].filter(e=>e.getClientRects().length&&/^\d+(\.\d+)?$/.test(e.innerText.trim())&&e.children.length===0);
      return els.slice(0,220).map(e=>{const r=e.getBoundingClientRect();return{t:e.innerText.trim(),x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),cls:e.className.slice(0,60)}})})()`);
    console.log('CELLS',JSON.stringify(cells));
  }
}
else if(mode==='final'){
  fs.rmSync(DEMO+'/frames',{recursive:true,force:true}); fs.mkdirSync(DEMO+'/frames',{recursive:true});
  fs.rmSync(DEMO+'/downloads',{recursive:true,force:true}); fs.mkdirSync(DEMO+'/downloads',{recursive:true});
  frameDir=DEMO+'/frames'; t0=Date.now();
  await send('Page.startScreencast',{format:'jpeg',quality:72,maxWidth:1600,maxHeight:1000,everyNthFrame:1});
  const cap=async t=>{console.log('STEP',t); await caption(t);};
  await nav('http://127.0.0.1:8765/');
  await cap('Step 1: IZSuite first run - English + Light theme, then Start');
  await shot('01-first-run');
  await clickText('English',true); await clickText('Light',true); await clickText('Start',true);
  await sleep(1200);
  await cap('Step 2: Dashboard - Upload a new ECU project');
  await shot('02-dashboard');
  await clickText('Upload',true); await sleep(900);
  await cap('Step 3: Create project from N20 extracted binary (4,194,300 bytes)');
  await setFile('input[type=file]',DEMO+'/n20_stock.bin'); await sleep(2800);
  await shot('03-upload-bin');
  const pt=await ev(`(()=>{const e=[...document.querySelectorAll('input[type=text]')][1];const r=e.getBoundingClientRect();return{x:r.left+80,y:r.top+r.height/2,val:e.value}})()`);
  await moveClick(pt.x,pt.y);
  await ev(`(()=>{const e=[...document.querySelectorAll('input[type=text]')][1];e.focus();e.setSelectionRange(0,e.value.length);return e.value})()`);
  await send('Input.insertText',{text:'BMW N20 MEVD17 KF_PEDAL_2 demo'}); await sleep(500);
  await clickText('Create Project & Detect Maps',true);
  await sleep(5500);
  await cap('Step 4: Editor open (ECU Unknown) - import definitions JSON');
  await shot('04-editor');
  const tImp=Date.now();
  await setFile('input[type=file]',DEMO+'/n20.definitions.json');
  let imported=false;
  for(let i=0;i<30;i++){ await sleep(1000);
    if(await ev(`document.body.innerText.includes('2874 maps')`)){imported=true;break;} }
  console.log('IMPORT full2874 ok=',imported,'ms=',Date.now()-tImp);
  await sleep(1500);
  await cap('Step 5: Full definitions imported - 2,874 maps (Mappack OLS)');
  await shot('05-imported-2874');
  const sp=await ev(`(()=>{const e=document.querySelector('input[placeholder="Search a map"]');const r=e.getBoundingClientRect();return{x:r.left+60,y:r.top+r.height/2}})()`);
  await cap('Step 6: Search KF_PEDAL_2 (pedal progression, 12x12)');
  await moveClick(sp.x,sp.y); await send('Input.insertText',{text:'KF_PEDAL_2'}); await sleep(2200);
  await shot('06-search-kf-pedal-2');
  await clickText('1A343A-KF_PEDAL_2'); await sleep(2800);
  await cap('Step 7: KF_PEDAL_2 open - pedal % across, rpm down (6500 top)');
  await shot('07-kf-pedal-2-stock');
  const edits=[
    {rpm:6500,pedal:'34.00',stock:'37.199',val:'55'},
    {rpm:5500,pedal:'34.00',stock:'40.801',val:'58'},
    {rpm:4500,pedal:'34.00',stock:'46.000',val:'62'},
  ];
  for(const ed of edits){
    await cap(`Step 8: Aggressive pedal - ${ed.rpm} rpm / 34% pedal: ${ed.stock} -> ${ed.val}`);
    const cell=await ev(`(()=>{const els=[...document.querySelectorAll('td,div,span')].filter(e=>e.children.length===0&&e.innerText&&e.innerText.trim()===${JSON.stringify('STOCK')}&&e.getClientRects().length);
      const c=els.map(e=>{const r=e.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}}).filter(p=>p.x>700&&p.y>80&&p.y<500);
      return c[0]||null})()`.replace('STOCK',ed.stock));
    console.log('EDIT cell',ed,cell);
    if(!cell) throw new Error('cell not found '+ed.stock);
    await moveClick(cell.x,cell.y); await sleep(250);
    // double click
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:cell.x,y:cell.y,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:cell.x,y:cell.y,button:'left',clickCount:1});
    await sleep(120);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',x:cell.x,y:cell.y,button:'left',clickCount:2});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:cell.x,y:cell.y,button:'left',clickCount:2});
    await sleep(1200);
    const hasPrompt=await ev(`document.body.innerText.includes('Edit cell')`);
    console.log('prompt',hasPrompt);
    if(!hasPrompt){ await dump('no-prompt'); throw new Error('no edit prompt'); }
    await shot('08-edit-'+ed.rpm);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',modifiers:2});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',modifiers:2});
    await send('Input.insertText',{text:ed.val}); await sleep(600);
    await clickText('Apply',true); await sleep(1300);
    const sim=await ev(`document.body.innerText.includes('Similar')`);
    if(sim){ console.log('similar modal - closing'); await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'}); await sleep(800); }
  }
  await cap('Step 9: Edited - 55 / 58 / 62 at 6500 / 5500 / 4500 rpm, 34% pedal');
  await shot('09-kf-pedal-2-edited');
  await cap('Step 10: SAVE as new version - KF_PEDAL_2 aggressive');
  await clickText('SAVE',true); await sleep(1800);
  await shot('10-save-dialog');
  await send('Input.insertText',{text:'KF_PEDAL_2 aggressive'}); await sleep(600);
  await clickText('Apply',true); await sleep(3500);
  await shot('10-saved');
  await cap('Step 11: EXPORT modified binary (checksum NOT corrected)');
  await ev(`(()=>{window.__dl=[];const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{window.__dl.push({size:b.size,type:b.type});window.__blob=b;return orig(b)};
    window.__errs=[];window.addEventListener('error',e=>window.__errs.push(String(e.message)));return true})()`);
  await clickText('EXPORT',true); await sleep(5000);
  console.log('DLHOOK',await ev(`JSON.stringify({dl:window.__dl,errs:window.__errs,txt:document.body.innerText.slice(-600)})`));
  await shot('11-exported');
  console.log('downloads',fs.readdirSync(DEMO+'/downloads'));
  await cap('Done: export downloaded - byte-diff vs stock next');
  await sleep(1500);
  await send('Page.stopScreencast').catch(()=>{});
  fs.writeFileSync(DEMO+'/frames.json',JSON.stringify(frames));
  console.log('frames',frames.length,'dur',(Date.now()-t0)/1000);
}
else if(mode==='i8'){
  await nav('http://127.0.0.1:8765/');
  await clickText('English',true); await clickText('Light',true); await clickText('Start',true);
  await clickText('Upload',true); await sleep(800);
  await setFile('input[type=file]',DEMO+'/n20_stock.bin'); await sleep(2500);
  await clickText('Create Project & Detect Maps',true); await sleep(5000);
  for(const f of ['test.a2l','test.dcm','pack.kp']){
    await setFile('input[type=file]',DEMO+'/'+f); await sleep(3500);
    const txt=await ev(`document.body.innerText.slice(0,2500)`);
    console.log('I8 after',f,JSON.stringify(txt.slice(0,1500)));
    await shot('i8-'+f);
  }
}
console.log('console/events', JSON.stringify(events.filter(e=>/exception|download/.test(e.method)||(e.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(e.params.type)&&!JSON.stringify(e).includes('WebGL'))).slice(0,20)).slice(0,2000));
chrome.kill(); server.kill(); process.exit(0);
