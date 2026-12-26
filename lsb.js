/* LSBoat app: Bluetooth (BLE) no lugar do Wi-Fi. Os comandos sao os mesmos do painel. */
(function(){
const SVC='4c534230-b0a7-4e1d-9a52-6c5342000001',RXU='4c534230-b0a7-4e1d-9a52-6c5342000002',TXU='4c534230-b0a7-4e1d-9a52-6c5342000003';
const OF=window.fetch.bind(window),TE=new TextEncoder(),TD=new TextDecoder();
let dev=null,rx=null,tx=null,linked=false,nid=1,cur=null,queue=[],busy=false,want=false,reconnT=null;
const L=window.LSB={state:'off',on:[],get linked(){return linked}};
function st(s){L.state=s;document.documentElement.setAttribute('data-ble',s);L.on.forEach(f=>{try{f(s)}catch(e){}});ui();}
function cat(a){let n=0;a.forEach(x=>n+=x.length);const o=new Uint8Array(n);let i=0;a.forEach(x=>{o.set(x,i);i+=x.length});return o}
function onN(e){const dv=e.target.value,v=new Uint8Array(dv.buffer,dv.byteOffset,dv.byteLength);if(v.length<2||!cur)return;const fl=v[0],id=v[1],d=v.slice(2);if(id!==cur.id)return;cur.t=Date.now();
 if(fl===1)cur.h+=TD.decode(d);else if(fl===2)done(cur);else cur.p.push(d);}
function done(j){if(cur!==j)return;cur=null;busy=false;const hp=j.h.split('\n');let code=parseInt(hp[0])||502;if(code<200||code>599)code=502;
 const body=(code===204||code===304)?null:cat(j.p);j.ok(new Response(body,{status:code,headers:{'Content-Type':hp[1]||'text/plain'}}));pump();}
function fail(j,m){if(cur===j){cur=null;busy=false}j.no(new TypeError(m));pump();}
async function pump(){if(busy||!queue.length)return;if(!linked){queue.splice(0).forEach(j=>j.no(new TypeError('Bluetooth desconectado')));return}
 const j=queue.shift();if(j.dead){pump();return}busy=true;cur=j;j.t=Date.now();
 try{const b=TE.encode(j.m+' '+j.u+'\n'+(j.b||''));const C=180;const n=Math.max(1,Math.ceil(b.length/C));
  for(let i=0;i<n;i++){const part=b.slice(i*C,(i+1)*C),pk=new Uint8Array(part.length+2);pk[0]=(i===0?1:0)|(i===n-1?2:0);pk[1]=j.id;pk.set(part,2);
   if(rx.writeValueWithResponse)await rx.writeValueWithResponse(pk);else await rx.writeValue(pk);if(cur!==j)return;j.t=Date.now();}
 }catch(e){fail(j,'Falha ao enviar')}}
setInterval(()=>{if(cur&&Date.now()-cur.t>cur.tmo)fail(cur,'Sem resposta')},500);
L.fetch=function(u,o){o=o||{};return new Promise((ok,no)=>{
 if(!linked){no(new TypeError('Bluetooth desconectado'));return}
 if(u.indexOf('/auto/status')===0){ok(new Response('{}',{status:404}));return}
 const j={id:nid,u:u,m:(o.method||'GET').toUpperCase(),b:typeof o.body==='string'?o.body:'',ok:ok,no:no,h:'',p:[],tmo:u.indexOf('/csv')===0?60000:7000};nid=nid%250+1;
 if(o.signal){if(o.signal.aborted){no(new DOMException('abort','AbortError'));return}o.signal.addEventListener('abort',()=>{j.dead=true;no(new DOMException('abort','AbortError'))})}
 queue.push(j);pump();});};
window.fetch=function(i,o){const u=typeof i==='string'?i:(i&&i.url)||'';if(u.charAt(0)==='/'&&u.charAt(1)!=='/')return L.fetch(u,o);return OF(i,o)};
async function setup(){const g=await dev.gatt.connect();const s=await g.getPrimaryService(SVC);rx=await s.getCharacteristic(RXU);tx=await s.getCharacteristic(TXU);
 tx.addEventListener('characteristicvaluechanged',onN);await tx.startNotifications();linked=true;busy=false;cur=null;st('on');pump();}
function lost(){linked=false;rx=tx=null;if(cur){const j=cur;fail(j,'Bluetooth caiu')}st(want?'reconn':'off');if(want)retry();}
function retry(){clearTimeout(reconnT);reconnT=setTimeout(async()=>{if(linked||!dev||!want)return;try{await setup()}catch(e){retry()}},2000)}
L.connect=async function(){if(!navigator.bluetooth){st('nobt');return}
 try{dev=await navigator.bluetooth.requestDevice({filters:[{services:[SVC]},{namePrefix:'LSBoat'}],optionalServices:[SVC]});}catch(e){return}
 dev.addEventListener('gattserverdisconnected',lost);want=true;st('conn');try{await setup()}catch(e){st('reconn');retry()}};
L.disconnect=function(){want=false;try{dev&&dev.gatt.connected&&dev.gatt.disconnect()}catch(e){}};
async function auto(){if(!navigator.bluetooth){st('nobt');return}
 if(navigator.bluetooth.getDevices){try{const ds=await navigator.bluetooth.getDevices();const d=ds.find(x=>(x.name||'').indexOf('LSBoat')===0)||ds[0];
  if(d){dev=d;dev.addEventListener('gattserverdisconnected',lost);want=true;st('conn');
   try{await setup();return}catch(e){}
   if(d.watchAdvertisements){try{d.addEventListener('advertisementreceived',async()=>{if(!linked){try{await setup()}catch(e){}}},{once:false});await d.watchAdvertisements()}catch(e){}}
   st('reconn');retry();return}}catch(e){}}
 st('off');}
/* interface */
function ui(){const b=document.getElementById('lsbBle');if(!b)return;const s=L.state;b.className='lsbb '+s;
 const t={off:['Conectar ao LSBoat','Ligue a central e fique perto dela. Na primeira vez o celular pede o PIN: <b>123456</b>.'],
  conn:['Conectando…','Aguarde.'],reconn:['Reconectando ao LSBoat…','Fique perto da central. Se não voltar, toque em Conectar.'],
  skip:['Sem conexão com a central','Toque para conectar'],
  nobt:['Bluetooth indisponível','Abra este app no <b>Google Chrome</b> do Android, com o Bluetooth ligado.'],on:['','']}[s]||['',''];
 b.querySelector('h3').textContent=t[0];b.querySelector('p').innerHTML=t[1];}
document.addEventListener('DOMContentLoaded',()=>{
 const st_=document.createElement('style');st_.textContent=`
.lsbb{position:fixed;z-index:99999;left:0;right:0;font:15px system-ui,Roboto,sans-serif;color:#e9f1f7}
.lsbb.off,.lsbb.nobt,.lsbb.conn{inset:0;background:#0b1219f2;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:30px;text-align:center}
.lsbb.reconn,.lsbb.skip{top:0;background:#7a4a12;padding:10px 14px;display:flex;align-items:center;gap:10px}
.lsbb.on{display:none}
.lsbb .lg{font:italic 900 46px system-ui;background:linear-gradient(90deg,#7ee8d0,#58b7ff);-webkit-background-clip:text;background-clip:text;color:transparent;margin-bottom:6px}
.lsbb.reconn .lg,.lsbb.reconn p,.lsbb.skip .lg,.lsbb.skip p{display:none}.lsbb.skip{background:#22313f}
.lsbb .sk{margin-top:10px;background:none;border:0;color:#9fb4c6;text-decoration:underline;font:600 15px system-ui;padding:10px}.lsbb.reconn .sk,.lsbb.skip .sk,.lsbb.conn .sk{display:none}
.lsbb h3{margin:8px 0;font-size:20px}.lsbb.reconn h3,.lsbb.skip h3{flex:1;font-size:14px;margin:0}
.lsbb p{color:#9fb4c6;max-width:320px;line-height:1.45}
.lsbb button{margin-top:16px;padding:16px 26px;border-radius:16px;border:1px solid #2bb79f;background:linear-gradient(180deg,#1f9b86,#167a6a);color:#fff;font:800 17px system-ui}
.lsbb.reconn button,.lsbb.skip button{margin:0;padding:8px 12px;font-size:13px}.lsbb.conn button,.lsbb.nobt button:not(.sk){display:none}
html[data-ble=skip] main,html[data-ble=reconn] main{padding-top:58px}
html.lsbmap .lsbb.skip,html.lsbmap .lsbb.reconn{display:none}
#lsbMap{position:fixed;inset:0;z-index:9000;border:0;width:100%;height:100%;background:#0b1219}`;
 document.head.appendChild(st_);
 const b=document.createElement('div');b.id='lsbBle';b.className='lsbb off';b.innerHTML='<div class="lg">LSBoat</div><h3></h3><p></p><button type="button">Conectar</button><button type="button" class="sk">Ver o app sem conectar</button>';
 document.body.appendChild(b);b.querySelector('button').onclick=()=>L.connect();b.querySelector('.sk').onclick=()=>st('skip');ui();
 /* links do painel */
 document.addEventListener('click',async e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a)return;const h=a.getAttribute('href');
  if(h==='/mapa'){e.preventDefault();L.openMap();}
  else if(h==='/csv'){e.preventDefault();try{const r=await L.fetch('/csv');if(!r.ok)throw 0;const bl=await r.blob();const u=URL.createObjectURL(bl);const x=document.createElement('a');x.href=u;x.download='lsboat_registro.csv';document.body.appendChild(x);x.click();setTimeout(()=>{URL.revokeObjectURL(u);x.remove()},2000)}catch(_){alert('Não foi possível baixar o registro.')}}
  else if(h==='/update'){e.preventDefault();alert('Para atualizar o firmware: conecte o celular no Wi-Fi LSBoat (senha gps12345) e abra http://192.168.4.1/update no Chrome.');}
 },true);
 auto();
});
L.openMap=function(){if(document.getElementById('lsbMap'))return;const f=document.createElement('iframe');f.id='lsbMap';f.src='mapa.html';document.body.appendChild(f);document.documentElement.classList.add('lsbmap');};
window.lsbCloseMap=function(){const f=document.getElementById('lsbMap');if(f)f.remove();document.documentElement.classList.remove('lsbmap');};
})();
