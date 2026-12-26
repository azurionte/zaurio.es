import {appearance,newPlayer,newRoom,pruneLobby,begin,nextMap,handleInput,step,publicState,finish} from '../juegos.zaurio.es/bear/race-engine.js';
export {RACE_LENGTH,SPEED,buildCourse,newPlayer,newRoom,pruneLobby,begin,nextMap,handleInput,step,publicState,finish} from '../juegos.zaurio.es/bear/race-engine.js';
// Bear With Me: authoritative race and room service. No external dependencies.
const CODE=/^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN=/^[a-f0-9]{48}$/;
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// One fixed, anonymous admission gate; no IP addresses or user identifiers are retained.
const ADMISSION_LIMITS={create:[8,60],join:[80,480],socket:[100,600]};
function randomCode(){return Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>ALPHABET[x&31]).join('')}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'}});
const error=(message,status=400)=>json({error:message},status);
async function smallJSON(request){
 const len=Number(request.headers.get('content-length'));
 if(len>2048)return null;
 if(!request.body)return {};
 let size=0; const decoder=new TextDecoder(), reader=request.body.getReader(), chunks=[];
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return null}chunks.push(decoder.decode(value,{stream:true}))}
  const data=JSON.parse(chunks.join('')+decoder.decode()||'{}');
  return data&&typeof data==='object'&&!Array.isArray(data)?data:null;
 }catch{return null}
 finally{reader.releaseLock()}
}
export class BearRoom {
 constructor(ctx,env){
  this.ctx=ctx;this.env=env;this.room=ctx.storage.kv.get('room')||null;this.timer=null;this.lastSave=0;
  if(this.room){
   const live=new Set(ctx.getWebSockets().map(ws=>this.attachment(ws)?.id));
   for(const p of this.room.players){if(p.connected&&!live.has(p.id)){p.connected=false;p.offlineAt=Date.now()}}
   if(this.room.phase==='countdown'||this.room.phase==='racing')this.startTimer();
  }
 }
 attachment(ws){try{return ws.deserializeAttachment()}catch{return null}}
 persist(){this.ctx.storage.kv.put('room',this.room);this.lastSave=Date.now()}
 live(p){return this.ctx.getWebSockets().filter(ws=>this.attachment(ws)?.id===p.id)}
 broadcast(){if(!this.room)return;const data=JSON.stringify(publicState(this.room));for(const ws of this.ctx.getWebSockets())try{ws.send(data)}catch{}}
 respond(ws,why){try{ws.send(JSON.stringify({type:'error',error:why}))}catch{}}
 async reset(){
  if(this.timer){clearInterval(this.timer);this.timer=null}
  for(const ws of this.ctx.getWebSockets())try{ws.close(1000,'La sala ha terminado')}catch{}
  this.room=null;await this.ctx.storage.deleteAll();await this.ctx.storage.deleteAlarm();
 }
 async fetch(request){
  const u=new URL(request.url), now=Date.now();
  if(request.method==='POST'&&u.pathname==='/permit'){
   const action=u.searchParams.get('action'); if(!Object.hasOwn(ADMISSION_LIMITS,action))return error('Solicitud inválida');
   const [minute,hour]=ADMISSION_LIMITS[action];const admissions=this.ctx.storage.kv.get('admissions')||{};
   const recent=(admissions[action]||[]).filter(t=>t>now-3600000&&t<=now);
   if(recent.length>=hour||recent.filter(t=>t>now-60000).length>=minute)return error('Hay demasiadas solicitudes. Inténtalo en un momento.',429);
   recent.push(now);admissions[action]=recent;this.ctx.storage.kv.put('admissions',admissions);
   return json({success:true});
  }
  if(this.room&&this.room.expiresAt<=now)await this.reset();
  if(request.method==='POST'&&u.pathname==='/create'){
   if(this.room)return error('La sala ya existe',409);
   const body=await smallJSON(request);if(!body)return error('Solicitud inválida');
   if(!CODE.test(body.code||''))return error('Código de sala no válido');
   // Re-check after async body reading so two requests cannot claim same room.
   if(this.room)return error('La sala ya existe',409);
   this.room=newRoom(body.code,body,now);this.persist();
   await this.ctx.storage.setAlarm(this.room.expiresAt);
   const p=this.room.players[0];return json({code:this.room.code,id:p.id,token:p.token},201);
  }
  if(!this.room)return error('No se encuentra la sala',404);
  if(request.method==='POST'&&u.pathname==='/join'){
   const body=await smallJSON(request);if(!body)return error('Solicitud inválida');
   if(!this.room||this.room.phase!=='lobby')return error('La carrera ya ha comenzado',409);
   pruneLobby(this.room,now);
   if(this.room.players.length>=8)return error('La sala está llena',409);
   const p=newPlayer(body,now);this.room.players.push(p);if(!this.room.host)this.room.host=p.id;
   this.persist();this.broadcast();return json({code:this.room.code,id:p.id,token:p.token});
  }
  if(request.method==='GET'&&u.pathname==='/socket'){
   if(request.headers.get('upgrade')?.toLowerCase()!=='websocket')return error('Se necesita una conexión de juego',426);
   const token=u.searchParams.get('token')||'';
   const p=TOKEN.test(token)&&this.room.players.find(x=>x.token===token&&!x.left);
   if(!p)return error('Sesión no válida',403);
   // One active socket per player; stale close events cannot revoke its replacement.
   const old=this.live(p);const pair=new WebSocketPair(),client=pair[0],server=pair[1];
   this.ctx.acceptWebSocket(server);server.serializeAttachment({id:p.id});
   for(const ws of old)try{ws.close(1000,'Reconectado')}catch{}
   p.connected=true;p.offlineAt=0;pruneLobby(this.room,now);this.persist();this.broadcast();
   return new Response(null,{status:101,webSocket:client});
  }
  return error('No encontrado',404);
 }
 webSocketMessage(ws,message){
  if(!this.room||typeof message!=='string'||message.length>512)return this.respond(ws,'Mensaje no válido');
  const a=this.attachment(ws),p=this.room.players.find(x=>x.id===a?.id);if(!p||!p.connected||ws.readyState!==1||!this.live(p).includes(ws))return;
  let m;try{m=JSON.parse(message)}catch{return this.respond(ws,'Mensaje no válido')}
  if(!m||typeof m!=='object')return;
  if(m.type==='start'){
   if(!begin(this.room,p.id)){return this.respond(ws,'El anfitrión necesita al menos dos jugadores conectados')}
   this.persist();this.broadcast();this.startTimer();
  } else if(m.type==='next-map'){
   if(!Number.isSafeInteger(m.mapNumber)||!nextMap(this.room,p.id,Date.now(),m.mapNumber))
    return this.respond(ws,'Todavía no se puede comenzar el siguiente mapa');
   this.persist();this.broadcast();this.ctx.waitUntil(this.ctx.storage.setAlarm(this.room.expiresAt));this.startTimer();
  } else if(m.type==='input'){handleInput(this.room,p,m)}
  else if(m.type==='leave'){try{ws.close(1000,'Saliste de la sala')}catch{};this.disconnect(ws,true)}
 }
 disconnect(ws,explicit=false){
  if(!this.room)return;
  const a=this.attachment(ws),p=this.room.players.find(x=>x.id===a?.id);if(!p)return;
  if(this.live(p).some(x=>x!==ws&&x.readyState===1))return;
  p.connected=false;p.offlineAt=Date.now();
  if(explicit&&this.room.phase==='lobby')this.room.players=this.room.players.filter(x=>x!==p);
  else if(explicit){
   p.left=true;
   if(p.status==='racing'||(this.room.phase==='countdown'&&p.status==='waiting'))p.status='disconnected';
  }
  if((this.room.phase==='countdown'||this.room.phase==='racing')&&!this.room.players.some(x=>x.status==='waiting'||x.status==='racing'))finish(this.room,Date.now());
  pruneLobby(this.room);this.persist();this.broadcast();
 }
 webSocketClose(ws){this.disconnect(ws);try{ws.close(1000,'Conexión cerrada')}catch{}}
 webSocketError(ws){this.disconnect(ws);try{ws.close(1011,'Error de conexión')}catch{}}
 startTimer(){
  if(this.timer)return;
  this.timer=setInterval(()=>{
   if(!this.room){clearInterval(this.timer);this.timer=null;return}
   const now=Date.now();step(this.room,now);
   if(this.room.phase==='results'){
    clearInterval(this.timer);this.timer=null;this.persist();this.ctx.waitUntil(this.ctx.storage.setAlarm(this.room.expiresAt));this.broadcast();return;
   }
   if(now-this.lastSave>=5000)this.persist();
   this.broadcast();
  },100);
 }
 async alarm(){
  if(!this.room)return;
  if(Date.now()>=this.room.expiresAt)await this.reset();
  else await this.ctx.storage.setAlarm(this.room.expiresAt);
 }
}
async function admit(env,action){
 // The fixed object is reachable only from this Worker, before allocating a room.
 const gate=env.BEAR_ROOMS.get(env.BEAR_ROOMS.idFromName('__bear_admission_v1__'));
 return gate.fetch('https://bear-room/permit?action='+action,{method:'POST'});
}
// Bind BEAR_ROOMS to BearRoom class; new_sqlite_classes migration.
export async function handleBearAPI(request,env){
 const u=new URL(request.url),path=u.pathname;
 if(!env.BEAR_ROOMS)return error('El modo multijugador no está disponible',503);
 const origin=request.headers.get('origin');
 if(origin&&origin!==u.origin)return error('Origen no permitido',403);
 if(request.method==='POST'&&(path==='/bear/api/create'||path==='/bear/api/join')){
  const body=await smallJSON(request);if(!body)return error('Solicitud inválida');
  if(path.endsWith('/create')){
   const allowed=await admit(env,'create');if(!allowed.ok)return allowed;
   for(let i=0;i<5;i++){
    const code=randomCode(),stub=env.BEAR_ROOMS.get(env.BEAR_ROOMS.idFromName(code));
    const r=await stub.fetch('https://bear-room/create',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...appearance(body),biome:body.biome,code})});
    if(r.status!==409)return r;
   }
   return error('No se pudo crear la sala. Inténtalo de nuevo',503);
  }
  const code=typeof body.code==='string'?body.code.trim().toUpperCase():'';
  if(!CODE.test(code))return error('Código de sala no válido');
  const allowed=await admit(env,'join');if(!allowed.ok)return allowed;
  const stub=env.BEAR_ROOMS.get(env.BEAR_ROOMS.idFromName(code));
  return stub.fetch('https://bear-room/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(appearance(body))});
 }
 const match=path.match(/^\/bear\/api\/room\/([A-HJ-NP-Z2-9]{6})$/);
 if(request.method==='GET'&&match){
  const token=u.searchParams.get('token')||'';
  if(!TOKEN.test(token))return error('Sesión no válida',403);
  const allowed=await admit(env,'socket');if(!allowed.ok)return allowed;
  const stub=env.BEAR_ROOMS.get(env.BEAR_ROOMS.idFromName(match[1]));
  return stub.fetch(new Request('https://bear-room/socket?token='+token,request));
 }
 return error('No encontrado',404);
}
