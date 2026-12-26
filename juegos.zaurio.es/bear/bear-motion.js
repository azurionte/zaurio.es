import { Quaternion, Vector3 } from 'three';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const lerp=(a,b,t)=>a+(b-a)*t;
const damp=(a,b,r,dt)=>lerp(a,b,1-Math.exp(-r*dt));
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const xAxis=new Vector3(1,0,0);

// Pure, local visual state. Do not predict or mutate the authoritative race state.
export function createBearMotion(){
 return {speed:0,sampleSpeed:0,stamp:null,distance:0,rawY:0,lastX:0,wasActive:false,air:0,pitch:0,yaw:0,bank:0,landingAge:1,land:0,phase:'idle',gait:0,pose:[0,0,0,0,0,0,0,0,0,0]};
}
// front upper, lower, pastern; hind upper, lower, pastern; spine, chest, neck, head.
const takeoff=[-.64,1.05,-.36,.40,-.48,.21,-.12,-.10,.09,.10];
const apex=[-.78,1.27,-.55,-.77,.92,-.42,-.07,-.04,.04,.05];
const touchdown=[-.55,.18,-.08,-.28,.28,-.10,.06,.12,-.10,-.08];
const compress=[-.18,.58,-.16,-.37,.60,-.20,.05,.09,-.08,-.04];

export function stepBearMotion(s,{active=false,dt=.016,speed=12,distance=0,elapsed,x=0,targetX=x,y=0}={}){
 dt=clamp(finite(dt,.016),.001,.12);speed=Math.max(1,finite(speed,12));
 distance=finite(distance);y=Math.max(0,finite(y));x=finite(x);targetX=finite(targetX,x);
 if(!active||!s.wasActive){
  s.stamp=Number.isFinite(elapsed)?elapsed:null;s.distance=distance;s.rawY=0;s.lastX=x;
  s.sampleSpeed=active?speed:0;s.landingAge=1;s.air=0;s.phase=active?'run':'idle';
 }
 if(active){
  if(Number.isFinite(elapsed)){
   if(s.stamp===null||elapsed<s.stamp){s.stamp=elapsed;s.distance=distance;}
   else if(elapsed-s.stamp>1e-4){s.sampleSpeed=clamp((distance-s.distance)/(elapsed-s.stamp),0,speed*1.35);s.stamp=elapsed;s.distance=distance;}
  }else if(Math.abs(distance-s.distance)>1e-5){s.sampleSpeed=clamp((distance-s.distance)/dt,0,speed*1.35);s.distance=distance;}
  if(s.rawY>.055&&y<=.055)s.landingAge=0;
  if(y>.055){
   const rising=y>s.rawY+.003,falling=y<s.rawY-.003;
   if(s.rawY<=.055||rising)s.phase='takeoff';else if(falling)s.phase='descent';
   if(y>1.72)s.phase='apex';
   s.landingAge=1;
  }else if(s.landingAge<.22){s.phase='landing';s.landingAge+=dt;}
  else s.phase='run';
 }else{s.phase='idle';s.landingAge=1;s.sampleSpeed=0;}
 s.speed=damp(s.speed,s.sampleSpeed,10,dt);
 s.gait=(s.gait+dt*(active?3+Math.max(0,s.speed/speed)*9:1.6))%(Math.PI*2);
 const airTarget=active?smooth(.045,.5,y):0;
 s.air=damp(s.air,airTarget,17,dt);
 const landTarget=s.phase==='landing'?Math.sin(Math.PI*clamp(s.landingAge/.22,0,1)):0;
 s.land=damp(s.land,landTarget,25,dt);
 const lateral=active?clamp((targetX-x)*.48+(x-s.lastX)/dt*.035,-1,1):0;
 s.yaw=damp(s.yaw,lateral*.22,11,dt);s.bank=damp(s.bank,-lateral*.14,11,dt);
 const pitch=s.phase==='takeoff'?-.16:s.phase==='descent'?.16:s.phase==='landing'?.08:0;
 s.pitch=damp(s.pitch,pitch,12,dt);
 const h=smooth(.15,1.65,y),pose=s.phase==='takeoff'?takeoff.map((a,i)=>lerp(a,apex[i],h)):s.phase==='descent'?touchdown.map((a,i)=>lerp(a,apex[i],h)):apex;
 for(let i=0;i<s.pose.length;i++)s.pose[i]=damp(s.pose[i],s.air*pose[i]+s.land*compress[i],16,dt);
 s.rawY=y;s.lastX=x;s.wasActive=active;
 return s;
}

// Relative-to-rest joint targets blend into the existing idle / run clip. Remove the
// previous frame's layer before advancing AnimationMixer, including bones without tracks.
export function createBearSkeletonPose(model){
 const slots={front_upper:0,front_lower:1,front_pastern:2,hind_upper:3,hind_lower:4,hind_pastern:5,spine:6,chest:7,neck1:8,neck2:8,head:9};
 const joints=[];model.traverse(b=>{if(!b.isBone)return;const name=b.name.toLowerCase().replace(/_[lr]$/,'');if(!(name in slots))return;
  joints.push({bone:b,slot:slots[name],rest:b.quaternion.clone(),base:b.quaternion.clone()});
 });
 return {joints,target:new Quaternion(),applied:false};
}
export function clearBearSkeletonPose(p){
 if(!p.applied)return;
 for(const j of p.joints)j.bone.quaternion.copy(j.base);
 p.applied=false;
}
export function applyBearSkeletonPose(p,s){
 const weight=clamp(Math.max(s.air,s.land*.74),0,1);
 if(weight<.003)return;
 for(const j of p.joints){
  j.base.copy(j.bone.quaternion);
  p.target.setFromAxisAngle(xAxis,s.pose[j.slot]/Math.max(.15,weight)).premultiply(j.rest);
  j.bone.quaternion.slerp(p.target,weight);
 }
 p.applied=true;
}

export function bearRunTimeScale(motion,baseSpeed=12){
 // Match the existing full-speed gait, but visibly slow when gameplay slows.
 return clamp(1.17*motion.speed/Math.max(1,baseSpeed),.36,1.45)*(1-.73*motion.air);
}
