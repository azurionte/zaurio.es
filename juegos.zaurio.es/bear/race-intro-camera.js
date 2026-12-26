// Countdown-only, presentation-side camera. It neither delays the start nor
// accepts input on behalf of the player. Server/solo clock remains authoritative.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*u*(u*(u*6-15)+10)};
const lerp=(a,b,t)=>a+(b-a)*t;
export function createRaceIntroClock(){return {key:null,startedAt:0,lastRemaining:undefined,serverAt:0,progress:0,duration:6000};}
export function raceIntroProgress(clock,state,now,reduced=false){
 if(state?.phase!=='countdown'){clock.key=null;return 1;}
 const key=String(state.code||'solo')+'|'+String(state.mapNumber||1)+'|'+String(state.seed||0);
 const explicit=Number.isFinite(state.countdownRemainingMs),reported=explicit?Math.max(0,state.countdownRemainingMs):Math.max(0,(Number(state.countdown)||0)*1000);
 if(clock.key!==key){
  clock.key=key;clock.duration=Math.max(1000,Number(state.countdownDurationMs)||Math.max(3000,reported||6000));
  clock.startedAt=now;clock.serverAt=now;clock.lastRemaining=reported||clock.duration;clock.progress=0;
 }else if(explicit&&reported!==clock.lastRemaining){
  clock.lastRemaining=reported;clock.serverAt=now;
 }else if(!explicit&&reported>0&&reported<clock.lastRemaining){
  // The legacy ceiling-second signal only tightens, never rewinds the camera.
  clock.lastRemaining=Math.min(reported,Math.max(0,clock.lastRemaining-(now-clock.serverAt)));
  clock.serverAt=now;
 }
 const predicted=Math.max(0,clock.lastRemaining-(now-clock.serverAt));
 clock.progress=Math.max(clock.progress,clamp(1-predicted/clock.duration,0,1));
 return reduced?1:clock.progress;
}
export function raceIntroPose(progress,{x=0,z=0,portrait=false,side=1}={}){
 const t=clamp(progress,0,1),u=smooth(0,.92,t),a=Math.PI*u;
 const gameX=x*.66,gameY=portrait?4.1:3.95,gameLookX=x*(portrait?.96:.38);
 // A front reveal, rising side arc, then a descend to the familiar follow
 // position. The whole orbit stays inside the clear playable tree corridor.
 const arcX=(portrait?4.05:4.7)*Math.sin(a),radius=lerp(portrait?6.6:8.4,6.7,u);
 const cam=[gameX+side*(arcX+.45*(1-u)),lerp(portrait?2.8:3.1,gameY,u)+.42*Math.sin(a),z+Math.cos(a)*radius];
 const aim=smooth(.72,.92,t),look=[lerp(x,gameLookX,aim),lerp(1.13,1.30,aim),z+lerp(.14,7.5,aim)];
 const fov=54+(portrait?24:7)*Math.pow(Math.sin(a),1.25);
 // At the end, exactly match the normal view; no numerical pi residue.
 return t>=.92?{cam:[gameX,gameY,z-6.7],look:[gameLookX,1.3,z+7.5],fov:54}:{cam,look,fov};
}
