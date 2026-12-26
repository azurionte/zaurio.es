// Shared deterministic race rules. Client practice is offline; multiplayer remains authoritative in the Worker.
const BIOMES=['forest','river','snow'];
export const RACE_LENGTH=600;
export const SPEED=12;
export const MAX_RACE=90, ROOM_TTL=15*60*1000, RESULTS_TTL=5*60*1000;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function randomHex(n){return Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('')}
function randomSeed(){return crypto.getRandomValues(new Uint32Array(1))[0]||1}
export function appearance(x={}){
 const b=typeof x.bear==='string'?x.bear.toLowerCase():'brown';
 const a=typeof x.accessory==='string'?x.accessory.toLowerCase():'none';
 const bears={brown:'brown',pardo:'brown',polar:'polar',panda:'panda'};
 const accessories={none:'none',glasses:'glasses',gafas:'glasses',hat:'hat',sombrero:'hat',vest:'vest',chaleco:'vest'};
 const name=typeof x.name==='string'?Array.from(x.name.replace(/[\u0000-\u001f\u007f-\u009f]/g,'').trim()).slice(0,24).join(''):'';
 return {name:name||'Oso',bear:Object.hasOwn(bears,b)?bears[b]:'brown',accessory:Object.hasOwn(accessories,a)?accessories[a]:'none',color:typeof x.color==='string'&&/^#[a-fA-F0-9]{6}$/.test(x.color)?x.color.toLowerCase():'#e09a47'};
}
function rng(seed){let n=seed>>>0||1;return ()=>{n^=n<<13;n^=n>>>17;n^=n<<5;return (n>>>0)/4294967296}}
export function buildCourse(seed,biome){
 const r=rng(seed), powerRng=rng(seed^0x9e3779b9), objects=[];let id=0;
 const add=(type,lane,z)=>objects.push({id:'o'+(++id),type,lane,z});
 // Every obstacle row leaves at least one unobstructed lane; the fish routes rotate.
 for(let z=18,i=0;z<RACE_LENGTH-15;z+=20,i++){
  const lane=Math.floor(r()*3)-1;
  add('fish',lane,z);
  if(i%3===0)add('fish',lane,z+4);
  // Separate RNG preserves hazard and fish placements; pickup is away from hazard rows.
  if(i%5===1)add('squirrel',Math.floor(powerRng()*3)-1,z+6);
  const hazardZ=z+10;
  const hLane=Math.floor(r()*3)-1;
  const type=biome==='river'?(i%2===0?'gap':'rock'):biome==='snow'?(i%3===0?'gap':'rock'):(i%4===0?'gap':'log');
  add(type,hLane,hazardZ);
  if(i>1&&i%4===0){const other=[-1,0,1].filter(x=>x!==hLane)[Math.floor(r()*2)];add('rock',other,hazardZ)}
 }
 return objects.sort((a,b)=>a.z-b.z);
}
export function newPlayer(input,now=Date.now(),id=randomHex(8),token=randomHex(24)){
 return {id,token,...appearance(input),lane:0,targetLane:0,distance:0,y:0,score:0,status:'waiting',connected:false,reservedAt:now,offlineAt:0,lastInput:0,lastLaneAt:0,jumpAt:-10,slowUntil:0,fish:[],inventory:0,pickedSquirrels:[],clearedObstacles:[],lastSkillAt:-10,finishedAt:null};
}
export function newRoom(code,options={},now=Date.now()){
 const p=newPlayer(options,now); const seed=randomSeed();
 const biome=BIOMES.includes(options.biome)?options.biome:BIOMES[seed%BIOMES.length];
 return {code,host:p.id,phase:'lobby',seed,biome,createdAt:now,expiresAt:now+ROOM_TTL,startsAt:0,elapsed:0,players:[p],objects:buildCourse(seed,biome),projectiles:[],nextProjectile:1,solo:false};
}
export function pruneLobby(room,now=Date.now()){
 if(room.phase!=='lobby')return;
 room.players=room.players.filter(p=>p.connected||now-(p.offlineAt||p.reservedAt)<60000);
 if(!room.players.some(p=>p.id===room.host&&p.connected)){
  const candidate=room.players.find(p=>p.connected)||room.players[0];
  room.host=candidate?.id||null;
 }
}
export function begin(room,id,now=Date.now(),minPlayers=2){
 pruneLobby(room,now);
 if(room.phase!=='lobby'||id!==room.host||room.players.filter(p=>p.connected).length<minPlayers)return false;
 room.players=room.players.filter(p=>p.connected);
 for(const p of room.players){Object.assign(p,{lane:0,targetLane:0,distance:0,y:0,score:0,status:'waiting',lastInput:0,lastLaneAt:0,jumpAt:-10,slowUntil:0,fish:[],inventory:0,pickedSquirrels:[],clearedObstacles:[],lastSkillAt:-10,finishedAt:null})}
 room.projectiles=[];room.nextProjectile=1;room.solo=minPlayers===1;
 room.phase='countdown';room.startsAt=now+3000;room.elapsed=0;room.expiresAt=Math.max(room.expiresAt,now+(MAX_RACE+5)*1000);return true;
}
export function handleInput(room,p,data,now=Date.now()){
 if(room.phase!=='racing'||p.status!=='racing'||!p.connected)return false;
 if(!Number.isInteger(data.lane)||data.lane < -1||data.lane>1||typeof data.jump!=='boolean'||(data.skill!==undefined&&typeof data.skill!=='boolean'))return false;
 // Drop only redundant no-op packets; distinct thumb actions must not cancel each other.
 if(now-p.lastInput<40&&data.lane===p.targetLane&&!data.jump&&!data.skill)return false;
 p.lastInput=now;p.targetLane=data.lane;
 if(data.jump&&room.elapsed-p.jumpAt>=.9){p.jumpAt=room.elapsed}
 if(data.skill===true&&(p.inventory||0)>0&&room.elapsed-(p.lastSkillAt??-10)>=2){
  p.inventory=0;p.lastSkillAt=room.elapsed;room.projectiles??=[];room.nextProjectile??=1;
  room.projectiles.push({id:'s'+room.nextProjectile++,ownerId:p.id,lane:p.lane,z:p.distance,originZ:p.distance});
 }
 return true;
}
const height=(p,t)=>{const a=(t-p.jumpAt)/.78;return a>=0&&a<1?Math.sin(Math.PI*a)*1.95:0};
export function finish(room,now){
 room.phase='results';room.expiresAt=now+RESULTS_TTL;room.projectiles=[];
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
    else if(o.type==='squirrel'){p.pickedSquirrels??=[];if(!p.pickedSquirrels.includes(o.id)){p.pickedSquirrels.push(o.id);p.inventory=1}}
    else if((p.clearedObstacles||[]).includes(o.id))continue;
    else if(o.type==='gap'&&p.y<.72){p.status='fallen';p.distance=o.z;p.y=0;break}
    else if(o.type!=='gap'&&p.y<.72){p.score=Math.max(0,p.score-5);p.slowUntil=t+.7}
   }
   if(p.status==='racing'&&p.distance>=RACE_LENGTH){p.status='finished';p.finishedAt=t;p.y=0}
  }
  // Resolve powerups after movement, independent of player iteration order.
  const remaining=[];
  for(const s of room.projectiles||[]){
   const owner=room.players.find(p=>p.id===s.ownerId);
   if(!owner||owner.status!=='racing')continue;
   const oldZ=s.z;s.z=Math.min(s.originZ+42,RACE_LENGTH,s.z+30*dt);
   if(room.solo){
    owner.clearedObstacles??=[];
    const obstacle=room.objects.find(o=>(o.type==='log'||o.type==='rock')&&o.lane===s.lane&&o.z>oldZ&&o.z<=s.z&&!owner.clearedObstacles.includes(o.id));
    if(obstacle){owner.clearedObstacles.push(obstacle.id);continue}
   }else{
    const rival=room.players.filter(p=>p.id!==s.ownerId&&p.status==='racing'&&p.lane===s.lane&&p.distance>=owner.distance&&p.distance>=oldZ-.5&&p.distance<=s.z+.5).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id))[0];
    if(rival){rival.slowUntil=Math.max(rival.slowUntil,t+1.5);continue}
   }
   if(s.z<s.originZ+42&&s.z<RACE_LENGTH)remaining.push(s);
  }
  room.projectiles=remaining;room.elapsed=t;
 }
 if(target>=MAX_RACE){for(const p of room.players)if(p.status==='racing')p.status='timeout'}
 if(!room.players.some(p=>p.status==='racing'))finish(room,now);
}
export function publicState(room,now=Date.now()){
 const players=room.players.map(({id,name,bear,accessory,color,lane,distance,y,score,status,connected,fish,finishedAt,inventory=0,pickedSquirrels=[],clearedObstacles=[]})=>({id,name,bear,accessory,color,lane,distance,y,score,status,connected,fish,finishedAt,inventory,pickedSquirrels,clearedObstacles}));
 const active=players.filter(p=>p.status==='racing');
 const objects=room.phase==='racing'&&active.length?room.objects.filter(o=>active.some(p=>o.z>=p.distance-25&&o.z<=p.distance+130)):room.objects;
 const order={finished:0,racing:1,waiting:1,timeout:2,fallen:3,disconnected:4};
 const rankings=[...players].sort((a,b)=>(order[a.status]??5)-(order[b.status]??5)||b.score-a.score||b.distance-a.distance||(a.finishedAt??Infinity)-(b.finishedAt??Infinity)).map(p=>p.id);
 const winner=room.phase==='results'&&players.find(p=>p.id===rankings[0])?.status==='finished'?rankings[0]:null;
 return {type:'state',code:room.code,host:room.host,phase:room.phase,seed:room.seed,biome:room.biome,elapsed:room.elapsed,players,objects,countdown:room.phase==='countdown'?Math.max(0,Math.ceil((room.startsAt-now)/1000)):0,length:RACE_LENGTH,speed:SPEED,rankings,winner,projectiles:(room.projectiles||[]).map(({id,ownerId,lane,z})=>({id,ownerId,lane,z}))};
}
