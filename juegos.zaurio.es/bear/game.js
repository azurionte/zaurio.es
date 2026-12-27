import {createScene} from './visual.js';
import {createAudio} from './audio.js';
import {newRoom,begin,nextMap,handleInput,step,publicState} from './race-engine.js';
const $=id=>document.getElementById(id);
const base='/bear/api';
const gameAudio=createAudio($('soundToggle'));
$('biomeSelect').addEventListener('change',()=>gameAudio.setBiome($('biomeSelect').value));
const names={brown:'🐻',panda:'🐼',polar:'🐻‍❄️'};
function syncHat(){const hat=$('accessory').value==='hat';$('hatColor').hidden=!hat;$('color').disabled=!hat;}
$('accessory').addEventListener('change',syncHat);syncHat();
const biomes={forest:'Bosque',river:'Río y montañas',snow:'Nieve',desert:'Desierto'};
let chosen='brown', ws=null, session=null, state=null, lane=0, jumpHeld=false, reconnects=0, connectionEpoch=0, reconnectTimer=0, lastScore=0, noticeUntil=0, busy=false;
let scene, soloRoom=null, soloLastHud=0, soloPauseAt=null, lastInventory=0,lastMap=0,pendingNextMap=null,nextMapTimer=0;
const roundNumber=m=>Math.max(1,Number(m.mapNumber)||1);
const mapLength=m=>Math.max(1,Number(m.length)||900);
const biomeName=b=>biomes[b]||'Naturaleza';
function text(id,value){const node=$(id);if(node.textContent!==String(value))node.textContent=String(value);}
function clearNextPending(){clearTimeout(nextMapTimer);nextMapTimer=0;pendingNextMap=null;}
function clearRound(){lastMap=0;clearNextPending();$('resultError').textContent='';}
let startup=true;
try{scene=createScene($('world'));}catch(e){window.bearStartupFailed?.();$('fatal').hidden=false;console.error(e);}
const localPreview=()=>({type:'state',phase:'lobby',biome:$('biomeSelect').value,seed:219,elapsed:0,players:[{id:'preview',name:'Oso',bear:chosen,accessory:$('accessory').value==='hat'?'hat':'none',color:$('color').value,lane:0,distance:0,y:0,score:0,status:'waiting'}],objects:[],countdown:0});
function frame(t){if(startup&&document.documentElement.dataset.bearStartup==='failed')return;if(scene){try{if(startup&&scene.startupFailed()){window.bearStartupFailed?.('No se pudo cargar el mundo 3D. Vuelve a intentarlo.');return;}if(startup&&!scene.startupReady()){requestAnimationFrame(frame);return;}if(soloRoom&&soloRoom.phase!=='results'&&soloPauseAt===null){const previous=soloRoom.phase;step(soloRoom,t);state=publicState(soloRoom,t);if(previous!==soloRoom.phase||t-soloLastHud>=100){soloLastHud=t;update(state);}}scene.render(state||localPreview(),session?.id||'preview',t);if(startup){startup=false;window.bearStartupFinish?.();scene.warmOtherBears();}updatePlayAvailability();}catch(e){console.error(e);scene=null;if(startup)window.bearStartupFailed?.();$('fatal').hidden=false;}}requestAnimationFrame(frame);}
requestAnimationFrame(frame);addEventListener('resize',()=>scene?.resize());
const fields=()=>({name:$('name').value.trim()||'Oso',bear:chosen,accessory:$('accessory').value==='hat'?'hat':'none',color:$('color').value});
document.querySelectorAll('[data-bear]').forEach(b=>b.onclick=()=>{if(busy)return;chosen=b.dataset.bear;scene?.prepareModel(chosen,true);updatePlayAvailability();document.querySelectorAll('[data-bear]').forEach(c=>{c.classList.toggle('active',c===b);c.setAttribute('aria-pressed',String(c===b));});});
// The visual loadout cards share the same authoritative selection values.
function bindLoadoutCards(id,key){const select=$(id),cards=[...document.querySelectorAll('[data-'+key+']')];const sync=()=>cards.forEach(card=>{const active=card.dataset[key]===select.value;card.classList.toggle('active',active);card.setAttribute('aria-pressed',String(active));});for(const card of cards)card.addEventListener('click',()=>{if(select.value===card.dataset[key])return;select.value=card.dataset[key];select.dispatchEvent(new Event('change',{bubbles:true}));});select.addEventListener('change',sync);sync();}
bindLoadoutCards('biomeSelect','biome');bindLoadoutCards('accessory','accessory');
const search=new URLSearchParams(location.search);$('code').value=(search.get('room')||'').replace(/[^A-Z0-9]/gi,'').toUpperCase().slice(0,6);
function show(id){for(const x of ['menu','lobby','hud','results'])$(x).hidden=x!==id;document.body.classList.toggle('playing',id==='hud');document.body.classList.toggle('solo-mode',id==='hud'&&!!soloRoom);if(id!=='hud'){$('quitPractice').hidden=true;document.body.classList.remove('race-intro');}gameAudio.setScene(id);if(id==='menu')gameAudio.setBiome($('biomeSelect').value);}
let lastModelStatus=null;
const selectedModelError='No se pudo cargar el oso seleccionado. Elige otro o vuelve a seleccionarlo.';
const modelIsReady=()=>scene?.modelState(chosen)==='ready';
function updatePlayAvailability(){
 const status=scene?.modelState(chosen)||'loading',disabled=busy||status!=='ready';
 for(const id of ['create','join','solo'])if($(id).disabled!==disabled)$(id).disabled=disabled;
 if(status!==lastModelStatus){
  if(status==='failed')$('error').textContent=selectedModelError;
  else if($('error').textContent===selectedModelError)$('error').textContent='';
  lastModelStatus=status;
 }
}
function setBusy(value){busy=value;updatePlayAvailability();}
async function call(endpoint,body){const result=await fetch(base+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)});const data=await result.json().catch(()=>({}));if(!result.ok)throw Error(data.error||'No se pudo conectar. Inténtalo otra vez.');if(!data.code||!data.token||!data.id)throw Error('La sala no devolvió una conexión válida.');return data;}
async function enter(create){if(busy)return;if(!scene){$('error').textContent='El navegador no puede mostrar el juego 3D.';return;}if(!modelIsReady())return;const code=$('code').value.trim().toUpperCase();if(!create&&!/^[A-HJ-NP-Z2-9]{6}$/.test(code)){$('error').textContent='Escribe el código de la sala.';return;}setBusy(true);$('error').textContent='';try{session=await call(create?'/create':'/join',{...fields(),...(create?{biome:$('biomeSelect').value}:{code})});state=null;lane=0;lastScore=0;lastInventory=0;clearRound();reconnects=0;connectionEpoch++;$('roomCode').textContent=session.code;$('lobbyBiome').textContent=biomes[$('biomeSelect').value]||'Naturaleza';$('players').replaceChildren();$('count').textContent='0/8';$('roomCapacity').style.width='0%';$('start').hidden=false;$('start').disabled=true;$('lobbyHint').textContent='Conectando…';$('lobbyError').textContent='';show('lobby');connect();}catch(e){$('error').textContent=e.message;}finally{setBusy(false);}}
function startSolo(){if(busy)return;if(!scene){$('error').textContent='El navegador no puede mostrar el juego 3D.';return;}if(!modelIsReady())return;reset();const now=performance.now();soloRoom=newRoom('SOLO',{...fields(),biome:$('biomeSelect').value},now);const p=soloRoom.players[0];p.connected=true;session={id:p.id,mode:'solo'};lane=0;lastScore=0;lastInventory=0;noticeUntil=0;soloPauseAt=null;soloLastHud=0;begin(soloRoom,p.id,now,1);state=publicState(soloRoom,now);$('connection').textContent='Jugar solo';update(state);}
$('solo').onclick=startSolo;
$('create').onclick=()=>enter(true);$('join').onclick=()=>enter(false);$('code').addEventListener('keydown',e=>{if(e.key==='Enter')enter(false);});$('copy').onclick=async()=>{if(!session)return;const u=new URL(location.origin+'/bear');u.searchParams.set('room',session.code);try{await navigator.clipboard.writeText(u.href);$('copy').querySelector('span').textContent='Copiado';setTimeout(()=>$('copy').querySelector('span').textContent='Copiar enlace',1800);}catch{$('lobbyError').textContent='Código de sala: '+session.code;}};
function send(x){if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify(x));return true;}return false;}
function connect(){if(!session)return;const epoch=connectionEpoch;const url=new URL(base+'/room/'+encodeURIComponent(session.code),location.origin);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.searchParams.set('token',session.token);const socket=new WebSocket(url);ws=socket;$('connection').textContent='Conectando…';socket.onopen=()=>{if(epoch!==connectionEpoch||ws!==socket)return;gameAudio.setDisconnected(false);$('connection').textContent='Conectado';$('resultError').textContent='';reconnects=0;};socket.onmessage=e=>{if(epoch!==connectionEpoch||ws!==socket)return;let m;try{m=JSON.parse(e.data);}catch{return;}if(m.type==='error'){const message=m.error||m.message||'La sala no pudo procesar la acción.';if(state?.phase==='results'){clearNextPending();update(state);$('resultError').textContent=message;}else $('lobbyError').textContent=message;return;}if(m.type!=='state'||!Array.isArray(m.players)||!session)return;state=m;update(m);};socket.onclose=()=>{if(epoch!==connectionEpoch||ws!==socket||!session)return;gameAudio.setDisconnected(true);$('connection').textContent='Conexión perdida';$('start').disabled=true;if(!$('lobby').hidden)$('lobbyHint').textContent='Reconectando…';if(state?.phase==='results'){clearNextPending();update(state);$('resultError').textContent='Conexión perdida. Intentando recuperar la sala…';}if(reconnects++<3){reconnectTimer=setTimeout(connect,1000*reconnects);}else{$('lobbyError').textContent='No se pudo recuperar la conexión.';if(!$('hud').hidden){const a=$('announcement');a.textContent='Conexión perdida';a.classList.add('small');}if(state?.phase==='results')$('resultError').textContent='No se pudo recuperar la sala.';if(!state||state.phase==='lobby')show('lobby');}};}
function reset(){worldTouches.clear();clearRaceContacts();gameAudio.resetState();connectionEpoch++;clearTimeout(reconnectTimer);if(!soloRoom)send({type:'leave'});ws?.close();ws=null;soloRoom=null;soloPauseAt=null;session=null;state=null;lane=0;lastScore=0;lastInventory=0;noticeUntil=0;clearRound();$('connection').textContent='Listo para jugar';$('lobbyError').textContent='';show('menu');}
$('leave').onclick=reset;$('quitPractice').onclick=reset;$('backMenu').onclick=reset;$('again').onclick=continueMap;$('start').onclick=()=>{if(!send({type:'start'}))$('lobbyError').textContent='Todavía no estás conectado.';};
function row(p,detail){const li=document.createElement('li');const icon=document.createElement('span');icon.className='player-icon';icon.textContent=names[p.bear]||'🐻';const n=document.createElement('span');n.className='player-name';n.textContent=p.name+(p.id===session?.id?' (tú)':'');const d=document.createElement('small');d.textContent=detail;li.append(icon,n,d);return li;}
function lobbyRow(p,host){const li=document.createElement('li');li.classList.toggle('me',p.id===session?.id);const icon=document.createElement('span');icon.className='player-icon';icon.setAttribute('aria-hidden','true');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS('http://www.w3.org/2000/svg','use');svg.setAttribute('viewBox','0 0 64 58');use.setAttribute('href','#bear-'+(Object.hasOwn(names,p.bear)?p.bear:'brown'));svg.append(use);icon.append(svg);const group=document.createElement('div');group.className='player-info';const n=document.createElement('span');n.className='player-name';n.textContent=p.name+(p.id===session?.id?' (tú)':'');const d=document.createElement('small');d.className='player-state'+(p.connected?' ready':'');d.textContent=(p.id===host?'Anfitrión · ':'')+(p.connected?'Listo':'Conectando');group.append(n,d);li.append(icon,group);return li;}
function sorted(players){return [...players].sort((a,b)=>b.score-a.score||b.distance-a.distance||String(a.id).localeCompare(String(b.id)));}
function continueMap(){
 if(!state||state.phase!=='results'||pendingNextMap!==null||!state.canContinue||session?.id!==state.host)return;
 const number=roundNumber(state);$('resultError').textContent='';
 if(soloRoom){const now=performance.now();if(nextMap(soloRoom,session.id,now,number)){soloPauseAt=null;soloLastHud=0;state=publicState(soloRoom,now);update(state);}else $('resultError').textContent='No se pudo empezar el siguiente mapa.';return;}
 if(!send({type:'next-map',mapNumber:number})){$('resultError').textContent='Todavía no estás conectado.';return;}
 pendingNextMap=number;update(state);nextMapTimer=setTimeout(()=>{if(pendingNextMap!==number)return;clearNextPending();if(state?.phase==='results'&&roundNumber(state)===number){update(state);$('resultError').textContent='No se ha confirmado el siguiente mapa. Inténtalo otra vez.';}},6000);
}
function update(m){if(!session)return;const me=m.players.find(p=>p.id===session.id);if(!me){reset();$('error').textContent='La sala ha expirado o ya no estás en ella.';return;}const round=roundNumber(m);if(round!==lastMap){lastMap=round;lane=0;worldTouches.clear();lastScore=me.score;lastInventory=Number(me.inventory)||0;noticeUntil=0;clearNextPending();$('announcement').textContent='';$('resultError').textContent='';}gameAudio.sync(m,me);if(m.phase==='lobby'){show('lobby');$('players').replaceChildren(...m.players.map(p=>lobbyRow(p,m.host)));$('count').textContent=m.players.length+'/8';$('roomCapacity').style.width=(m.players.length/8*100)+'%';$('lobbyBiome').textContent='Mapa '+round+' · '+biomeName(m.biome);$('start').hidden=m.host!==session.id;$('start').disabled=m.players.filter(p=>p.connected).length<2;const ready=m.players.filter(p=>p.connected).length;$('lobbyHint').textContent=m.host!==session.id?'Esperando al anfitrión…':ready<2?'Esperando al menos otro oso…':'Todo listo para empezar.';return;}
const ranking=Array.isArray(m.rankings)?m.rankings.map(id=>m.players.find(p=>p.id===id)).filter(Boolean):sorted(m.players);if(m.phase==='results'){
 show('results');
 const leader=ranking.find(p=>p.id===m.winner)||ranking[0];
 text('resultRound','MAPA '+round+' · '+biomeName(m.biome).toLocaleUpperCase('es'));
 text('winner',soloRoom?(me.status==='finished'?'Has llegado a la meta!':'Mapa terminado'):leader?leader.name+' lidera':'Mapa terminado');
 text('resultText',Math.floor(me.distance)+' de '+mapLength(m)+' m recorridos');
 text('mapResultScore',Number(me.mapScore)||0);text('totalResultScore',Number(me.score)||0);
 text('nextBiome',biomeName(m.nextBiome));
 const canHost=!!soloRoom||session.id===m.host;const connected=!!soloRoom||ws?.readyState===WebSocket.OPEN;
 $('again').hidden=!canHost;$('again').disabled=!m.canContinue||!connected||pendingNextMap!==null;
 text('again',pendingNextMap!==null?'Preparando mapa…':'Siguiente mapa →');
 text('nextHint',!connected?'Reconectando a la sala…':!canHost?'Esperando al anfitrión…':!m.canContinue?'Se necesitan jugadores conectados para continuar.':pendingNextMap!==null?'Preparando el siguiente mapa…':'Conservarás tus puntos acumulados.');
 $('backMenu').hidden=false;
 $('finalScores').replaceChildren(...ranking.map(p=>row(p,p.score+' pts totales · '+(p.status==='finished'?'Meta':p.status==='fallen'?'Fuera':'Sin terminar'))));
 return;
}
show('hud');const intro=m.phase==='countdown';document.body.classList.toggle('race-intro',intro);
$('raceIntro').hidden=!intro;
if(intro){text('introRound','MAPA '+round);text('introBiome',biomeName(m.biome));text('introDistance',mapLength(m)+' m · '+me.score+' pts acumulados');const remaining=Math.max(1,Math.ceil(m.countdown||1));text('introCount',remaining>3?'Prepárate':remaining);}
text('score',me.score);text('roundScore',(Number(me.mapScore)||0)+' en este mapa');text('rankLabel',soloRoom?'MODO':'POSICIÓN');text('rank',soloRoom?'Solo':(ranking.findIndex(p=>p.id===me.id)+1)+'/'+ranking.length);$('standings').hidden=!!soloRoom;$('quitPractice').hidden=!soloRoom;text('roundLabel','MAPA '+round);text('biome',biomeName(m.biome));text('distance',Math.floor(me.distance)+' / '+mapLength(m)+' m');$('progress').style.width=Math.min(100,Math.max(0,me.distance/mapLength(m)*100))+'%';const seconds=Math.max(0,Math.floor(m.elapsed||0));text('timer',Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));text('raceStatus',me.status==='fallen'?'Eliminado':me.status==='finished'?'Meta':'En carrera');const inventory=Number(me.inventory)||0;text('skillCount',inventory);text('mobileSkillCount',inventory);$('skillIndicator').classList.toggle('ready',inventory>0);$('skill').disabled=inventory<1||me.status!=='racing';for(const key of ['left','right','jump'])$(key).disabled=intro||me.status!=='racing';
const ann=$('announcement');if(inventory>lastInventory){noticeUntil=performance.now()+1400;text('announcement','🐿️ Ardilla preparada!');}else if(inventory<lastInventory&&me.status==='racing'){noticeUntil=performance.now()+1300;text('announcement','🐿️ A por ellos!');}lastInventory=inventory;if(me.score!==lastScore){if(me.score<lastScore){noticeUntil=performance.now()+700;text('announcement','−'+(lastScore-me.score)+' pts');}else{noticeUntil=performance.now()+700;text('announcement','+'+(me.score-lastScore)+' pts');}lastScore=me.score;}
ann.classList.toggle('small',true);if(intro)text('announcement','');else if(me.status==='fallen')text('announcement','Fuera de carrera');else if(me.status==='finished')text('announcement','Meta!');else if(performance.now()>noticeUntil)text('announcement','');
$('standings').replaceChildren(...ranking.map(p=>{const li=document.createElement('li');li.classList.toggle('me',p.id===me.id);const a=document.createElement('span');a.textContent=p.name;const b=document.createElement('b');b.textContent=p.score;li.append(a,b);return li;}));}
function control(dir,jump=false,skill=false){if(!state||state.phase!=='racing'||!session)return;const me=state.players.find(p=>p.id===session.id);if(!me||me.status!=='racing')return;if(dir!==0)lane=Math.min(1,Math.max(-1,lane+dir));if(soloRoom){handleInput(soloRoom,soloRoom.players[0],{lane,jump,skill,mapNumber:state.mapNumber},performance.now());}else send({type:'input',lane,jump,skill,mapNumber:state.mapNumber});}
document.addEventListener('keydown',e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLButtonElement&&e.key===' '||$('hud').hidden)return;if(['ArrowLeft','ArrowRight','ArrowUp',' ','a','d','w','e','E'].includes(e.key)){e.preventDefault();if(e.repeat)return;if(e.key==='ArrowLeft'||e.key==='a')control(-1);else if(e.key==='ArrowRight'||e.key==='d')control(1);else if(e.key.toLowerCase()==='e')control(0,false,true);else control(0,true);}});
// A physical contact is dispatched at pointerdown exactly once. Pointer clicks
// are never a second input, irrespective of how long the thumb was held.
// Only non-pointer click activation (keyboard/assistive technology) uses click.
const clearRaceContacts=()=>{for(const clear of bindRaceButton.clearers||[])clear();};
function bindRaceButton(id,action){
 const button=$(id),contacts=new Set();let pendingPointerClick=false,keyboardActivation=false;
 (bindRaceButton.clearers??=new Set()).add(()=>{contacts.clear();pendingPointerClick=false;keyboardActivation=false;});
 button.addEventListener('pointerdown',e=>{
  if(button.disabled||(e.pointerType!=='touch'&&e.button!==0)||contacts.has(e.pointerId))return;
  contacts.add(e.pointerId);pendingPointerClick=true;keyboardActivation=false;
  e.preventDefault();
  try{button.setPointerCapture(e.pointerId);}catch{}
  action();
 });
 const end=e=>{contacts.delete(e.pointerId);};
 button.addEventListener('pointerup',end);button.addEventListener('pointercancel',end);button.addEventListener('lostpointercapture',end);
 button.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;if(e.repeat){e.preventDefault();return;}keyboardActivation=true;});
 button.addEventListener('contextmenu',e=>e.preventDefault());
 button.addEventListener('click',e=>{
  if(button.disabled)return;
  // Modern PointerEvent clicks expose their originating device. Legacy
  // compatibility mouse clicks have a click count or touch source metadata.
  const nativePointer=e.detail!==0||!!e.pointerType||!!e.sourceCapabilities?.firesTouchEvents||
   (typeof e.pointerId==='number'&&e.pointerId>=0);
  if(nativePointer){pendingPointerClick=false;keyboardActivation=false;return;}
  // A modern non-pointer click has pointerId -1. Explicit keyboard
  // activation also wins over a stale pending compatibility click.
  if(keyboardActivation||e.pointerId===-1){pendingPointerClick=false;keyboardActivation=false;action();return;}
  // Some older browser compatibility MouseEvents expose only detail=0.
  // Consume the pending contact once, not according to elapsed time.
  if(pendingPointerClick){pendingPointerClick=false;return;}
  action();
 });
}
bindRaceButton('left',()=>control(-1));bindRaceButton('right',()=>control(1));bindRaceButton('jump',()=>control(0,true));bindRaceButton('skill',()=>control(0,false,true));
// Track only touches that actually started on the world. A button's pointer
// cannot accidentally complete a world swipe when it drifts off the control.
const worldTouches=new Map(),world=$('world');
world.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'||$('hud').hidden)return;worldTouches.set(e.pointerId,[e.clientX,e.clientY]);try{world.setPointerCapture(e.pointerId);}catch{}});
world.addEventListener('pointerup',e=>{const start=worldTouches.get(e.pointerId);if(!start)return;worldTouches.delete(e.pointerId);const dx=e.clientX-start[0],dy=e.clientY-start[1];if(Math.abs(dx)>30&&Math.abs(dx)>Math.abs(dy))control(Math.sign(dx));else if(dy<-25)control(0,true);});
const clearWorldTouch=e=>worldTouches.delete(e.pointerId);
world.addEventListener('pointercancel',clearWorldTouch);world.addEventListener('lostpointercapture',clearWorldTouch);
addEventListener('blur',()=>{worldTouches.clear();clearRaceContacts();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){worldTouches.clear();clearRaceContacts();}if(!soloRoom||soloRoom.phase==='results')return;const now=performance.now();if(document.hidden&&soloPauseAt===null)soloPauseAt=now;else if(!document.hidden&&soloPauseAt!==null){soloRoom.startsAt+=now-soloPauseAt;soloPauseAt=null;}});
addEventListener('pagehide',()=>ws?.close());
