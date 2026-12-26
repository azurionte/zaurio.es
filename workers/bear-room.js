// Bear With Me: authoritative race and room service. No external dependencies.
const CODE=/^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN=/^[a-f0-9]{48}$/;
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BIOMES=['forest','river','snow'];
export const RACE_LENGTH=600;
export const SPEED=12;
const MAX_RACE=90, ROOM_TTL=15*60*1000, RESULTS_TTL=5*60*1000;
// One fixed, anonymous admission gate; no IP addresses or user identifiers are retained.
const ADMISSION_LIMITS={create:[8,60],join:[80,480],socket:[100,600]};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function randomHex(n){return Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('')}
function randomCode(){return Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>ALPHABET[x&31]).join('')}
function randomSeed(){return crypto.getRandomValues(new Uint32Array(1))[0]||1}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'}});
const error=(message,status=400)=>json({error:message},status);
function appearance(x={}){
 const b=typeof x.bear==='string'?x.bear.toLowerCase():'brown';
 const a=typeof x.accessory==='string'?x.accessory.toLowerCase():'none';
 const bears={brown:'brown',pardo:'brown',polar:'polar',panda:'panda'};
 const accessories={none:'none',glasses:'glasses',gafas:'glasses',hat:'hat',sombrero:'hat',vest:'vest',chaleco:'vest'};
 const name=typeof x.name==='string'?Array.from(x.name.replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim()).slice(0,24).join(''):'';
 return {name:name||'Oso',bear:Object.hasOwn(bears,b)?bears[b]:'brown',accessory:Object.hasOwn(accessories,a)?accessories[a]:'none',color:typeof x.color==='string'&&/^#[a-fA-F0-9]{6}$/.test(x.color)?x.color.toLowerCase():'#e09a47'};
}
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
function rng(seed){let n=seed>>>0||1;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/4294967296}}
export function buildCourse(seed,biome){
 const r=rng(seed), objects=[];let id=0;
 const add=(type,lane,z)=>objects.push({id:'o'+(++id),type,lane,z});
 // Every obstacle row leaves at least one unobstructed lane; the fish routes rotate.
 for(let z=18,i=0;z<RACE_LENGTH-15;z+=20,i++){
  const lane=Math.floor(r()*3)-1;
  add('fish',lane,z);
  if(i%3===0)add('fish',lane,z+4);
  const hazardZ=z+10;
  const hLane=Math.floor(r()*3)-1;
  const type=biome==='river'?(i%2===0?'gap':'rock'):biome==='snow'?(i%3===0?'gap':'rock'):(i%4===0?'gap':'log');
  add(type,hLane,hazardZ);
  if(i>1&&i%4===0){const other=[-1,0,1].filter(x=>x!==hLane)[Math.floor(r()*2)];add('rock',other,hazardZ)}
 }
 return objects.sort((a,b)=>a.z-b.z);
}
export function newPlayer(input,now=Date.now(),id=randomHex(8),token=randomHex(24)){
 return {id,token,...appearance(input),lane:0,targetLane:0,distance:0,y:0,score:0,status:'waiting',connected:false,reservedAt:now,offlineAt:0,lastInput:0,lastLaneAt:0,jumpAt:-10,slowUntil:0,fish:[],finishedAt:null};
}
export function newRoom(code,options={},now=Date.now()){
 const p=newPlayer(options,now); const seed=randomSeed();
 const biome=BIOMES.includes(options.biome)?options.biome:BIOMES[seed%BIOMES.length];
 return {code,host:p.id,phase:'lobby',seed,biome,createdAt:now,expiresAt:now+ROOM_TTL,startsAt:0,elapsed:0,players:[p],objects:buildCourse(seed,biome)};
}
export function pruneLobby(room,now=Date.now()){
 if(room.phase!=='lobby')return;
 room.players=room.players.filter(p=>p.connected||now-(p.offlineAt||p.reservedAt)<60000);
 if(!room.players.some(p=>p.id===room.host&&p.connected)){
  const candidate=room.players.find(p=>p.connected)||room.players[0];
  room.host=candidate?.id||null;
 }
}
export function begin(room,id,now=Date.now()){
 pruneLobby(room,now);
 if(room.phase!=='lobby'||id!==room.host||room.players.filter(p=>p.connected).length<2)return false;
 room.players=room.players.filter(p=>p.connected);
 for(const p of room.players){Object.assign(p,{lane:0,targetLane:0,distance:0,y:0,score:0,status:'waiting',lastInput:0,lastLaneAt:0,jumpAt:-10,slowUntil:0,fish:[],finishedAt:null})}
 room.phase='countdown';room.startsAt=now+3000;room.elapsed=0;room.expiresAt=Math.max(room.expiresAt,now+(MAX_RACE+5)*1000);return true;
}
export function handleInput(room,p,data,now=Date.now()){
 if(room.phase!=='racing'||p.status!=='racing'||!p.connected)return false;
 if(!Number.isInteger(data.lane)||data.lane < -1||data.lane>1||typeof data.jump!=='boolean')return false;
 if(now-p.lastInput<40)return false;
 p.lastInput=now;p.targetLane=data.lane;
 if(data.jump&&room.elapsed-p.jumpAt>=.9){p.jumpAt=room.elapsed}
 return true;
}
const height=(p,t)=>{const a=(t-p.jumpAt)/.78;return a>=0&&a<1?Math.sin(Math.PI*a)*1.95:0};
function finish(room,now){
 room.phase='results';room.expiresAt=now+RESULTS_TTL;
}
export function step(room,now=Date.now()){
 if(room.phase==='countdown'&&now>=room.startsAt){room.phase='racing';for(const p of room.players)if(p.status==='waiting')p.status='racing'}
 if(room.phase!=='racing')return;
 const target=clamp((now-room.startsAt)/1000,0,MAX_RACE);
 // Fixed substeps prevent skipping collisions on delayed callbacks.
 while(room.elapsed<target-1e-6&&room.players.some(p=>p.status==='racing')){
  const dt=Math.min(.05,target-room.elapsed); const t=room.elapsed+dt;
  for(const p of room.players){
   if(p.status!=='racing')continue;
   if(!p.connected&&p.offlineAt&&now-p.offlineAt>8000){p.status='disconnected';continue}
   // A lane change takes at least 180ms; changing from -1 to +1 crosses centre.
   if(p.lane!==p.targetLane&&t-p.lastLaneAt>=.18){p.lane+=Math.sign(p.targetLane-p.lane);p.lastLaneAt=t}
   const previous=p.distance;
   const movement=SPEED*(t<p.slowUntil ? .55 : 1)*dt;
   p.distance=Math.min(RACE_LENGTH,previous+movement);p.y=height(p,t);
   for(const o of room.objects){
    if(o.z<=previous||o.z>p.distance||o.lane!==p.lane)continue;
    if(o.type==='fish'){p.score+=10;p.fish.push(o.id)}
    else if(o.type==='gap'&&p.y<.72){p.status='fallen';p.distance=o.z;p.y=0;break}
    else if(o.type!=='gap'&&p.y<.72){p.score=Math.max(0,p.score-5);p.slowUntil=t+.7}
   }
   if(p.status==='racing'&&p.distance>=RACE_LENGTH){p.status='finished';p.finishedAt=t;p.y=0}
  }
  room.elapsed=t;
 }
 if(target>=MAX_RACE){for(const p of room.players)if(p.status==='racing')p.status='timeout'}
 if(!room.players.some(p=>p.status==='racing'))finish(room,now);
}
export function publicState(room,now=Date.now()){
 const players=room.players.map(({id,name,bear,accessory,color,lane,distance,y,score,status,connected,fish,finishedAt})=>({id,name,bear,accessory,color,lane,distance,y,score,status,connected,fish,finishedAt}));
 const active=players.filter(p=>p.status==='racing');
 const objects=room.phase==='racing'&&active.length?room.objects.filter(o=>active.some(p=>o.z>=p.distance-25&&o.z<=p.distance+130)):room.objects;
 const order={finished:0,racing:1,waiting:1,timeout:2,fallen:3,disconnected:4};
 const rankings=[...players].sort((a,b)=>(order[a.status]??5)-(order[b.status]??5)||b.score-a.score||b.distance-a.distance||(a.finishedAt??Infinity)-(b.finishedAt??Infinity)).map(p=>p.id);
 const winner=room.phase==='results'&&players.find(p=>p.id===rankings[0])?.status==='finished'?rankings[0]:null;
 return {type:'state',code:room.code,host:room.host,phase:room.phase,seed:room.seed,biome:room.biome,elapsed:room.elapsed,players,objects,countdown:room.phase==='countdown'?Math.max(0,Math.ceil((room.startsAt-now)/1000)):0,length:RACE_LENGTH,speed:SPEED,rankings,winner};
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
   const p=TOKEN.test(token)&&this.room.players.find(x=>x.token===token);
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
  } else if(m.type==='input'){handleInput(this.room,p,m)}
  else if(m.type==='leave'){try{ws.close(1000,'Saliste de la sala')}catch{};this.disconnect(ws,true)}
 }
 disconnect(ws,explicit=false){
  if(!this.room)return;
  const a=this.attachment(ws),p=this.room.players.find(x=>x.id===a?.id);if(!p)return;
  if(this.live(p).some(x=>x!==ws&&x.readyState===1))return;
  p.connected=false;p.offlineAt=Date.now();
  if(explicit&&this.room.phase==='lobby')this.room.players=this.room.players.filter(x=>x!==p);
  else if(explicit&&(p.status==='racing'||(this.room.phase==='countdown'&&p.status==='waiting')))p.status='disconnected';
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
