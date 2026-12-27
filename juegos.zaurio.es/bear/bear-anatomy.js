import {Float32BufferAttribute} from 'three';
// Anatomical mass added to the existing artist-authored rest mesh. This
// deforms the original fur, muzzle, pad, claw, teeth and eye primitives
// consistently; their skeleton, skin weights, bind matrices, tracks and foot
// contact remain untouched. Applied once before building the guard coat.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const lerp=(a,b,t)=>a+(b-a)*t;
const gauss=(x,c,w)=>Math.exp(-Math.pow((x-c)/w,2));

const PROPORTIONS={
 brown:{chest:1.58,barrel:1.56,rump:1.14,neck:1.31,head:1.025,snout:.048,muzzle:.95,brow:.020,tail:.58,belly:.090,hump:.128,back:.035,upper:1.43,lower:1.30,paw:1.25,upperZ:1.24,lowerZ:1.24,pawZ:1.18,frontX:.15,hindX:.16,frontTop:.34,frontLower:.16,frontPaw:.30,hindTop:-.72,hindLower:-.72,hindPaw:-.70},
 panda:{chest:1.53,barrel:1.66,rump:1.20,neck:1.30,head:1.025,snout:.010,muzzle:1.00,brow:.010,tail:.73,belly:.120,hump:.056,back:.047,upper:1.46,lower:1.34,paw:1.27,upperZ:1.30,lowerZ:1.27,pawZ:1.15,frontX:.15,hindX:.16,frontTop:.28,frontLower:.09,frontPaw:.23,hindTop:-.70,hindLower:-.71,hindPaw:-.70},
 polar:{chest:1.47,barrel:1.52,rump:1.12,neck:1.27,head:1.015,snout:.058,muzzle:.92,brow:.015,tail:.55,belly:.073,hump:.049,back:.033,upper:1.36,lower:1.28,paw:1.26,upperZ:1.21,lowerZ:1.23,pawZ:1.22,frontX:.13,hindX:.14,frontTop:.21,frontLower:.04,frontPaw:.17,hindTop:-.74,hindLower:-.74,hindPaw:-.72}
};
const component=(a,i,k)=>k===0?a.getX(i):k===1?a.getY(i):k===2?a.getZ(i):a.getW(i);
function boneFeature(name){
 if(name.startsWith('Front_')||name.startsWith('Hind_'))return {type:name.includes('Upper')?'upper':name.includes('Paw')?'paw':name.includes('Pastern')?'pastern':'lower',front:name.startsWith('Front'),side:name.endsWith('_L')?1:-1};
 if(/^Neck/.test(name))return {type:'neck'};
 if(/^(Head|Jaw|Ear|Eye)/.test(name))return {type:'head'};
 if(/^Tail/.test(name))return {type:'tail'};
 return {type:'torso'};
}
// Pure weighted rest-coordinate map. All primitives share precisely the
// same anatomical transform at coincident skin points.
export function deformBearPoint(x,y,z,features,weights,kind,out=[0,0,0]){
 const c=PROPORTIONS[kind]||PROPORTIONS.brown;let dx=0,dy=0,dz=0,sum=0;
 for(let k=0;k<features.length;k++){const f=features[k],w=weights[k];if(!f||w<=0)continue;let X=x,Y=y,Z=z;
  if(f.type==='torso'){
   // A broad thorax and barrel flow into the rounded haunches, not a
   // single inflated rump. Lift the grizzly's characteristic shoulder hump.
   const chest=gauss(z,.14,.40),rump=smooth(-.53,-.90,z);
   const continuousWaist=.075*gauss(z,-.43,.30)*(1-smooth(.26,.46,y));
   const lateral=lerp(lerp(c.barrel,c.rump,rump),c.chest,chest)+continuousWaist;
   X=x*lateral;
   // Restore a continuous rounded central rump over the upper thighs,
   // rather than exaggerating the two separately posed hind muscles.
   Z=z-.060*gauss(z,-.83,.22)*(1-smooth(.035,.21,Math.abs(x)))*smooth(-.07,.19,y);
   const lower=(1-smooth(-.16,.19,y))*(1-.38*gauss(z,.62,.20));
   Y=y-c.belly*lower+c.hump*gauss(z,.17,.34)*smooth(.12,.46,y)+c.back*smooth(.17,.43,y)*(1-.3*chest);
  }else if(f.type==='neck'){
   // Thick neck merges shoulder/chest with the existing distinctive head.
   const neckFade=smooth(.68,.35,z);X=x*lerp(1.09,c.neck,neckFade);
   Y=y+c.hump*.37*gauss(z,.40,.25)*smooth(.13,.43,y)-c.belly*.24*(1-smooth(-.04,.18,y));
  }else if(f.type==='head'){
   // Snout/eyes remain aligned; their minor proportional change is shared.
   const snout=smooth(.65,.97,z);
   X=x*lerp(c.head,c.muzzle,snout);
   Z=z+c.snout*snout;Y=y+c.brow*gauss(z,.76,.14)*smooth(.24,.43,y)-.014*snout;
  }else if(f.type==='tail'){
   const tailBaseY=kind==='polar'?.35:kind==='panda'?.30:.25;
   X=x*(c.tail+.13);Y=tailBaseY+(y-tailBaseY)*(c.tail+.15);
   Z=-.82+(z+.82)*c.tail;
  }else{
   const side=f.side,front=f.front,cx=side*(front?c.frontX:c.hindX);
   const cz=f.type==='upper'?(front?c.frontTop:c.hindTop):f.type==='lower'||f.type==='pastern'?(front?c.frontLower:c.hindLower):(front?c.frontPaw:c.hindPaw);
   const width=f.type==='upper'?(front?c.upper:lerp(1,c.upper,.24)):f.type==='lower'?lerp(1.13,c.lower,smooth(-.42,-.10,y)):f.type==='pastern'?1.12:c.paw;
   const depth=f.type==='upper'?(front?c.upperZ:lerp(1,c.upperZ,.13)):f.type==='lower'?lerp(1.12,c.lowerZ,smooth(-.42,-.11,y)):f.type==='pastern'?1.10:c.pawZ;
   // Widen the upper attachment to meet the heavier trunk. The center of
   // every paw stays where the original skeleton planted it.
   const outward=f.type==='upper'?(front?.051:.008)*smooth(-.26,.15,y):f.type==='lower'?.009*smooth(-.38,-.05,y):0;
   X=cx+(x-cx)*width+side*outward;
   if(f.type!=='upper')X=side*Math.max(.012,side*X);
   Z=z+clamp((z-cz)*(depth-1),-.052,.052);
   // A broad, continuous croup is a bear silhouette; do not extend the
   // two lateral hind muscles into separate, round posterior lobes.
   if(!front&&f.type==='upper'){
    const outerCroup=(1-smooth(-.86,-.57,z))*smooth(.12,.31,Math.abs(x))*smooth(-.10,.25,y);
    Z+=.042*outerCroup;X-=side*.013*outerCroup;
   }
   if(f.type==='upper')Y=y+c.hump*.18*gauss(z,.10,.46)*smooth(.04,.33,y)-c.belly*(front?.25:.10)*gauss(y,-.11,.16);
  }
  dx+=(X-x)*w;dy+=(Y-y)*w;dz+=(Z-z)*w;sum+=w;
 }
 if(sum>1e-8){dx/=sum;dy/=sum;dz/=sum;}
 // Final continuous surface correction across the welded pelvis and the
 // upper hind-leg patch, independent of how its bone weights were authored.
 // A grizzly/polar bear tapers gently toward the croup, while a panda keeps
 // the broad rounded barrel. The lower leg/paw never participates.
 const croup=(1-smooth(-.79,-.43,z))*smooth(-.20,.12,y)*smooth(.12,.28,Math.abs(x));
 const trim=kind==='panda'?.038:kind==='polar'?.058:.052;
 dx-=Math.sign(x)*trim*croup;dz+=(kind==='panda'?.037:.055)*croup;
 // Keep all paw soles and the lower leg's authoritative vertical contact.
 // Fade vertical sculpting to zero well above the minimum of any species.
 dy*=smooth(-.32,-.17,y);
 out[0]=x+dx;out[1]=y+dy;out[2]=z+dz;return out;
}

// Finite-difference the same smooth coordinate map along the original
// tangent frame. Keeps UV seam normals from the authored mesh instead of
// recomputing triangle normals on disconnected UV islands.
function deformNormal(x,y,z,nx,ny,nz,features,weights,kind,buf){
 let tx,ty,tz;if(Math.abs(ny)<.82){tx=-nz;ty=0;tz=nx;}else{tx=0;ty=nz;tz=-ny;}
 const tl=Math.hypot(tx,ty,tz)||1;tx/=tl;ty/=tl;tz/=tl;
 const bx=ny*tz-nz*ty,by=nz*tx-nx*tz,bz=nx*ty-ny*tx,e=.0016;
 const [a,b,c,d]=buf;
 deformBearPoint(x+tx*e,y+ty*e,z+tz*e,features,weights,kind,a);
 deformBearPoint(x-tx*e,y-ty*e,z-tz*e,features,weights,kind,b);
 deformBearPoint(x+bx*e,y+by*e,z+bz*e,features,weights,kind,c);
 deformBearPoint(x-bx*e,y-by*e,z-bz*e,features,weights,kind,d);
 const ux=a[0]-b[0],uy=a[1]-b[1],uz=a[2]-b[2],vx=c[0]-d[0],vy=c[1]-d[1],vz=c[2]-d[2];
 let qx=uy*vz-uz*vy,qy=uz*vx-ux*vz,qz=ux*vy-uy*vx;
 const l=Math.hypot(qx,qy,qz);if(l<1e-9)return [nx,ny,nz];
 if(qx*nx+qy*ny+qz*nz<0){qx=-qx;qy=-qy;qz=-qz;}
 return [qx/l,qy/l,qz/l];
}
export function sculptBearAnatomy(root,kind){
 if(!root||root.userData.bearAnatomyMass)return;
 root.userData.bearAnatomyMass=kind;
 const processed=new Set();root.traverse(mesh=>{
  if(!mesh.isSkinnedMesh||mesh.userData.bearGuardHair||processed.has(mesh.geometry))return;
  const g=mesh.geometry,p=g.attributes.position,n=g.attributes.normal,joints=g.attributes.skinIndex,weights=g.attributes.skinWeight;
  if(!p||!n||!joints||!weights||!mesh.skeleton)return;
  processed.add(g);const featureTable=mesh.skeleton.bones.map(b=>boneFeature(b.name));
  const nextP=new Float32Array(p.count*3),nextN=new Float32Array(n.count*3),ws=[0,0,0,0],fs=[null,null,null,null],result=[0,0,0],normalBuf=[[0,0,0],[0,0,0],[0,0,0],[0,0,0]];
  for(let i=0;i<p.count;i++){
   for(let k=0;k<4;k++){ws[k]=component(weights,i,k);fs[k]=featureTable[component(joints,i,k)];}
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
   deformBearPoint(x,y,z,fs,ws,kind,result);nextP.set(result,i*3);
   nextN.set(deformNormal(x,y,z,nx,ny,nz,fs,ws,kind,normalBuf),i*3);
  }
  // Wild bears have small, inset eyes. Scale each separate eyeball
  // uniformly about its own center, keeping the original pupil/UV and
  // lifting it a tiny amount forward so it never vanishes into the fur.
  if(mesh.material?.name==='Eye_Dark'){
   const sums=[[0,0,0,0],[0,0,0,0]],scale=kind==='panda'?.88:.84;
   for(let i=0;i<nextP.length;i+=3){const q=sums[nextP[i]<0?0:1];q[0]+=nextP[i];q[1]+=nextP[i+1];q[2]+=nextP[i+2];q[3]++;}
   for(const q of sums)if(q[3])for(let k=0;k<3;k++)q[k]/=q[3];
   for(let i=0;i<nextP.length;i+=3){const q=sums[nextP[i]<0?0:1];for(let k=0;k<3;k++)nextP[i+k]=q[k]+(nextP[i+k]-q[k])*scale;nextP[i+2]+=.003;}
  }
  // Float attributes contain the same normalized local coordinate system
  // as the quantized originals; inverse binds and animation stay unchanged.
  g.setAttribute('position',new Float32BufferAttribute(nextP,3));
  g.setAttribute('normal',new Float32BufferAttribute(nextN,3));
  g.computeBoundingBox();g.computeBoundingSphere();mesh.boundingBox=null;mesh.boundingSphere=null;g.userData.bearAnatomy=kind;
 });
}
