import {Float32BufferAttribute,Uint16BufferAttribute} from 'three';
// Anatomical mass added to the existing artist-authored rest mesh. This
// deforms the original fur, muzzle, pad, claw, teeth and eye primitives
// consistently; their skeleton, skin weights, bind matrices, tracks and foot
// contact remain untouched. Applied once before building the guard coat.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const lerp=(a,b,t)=>a+(b-a)*t;
const gauss=(x,c,w)=>Math.exp(-Math.pow((x-c)/w,2));

// Body-width envelope sampled along the original normalized rest mesh; target
// radii are anatomically continuous, not selected according to a bone weight.
// A common trunk envelope reaches down over the thighs and shoulder girdle,
// with a smooth fade to the separate, articulated lower limbs. Original
// profiles measured from all mesh vertices at 0.1-unit intervals.
const Z0=-.9, STEP=.1;
const SHAPE={
 brown:{source:[.256,.305,.312,.309,.277,.215,.225,.224,.224,.224,.250,.272,.277,.274,.241,.228,.209],target:[.257,.318,.347,.360,.367,.370,.372,.374,.377,.380,.381,.381,.377,.360,.319,.270,.214],top:[.31,.34,.36,.39,.42,.45,.47,.49,.51,.55,.59,.63,.63,.61,.57,.53,.49],center:.09,belly:.108,hump:.115,back:.035,neck:.065,lower:1.32,paw:1.33,footDepth:1.16,frontX:.15,hindX:.16,frontCenter:.30,hindCenter:-.70,head:1.025,snout:.048,muzzle:.95,brow:.020,tail:.69,tailY:.25},
 panda:{source:[.272,.319,.324,.321,.288,.226,.232,.231,.230,.252,.278,.286,.284,.264,.249,.240,.229],target:[.275,.339,.365,.382,.391,.395,.398,.400,.400,.399,.395,.390,.378,.359,.315,.274,.235],top:[.35,.39,.41,.42,.44,.47,.48,.48,.48,.49,.50,.53,.55,.57,.58,.58,.55],center:.065,belly:.139,hump:.037,back:.070,neck:.075,lower:1.40,paw:1.32,footDepth:1.17,frontX:.15,hindX:.16,frontCenter:.23,hindCenter:-.70,head:1.025,snout:.01,muzzle:1,brow:.01,tail:.72,tailY:.30},
 polar:{source:[.247,.281,.285,.273,.218,.201,.203,.203,.203,.237,.252,.253,.241,.175,.160,.146,.140],target:[.252,.318,.346,.369,.385,.392,.395,.396,.394,.387,.376,.363,.346,.309,.259,.211,.164],top:[.39,.42,.43,.45,.45,.45,.45,.45,.44,.43,.43,.43,.44,.44,.45,.45,.47],center:.09,belly:.118,hump:.015,back:.054,neck:.080,lower:1.40,paw:1.43,footDepth:1.24,frontX:.13,hindX:.14,frontCenter:.17,hindCenter:-.72,head:1.015,snout:.058,muzzle:.92,brow:.015,tail:.62,tailY:.35}
};
// Monotonic cubic-profile interpolation, avoiding abrupt radial slopes.
function profile(values,z){const u=clamp((z-Z0)/STEP,0,values.length-1);const i=Math.min(values.length-2,Math.floor(u)),t=u-i;const a=values[i],b=values[i+1],d=b-a;const p=values[Math.max(0,i-1)],q=values[Math.min(values.length-1,i+2)];const slope=(x,y)=>x*y>0?2*x*y/(x+y):0;const m=slope(a-p,d),n=slope(d,q-b);return (2*t*t*t-3*t*t+1)*a+(t*t*t-2*t*t+t)*m+(-2*t*t*t+3*t*t)*b+(t*t*t-t*t)*n;}
const component=(a,i,k)=>k===0?a.getX(i):k===1?a.getY(i):k===2?a.getZ(i):a.getW(i);
function boneFeature(name){return {type:/^Tail/.test(name)?'tail':'body'};}
export function deformBearPoint(x,y,z,features,weights,kind,out=[0,0,0]){
 const c=SHAPE[kind]||SHAPE.brown,side=Math.sign(x),ax=Math.abs(x);
 // The thigh and shoulder are part of the continuous body down to the
 // elbow/stifle. Below there, follow two separately planted limb axes.
 const attachmentZone=clamp(gauss(z,.24,.31)+gauss(z,-.72,.25),0,1);
 const trunk=smooth(lerp(-.35,-.18,attachmentZone),lerp(.04,.22,attachmentZone),y)*(1-smooth(.57,.76,z));
 const nose=smooth(.66,.97,z),head=smooth(.64,.83,z);
 const source=profile(c.source,z),target=profile(c.target,z);
 const trunkWidth=clamp(target/source,.88,2.14);
 const front=smooth(-.33,-.03,z),cx=lerp(c.hindX,c.frontX,front),cz=lerp(c.hindCenter,c.frontCenter,front);
 const foot=smooth(-.44,-.63,y),middle=gauss(y,-.35,.17);
 // Strong, tapered bear lower limbs, rather than a constant-radius cylinder.
 const limbWidth=lerp(1.13,c.lower,middle);const lw=lerp(limbWidth,c.paw,foot);
 const limbX=side*Math.max(0,cx+(ax-cx)*lw);
 const limbZ=z+clamp((z-cz)*(lerp(1.10,c.footDepth,foot)-1),-.045,.045);
 let X=lerp(limbX,x*trunkWidth,trunk),Z=lerp(limbZ,z,trunk),Y=y;
 // A deep rib cage, full flank and rounded belly carry smoothly through the
 // groin. Lowering ONLY the trunk preserves the original exact paw soles.
 const barrel=(smooth(-.94,-.65,z)*(1-smooth(.35,.68,z)));
 const lowerTrunk=gauss(y,.005,.23)*smooth(-.34,-.16,y);
 Y-=c.belly*barrel*lowerTrunk;
 // Connected dorsal line. Grizzly target is highest above front shoulders;
 // panda is rounded; polar has no exaggerated shoulder hump.
 Y+=c.back*barrel*smooth(.06,.40,y)+c.hump*gauss(z,.14,.40)*smooth(.08,.47,y);
 // Fit the upper trunk to an elliptical anatomical envelope along the
 // continuous spinal axis. This removes separate rounded shoulder, loin
 // and rump forms already sculpted into the source model, while preserving
 // its actual mesh topology, head, limb separations and animation.
 const contourFade=smooth(-.94,-.77,z)*(1-smooth(.36,.58,z))*smooth(-.025,.20,y);
 const top=profile(c.top,z),ry=Math.max(.15,top-c.center),rx=Math.max(.15,target);
 const radial=Math.hypot(X/rx,(Y-c.center)/ry);
 if(radial>.16){const fit=clamp(1/radial,.70,1.35),f=lerp(1,fit,.76*contourFade);X*=f;Y=c.center+(Y-c.center)*f;}
 // The croup is one curve across the midline, not a pair of spherical lobes.
 const posterior=smooth(-.58,-.91,z)*smooth(-.23,.12,y);
 Z-=.023*posterior*(1-smooth(.04,.31,ax));
 Z+=.055*posterior*smooth(.15,.35,ax);
 // A sloping muscular fold instead of a separate hindquarter ball. Pull
 // the anterior root of each thigh forward under the flank, leaving its
 // stifle, hock and paw free to articulate.
 Z+=.060*gauss(z,-.62,.18)*gauss(y,-.06,.22)*smooth(.08,.27,ax);
 // The head is a separate natural taper, not distorted by leg axes. Neck
 // remains broad underneath but blends into skull across the whole surface.
 const neck=smooth(.40,.60,z)*(1-smooth(.62,.85,z));
 X=lerp(X,x*(1+c.neck*gauss(z,.55,.18)),neck*(1-head));
 X=lerp(X,x*lerp(c.head,c.muzzle,nose),head);
 Z=lerp(Z,z+c.snout*nose,head);
 Y+=c.brow*gauss(z,.76,.14)*smooth(.24,.43,y)-.014*nose;
 let tail=0;for(let k=0;k<features.length;k++)if(features[k]?.type==='tail')tail+=weights[k];
 tail=smooth(.2,.94,tail)*smooth(-.76,-.88,z);
 X=lerp(X,x*(c.tail+.18),tail);Y=lerp(Y,c.tailY+(y-c.tailY)*(c.tail+.18),tail);Z=lerp(Z,-.86+(z+.86)*c.tail-.018,tail);
 out[0]=X;out[1]=lerp(y,Y,smooth(-.37,-.13,y));out[2]=Z;return out;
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
// Lift the upper-most attachment weights onto the pelvis/chest where the
// skin belongs to the trunk. Without this, rotating a leg rotates an entire
// bulb of flank skin, visibly separating it from the back during a gallop.
// This does not touch the rig, clips, gait bones or lower limb weights.
function bindUpperLegToTrunk(mesh,p,joints,weights){
 const names=mesh.skeleton.bones.map(b=>b.name),hips=names.indexOf('Hips'),chest=names.indexOf('Chest');
 if(hips<0||chest<0||mesh.material?.name!=='Fur')return;
 const ids=new Uint16Array(p.count*4),ws=new Float32Array(p.count*4);
 const merged=new Map();let changed=0;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),attach=smooth(-.16,.19,y)*smooth(.07,.24,Math.abs(x));merged.clear();let moved=false;
  const add=(j,w)=>{if(w>1e-8)merged.set(j,(merged.get(j)||0)+w);};
  for(let k=0;k<4;k++){
   const j=component(joints,i,k),w=component(weights,i,k),n=names[j]||'';
   const hind=/^Hind_Upper/.test(n),front=/^Front_Upper/.test(n);
   const shift=attach*(hind?.88:front?.62:0)*(hind?1-smooth(-.40,-.20,z):smooth(-.05,.20,z));
   if(shift*w>.0001){changed++;moved=true;}
   add(j,w*(1-shift));if(shift)add(hind?hips:chest,w*shift);
  }
  if(!moved){for(let k=0;k<4;k++){ids[i*4+k]=component(joints,i,k);ws[i*4+k]=component(weights,i,k);}continue;}
  const items=[...merged].sort((a,b)=>b[1]-a[1]).slice(0,4),total=items.reduce((sum,e)=>sum+e[1],0)||1;
  for(let k=0;k<4;k++){ids[i*4+k]=items[k]?.[0]||0;ws[i*4+k]=(items[k]?.[1]||0)/total;}
 }
 mesh.geometry.setAttribute('skinIndex',new Uint16BufferAttribute(ids,4));mesh.geometry.setAttribute('skinWeight',new Float32BufferAttribute(ws,4));mesh.geometry.userData.upperLegAttachmentWeights=changed;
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
  bindUpperLegToTrunk(mesh,p,joints,weights);
  g.setAttribute('position',new Float32BufferAttribute(nextP,3));
  g.setAttribute('normal',new Float32BufferAttribute(nextN,3));
  g.computeBoundingBox();g.computeBoundingSphere();mesh.boundingBox=null;mesh.boundingSphere=null;g.userData.bearAnatomy=kind;
 });
}
