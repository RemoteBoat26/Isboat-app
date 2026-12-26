/* LSBoat app: Bluetooth (BLE) no lugar do Wi-Fi. Os comandos sao os mesmos do painel.
   V2: barcos vinculados pelo QR code da etiqueta (nome + PIN); so conecta no barco escolhido. */
(function(){
const SVC='4c534230-b0a7-4e1d-9a52-6c5342000001',RXU='4c534230-b0a7-4e1d-9a52-6c5342000002',TXU='4c534230-b0a7-4e1d-9a52-6c5342000003';
const OF=window.fetch.bind(window),TE=new TextEncoder(),TD=new TextDecoder();
let dev=null,rx=null,tx=null,linked=false,nid=1,cur=null,queue=[],busy=false,want=false,reconnT=null;
const L=window.LSB={state:'off',on:[],get linked(){return linked}};
/* ---------- barcos guardados no celular ---------- */
function boats(){try{return JSON.parse(localStorage.getItem('lsb.boats')||'[]')}catch(e){return[]}}
function saveBoats(b){try{localStorage.setItem('lsb.boats',JSON.stringify(b))}catch(e){}}
function curId(){try{return localStorage.getItem('lsb.cur')||''}catch(e){return''}}
function setCur(id){try{localStorage.setItem('lsb.cur',id)}catch(e){}}
function curBoat(){const b=boats();return b.find(x=>x.id===curId())||b[0]||null}
function bname(b){return !b?'':(b.id==='*'?'LSBoat (sem etiqueta)':'LSBoat-'+b.id)}
function addBoat(id,pin){id=String(id).toUpperCase();const b=boats().filter(x=>x.id!==id);b.push({id:id,pin:String(pin)});saveBoats(b);setCur(id);}
function parseCode(t){t=String(t||'').trim();let m=t.match(/#add=([0-9A-Fa-f]{4})-(\d{6})/)||t.match(/LSBoat-([0-9A-Fa-f]{4})\D+(\d{6})/i)||t.match(/^([0-9A-Fa-f]{4})\s*[- ]\s*(\d{6})$/);return m?{id:m[1].toUpperCase(),pin:m[2]}:null}
(function(){const h=location.hash||'';const c=parseCode(h);if(c){addBoat(c.id,c.pin);L.added=c;try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}}})();
/* ---------- transporte ---------- */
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
 tx.addEventListener('characteristicvaluechanged',onN);await tx.startNotifications();linked=true;busy=false;cur=null;st('on');pump();learn();}
async function learn(){try{const j=await (await L.fetch('/ident')).json();const b=curBoat();
 if(b&&b.id==='*'&&j.id){const all=boats().filter(x=>x.id!=='*'&&x.id!==j.id);all.push({id:j.id,pin:b.pin});saveBoats(all);setCur(j.id);}}catch(e){}renderMine();}
function lost(){linked=false;rx=tx=null;if(cur){const j=cur;fail(j,'Bluetooth caiu')}st(want?'reconn':'off');if(want)retry();}
function retry(){clearTimeout(reconnT);reconnT=setTimeout(async()=>{if(linked||!dev||!want)return;try{await setup()}catch(e){retry()}},2000)}
function matches(d,b){const n=d.name||'';return b.id==='*'?n.indexOf('LSBoat')===0:n==='LSBoat-'+b.id}
L.connect=async function(){if(!navigator.bluetooth){st('nobt');return}const b=curBoat();if(!b){L.addUI();return}
 const f=b.id==='*'?[{namePrefix:'LSBoat'}]:[{name:'LSBoat-'+b.id}];
 try{dev=await navigator.bluetooth.requestDevice({filters:f,optionalServices:[SVC]});}catch(e){return}
 dev.addEventListener('gattserverdisconnected',lost);want=true;st('conn');try{await setup()}catch(e){st('reconn');retry()}};
L.disconnect=function(){want=false;clearTimeout(reconnT);try{dev&&dev.gatt.connected&&dev.gatt.disconnect()}catch(e){}if(!dev||!dev.gatt||!dev.gatt.connected)st('off')};
async function auto(){if(!navigator.bluetooth){st('nobt');return}const b=curBoat();if(!b){st('off');return}
 if(navigator.bluetooth.getDevices){try{const ds=await navigator.bluetooth.getDevices();const d=ds.find(x=>matches(x,b));
  if(d){dev=d;dev.addEventListener('gattserverdisconnected',lost);want=true;st('conn');
   try{await setup();return}catch(e){}
   if(d.watchAdvertisements){try{d.addEventListener('advertisementreceived',async()=>{if(!linked&&want){try{await setup()}catch(e){}}});await d.watchAdvertisements()}catch(e){}}
   st('reconn');retry();return}}catch(e){}}
 st('off');}
/* ---------- interface ---------- */
const $$=id=>document.getElementById(id);
function ui(){const b=$$('lsbBle');if(!b)return;const s=L.state,bt=curBoat();b.className='lsbb '+s+(bt?'':' nob');
 const pin=bt?'<br>Se o celular pedir o PIN, digite: <b class="pin">'+bt.pin+'</b>':'';
 const t={off:bt?['Conectar ao '+bname(bt),'Ligue a central e fique perto dela.'+pin]:['Bem-vindo ao LSBoat','Para começar, escaneie o QR code da etiqueta da sua central.'],
  conn:['Conectando ao '+bname(bt)+'…','Aguarde.'+pin],reconn:['Reconectando ao '+bname(bt)+'…',''],
  skip:['Sem conexão com a central',''],
  nobt:['Bluetooth indisponível','Abra este app no <b>Google Chrome</b> do Android, com o Bluetooth ligado.'],on:['','']}[s]||['',''];
 b.querySelector('h3').textContent=t[0];b.querySelector('p').innerHTML=t[1];
 const cb=b.querySelector('.cb');if(cb)cb.textContent=bt?'Conectar':'Adicionar meu barco';
 const many=boats().length>1;b.querySelector('.sw').style.display=(s==='off'&&many)?'':'none';renderMine();}
function modal(html){let m=$$('lsbM');if(m)m.remove();m=document.createElement('div');m.id='lsbM';m.innerHTML='<div class="mc">'+html+'</div>';document.body.appendChild(m);m.addEventListener('click',e=>{if(e.target===m)closeModal()});return m}
function closeModal(){const m=$$('lsbM');if(m){const v=m.querySelector('video');if(v&&v.srcObject)v.srcObject.getTracks().forEach(t=>t.stop());m.remove()}}
L.addUI=function(){const m=modal(`<h3>Adicionar meu barco</h3><p>Use o QR code da etiqueta da central.</p>
 <button class="p" id="mScan">📷 Escanear QR code</button>
 <div class="or">ou digite o que está na etiqueta</div>
 <div class="row2"><label>Código<input id="mId" maxlength="4" placeholder="3F2A" autocapitalize="characters"></label><label>PIN<input id="mPin" maxlength="6" inputmode="numeric" placeholder="000000"></label></div>
 <button id="mOk">Adicionar</button>
 <button class="lk" id="mOld">Central sem etiqueta (modo de fábrica, PIN 123456)</button>
 <button class="lk" id="mX">Cancelar</button>`);
 m.querySelector('#mX').onclick=closeModal;
 m.querySelector('#mOld').onclick=()=>{addBoat('*','123456');closeModal();ui();};
 m.querySelector('#mOk').onclick=()=>{const id=m.querySelector('#mId').value.trim(),pin=m.querySelector('#mPin').value.trim();
  if(!/^[0-9a-fA-F]{4}$/.test(id)||!/^\d{6}$/.test(pin)){alert('Confira: o código tem 4 letras/números (ex.: 3F2A) e o PIN tem 6 números.');return}
  addBoat(id,pin);closeModal();toast('Barco LSBoat-'+id.toUpperCase()+' adicionado');ui();};
 m.querySelector('#mScan').onclick=()=>scan(m);};
async function scan(m){const box=m.querySelector('.mc');
 if(!('BarcodeDetector' in window)){alert('Este celular não lê QR code dentro do app. Abra a câmera do celular e aponte para o QR da etiqueta: ela abre o app e adiciona o barco. Ou digite o código e o PIN.');return}
 box.innerHTML='<h3>Aponte para o QR code</h3><video playsinline muted></video><button class="lk" id="mX2">Cancelar</button>';box.querySelector('#mX2').onclick=closeModal;
 const v=box.querySelector('video');let s;try{s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})}catch(e){alert('Sem acesso à câmera. Digite o código e o PIN.');closeModal();L.addUI();return}
 v.srcObject=s;await v.play().catch(()=>{});const det=new BarcodeDetector({formats:['qr_code']});
 const loop=async()=>{if(!$$('lsbM'))return;try{const r=await det.detect(v);for(const x of r){const c=parseCode(x.rawValue);if(c){addBoat(c.id,c.pin);closeModal();toast('Barco LSBoat-'+c.id+' adicionado');ui();return}}}catch(e){}setTimeout(loop,250)};loop();}
function toast(t){let d=document.createElement('div');d.className='lsbT';d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),3500)}
function switchUI(){const bs=boats();if(!bs.length){L.addUI();return}
 const m=modal('<h3>Meus barcos</h3><div id="mList"></div><button id="mAdd">+ Adicionar barco</button><button class="lk" id="mX">Fechar</button>');
 const list=m.querySelector('#mList');bs.forEach(b=>{const r=document.createElement('div');r.className='bi'+(b.id===curId()?' on':'');r.innerHTML='<span></span><button class="pick">Usar</button><button class="del">Remover</button>';
  r.querySelector('span').textContent=bname(b);
  r.querySelector('.pick').onclick=()=>{if(b.id!==curId()){L.disconnect();dev=null;setCur(b.id);}closeModal();ui();if(!linked)L.connect();};
  r.querySelector('.del').onclick=async()=>{if(!confirm('Remover '+bname(b)+' deste celular?'))return;if(b.id===curId()){L.disconnect();try{dev&&dev.forget&&await dev.forget()}catch(e){}dev=null;}
   saveBoats(boats().filter(x=>x.id!==b.id));if(b.id===curId())setCur((boats()[0]||{}).id||'');closeModal();ui();};list.appendChild(r);});
 m.querySelector('#mAdd').onclick=()=>{closeModal();L.addUI()};m.querySelector('#mX').onclick=closeModal;}
L.switchUI=switchUI;
function renderMine(){const c=$$('lsbMine');if(!c)return;const b=curBoat();
 c.querySelector('.nm').textContent=b?bname(b):'Nenhum barco adicionado';
 c.querySelector('.sb').textContent=linked?'Conectado pelo Bluetooth':(b?'Desconectado':'Escaneie o QR code da etiqueta');
 c.querySelector('.bc').style.display=linked?'none':'';c.querySelector('.bd').style.display=linked?'':'none';}
document.addEventListener('DOMContentLoaded',()=>{
 const st_=document.createElement('style');st_.textContent=`
.lsbb{position:fixed;z-index:99999;left:0;right:0;font:15px system-ui,Roboto,sans-serif;color:#e9f1f7}
.lsbb.off,.lsbb.nobt,.lsbb.conn{inset:0;background:#0b1219f2;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:30px;text-align:center}
.lsbb.reconn,.lsbb.skip{top:0;background:#7a4a12;padding:10px 14px;display:flex;align-items:center;gap:10px}.lsbb.skip{background:#22313f}
.lsbb.on{display:none}
.lsbb .lg{font:italic 900 46px system-ui;background:linear-gradient(90deg,#7ee8d0,#58b7ff);-webkit-background-clip:text;background-clip:text;color:transparent;margin-bottom:6px}
.lsbb.reconn .lg,.lsbb.reconn p,.lsbb.skip .lg,.lsbb.skip p{display:none}
.lsbb h3{margin:8px 0;font-size:20px}.lsbb.reconn h3,.lsbb.skip h3{flex:1;font-size:14px;margin:0}
.lsbb p{color:#9fb4c6;max-width:320px;line-height:1.5}.lsbb .pin{color:#ffcf6e;font-size:22px;letter-spacing:2px}
.lsbb button{margin-top:14px;padding:16px 26px;border-radius:16px;border:1px solid #2bb79f;background:linear-gradient(180deg,#1f9b86,#167a6a);color:#fff;font:800 17px system-ui}
.lsbb .sk,.lsbb .sw,.lsbb .ad{margin-top:8px;background:none;border:0;color:#9fb4c6;text-decoration:underline;font:600 15px system-ui;padding:8px}
.lsbb.reconn button,.lsbb.skip button{margin:0;padding:8px 12px;font-size:13px}
.lsbb.reconn .sk,.lsbb.skip .sk,.lsbb.conn .sk,.lsbb.reconn .sw,.lsbb.skip .sw,.lsbb.conn .sw,.lsbb.reconn .ad,.lsbb.skip .ad,.lsbb.conn .ad{display:none}
.lsbb.conn .cb,.lsbb.nobt .cb{display:none}.lsbb.nob .ad{display:none}
html[data-ble=skip] main,html[data-ble=reconn] main{padding-top:58px}
html.lsbmap .lsbb.skip,html.lsbmap .lsbb.reconn{display:none}
#lsbMap,#lsbEt{position:fixed;inset:0;z-index:9000;border:0;width:100%;height:100%;background:#0b1219}
#lsbM{position:fixed;inset:0;z-index:100000;background:#000a;display:flex;align-items:flex-end;justify-content:center;font:15px system-ui,Roboto,sans-serif;color:#e9f1f7}
#lsbM .mc{background:#151f29;border:1px solid #2c3d4d;border-radius:20px 20px 0 0;padding:18px 16px 26px;width:100%;max-width:560px;max-height:90vh;overflow:auto}
#lsbM h3{margin:0 0 6px;font-size:19px}#lsbM p{color:#9fb4c6;margin:0 0 12px}
#lsbM button{display:block;width:100%;margin:8px 0;padding:14px;border-radius:14px;border:1px solid #33506a;background:#1c2d3b;color:#e9f1f7;font:700 15px system-ui}
#lsbM button.p{background:linear-gradient(180deg,#1f9b86,#167a6a);border-color:#2bb79f;font-size:16px}
#lsbM button.lk{background:none;border:0;color:#9fb4c6;text-decoration:underline;font-weight:600}
#lsbM .or{text-align:center;color:#7f97ab;font-size:13px;margin:14px 0 6px}
#lsbM .row2{display:grid;grid-template-columns:1fr 1fr;gap:10px}#lsbM label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#8fa6b9}
#lsbM input{width:100%;box-sizing:border-box;padding:13px;border-radius:12px;border:1px solid #33506a;background:#0e1822;color:#e9f1f7;font:700 18px ui-monospace,monospace;letter-spacing:2px;text-transform:uppercase}
#lsbM video{width:100%;border-radius:14px;background:#000;aspect-ratio:1/1;object-fit:cover}
#lsbM .bi{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid #273747;border-radius:12px;margin:8px 0}#lsbM .bi.on{border-color:#2bb79f}
#lsbM .bi span{flex:1;font-weight:700}#lsbM .bi button{width:auto;margin:0;padding:9px 12px;font-size:13px}#lsbM .bi .del{background:#3a1d22;border-color:#7a3a44}
.lsbT{position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:100001;background:#1f9b86;color:#fff;padding:12px 16px;border-radius:14px;font:700 14px system-ui;box-shadow:0 6px 20px #0008}
#lsbMine{display:flex;align-items:center;gap:10px;padding:12px 14px}#lsbMine .tx{flex:1;min-width:0}#lsbMine .nm{font-weight:800;font-size:16px}#lsbMine .sb{color:#8fa6b9;font-size:12px}#lsbMine button{margin:0;padding:10px 12px;font-size:13px}`;
 document.head.appendChild(st_);
 const b=document.createElement('div');b.id='lsbBle';b.className='lsbb off';
 b.innerHTML='<div class="lg">LSBoat</div><h3></h3><p></p><button type="button" class="cb">Conectar</button><button type="button" class="ad">Adicionar outro barco</button><button type="button" class="sw">Trocar de barco</button><button type="button" class="sk">Ver o app sem conectar</button>';
 document.body.appendChild(b);
 b.querySelector('.cb').onclick=()=>{if(curBoat())L.connect();else L.addUI();};
 b.querySelector('.sk').onclick=()=>st('skip');b.querySelector('.sw').onclick=switchUI;b.querySelector('.ad').onclick=()=>L.addUI();
 const nb=()=>{b.querySelector('.cb').textContent=curBoat()?'Conectar':'Adicionar meu barco'};L.on.push(nb);nb();
 /* cartao "Meu barco" na pagina Seguranca */
 const seg=document.querySelector('#pg-seg .card');if(seg){const c=document.createElement('section');c.className='card';c.id='lsbMine';
  c.innerHTML='<div class="tx"><div class="nm"></div><div class="sb"></div></div><button class="bc primary">Conectar</button><button class="bd">Desconectar</button><button class="bm">Barcos</button>';
  seg.parentNode.insertBefore(c,seg);c.querySelector('.bc').onclick=()=>{if(curBoat())L.connect();else L.addUI()};c.querySelector('.bd').onclick=()=>L.disconnect();c.querySelector('.bm').onclick=switchUI;}
 /* links do painel */
 document.addEventListener('click',async e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a)return;const h=a.getAttribute('href');
  if(h==='/mapa'){e.preventDefault();L.openMap();}
  else if(h==='/etiqueta'){e.preventDefault();L.openLabel();}
  else if(h==='/csv'){e.preventDefault();try{const r=await L.fetch('/csv');if(!r.ok)throw 0;const bl=await r.blob();const u=URL.createObjectURL(bl);const x=document.createElement('a');x.href=u;x.download='lsboat_registro.csv';document.body.appendChild(x);x.click();setTimeout(()=>{URL.revokeObjectURL(u);x.remove()},2000)}catch(_){alert('Não foi possível baixar o registro.')}}
  else if(h==='/update'){e.preventDefault();alert('Para atualizar o firmware: conecte o celular no Wi-Fi da central (nome e senha na etiqueta) e abra http://192.168.4.1/update no Chrome.');}
 },true);
 ui();if(L.added)toast('Barco LSBoat-'+L.added.id+' adicionado');auto();
});
L.openMap=function(){if($$('lsbMap'))return;const f=document.createElement('iframe');f.id='lsbMap';f.src='mapa.html';document.body.appendChild(f);document.documentElement.classList.add('lsbmap');};
window.lsbCloseMap=function(){const f=$$('lsbMap');if(f)f.remove();document.documentElement.classList.remove('lsbmap');};
L.openLabel=async function(){if(!linked){alert('Conecte na central para ver a etiqueta.');return}
 try{let h=await (await L.fetch('/etiqueta')).text();
  h=h.replace('<head>','<head><script>window.fetch=function(u,o){return parent.LSB.fetch(u,o)}<\/script>').replace("href='/'","href='#' onclick='parent.lsbCloseLabel();return false'");
  const f=document.createElement('iframe');f.id='lsbEt';f.srcdoc=h;document.body.appendChild(f);document.documentElement.classList.add('lsbmap');}catch(e){alert('Não foi possível abrir a etiqueta.')}};
window.lsbCloseLabel=function(){const f=$$('lsbEt');if(f)f.remove();document.documentElement.classList.remove('lsbmap');};
})();
