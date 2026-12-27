import * as THREE from 'three';
import {sculptBearAnatomy} from './bear-anatomy.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
const lerp=(a,b,t)=>a+(b-a)*t;
const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const hash=n=>{let x=Math.imul(n|0,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296};

// Preserve the original artist's vertex colour pattern. Lift near-black fur
// into a varied natural charcoal, soften the panda coat boundary across
// adjacent triangles (including UV duplicates), keep the individual species.
export function refineCoatVertexColors(geometry,kind){
 const pos=geometry.getAttribute('position'),src=geometry.getAttribute('color'),index=geometry.index;
 if(!src||!pos||!index)return;
 const count=pos.count,mask=new Float32Array(count),original=new Float32Array(count*3);
 for(let i=0;i<count;i++){const j=i*3,r=src.getX(i),g=src.getY(i),b=src.getZ(i);original[j]=r;original[j+1]=g;original[j+2]=b;mask[i]=smooth(.017,.42,luma(r,g,b));}
 if(kind==='panda'){
  // Weld only for colour analysis; geometry, UVs and skin weights remain intact.
  const groups=new Map(),groupId=new Int32Array(count),totals=[],counts=[];
  for(let i=0;i<count;i++){const key=Math.round(pos.getX(i)*32000)+'|'+Math.round(pos.getY(i)*32000)+'|'+Math.round(pos.getZ(i)*32000);let id=groups.get(key);if(id===undefined){id=groups.size;groups.set(key,id);totals[id]=0;counts[id]=0;}groupId[i]=id;totals[id]+=mask[i];counts[id]++;}
  for(let i=0;i<count;i++)mask[i]=totals[groupId[i]]/counts[groupId[i]];
  // Two conservative graph passes feather the line by a few fur-widths,
  // never blur the identifiable facial patches or change the colour topology.
  const sum=new Float32Array(count),degree=new Uint16Array(count);
  for(let pass=0;pass<2;pass++){sum.fill(0);degree.fill(0);
   for(let j=0;j<index.count;j+=3){const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);sum[a]+=mask[b]+mask[c];sum[b]+=mask[a]+mask[c];sum[c]+=mask[a]+mask[b];degree[a]+=2;degree[b]+=2;degree[c]+=2;}
   for(let i=0;i<count;i++){if(degree[i])mask[i]=lerp(mask[i],sum[i]/degree[i],.22);}
   totals.fill(0);for(let i=0;i<count;i++)totals[groupId[i]]+=mask[i];for(let i=0;i<count;i++)mask[i]=totals[groupId[i]]/counts[groupId[i]];
  }
 }
 const colors=new Float32Array(count*3);
 for(let i=0;i<count;i++){
  const j=i*3,r=original[j],g=original[j+1],b=original[j+2],x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),lum=luma(r,g,b);
  const macro=.94+.085*Math.sin(z*12+x*7+y*9)+.052*Math.sin(z*27-x*13+y*18);
  const salt=.91+.18*hash(i*79+951);
  if(kind==='panda'){
   const t=mask[i],darkMix=.86+.25*macro,dr=.026*darkMix,dg=.023*darkMix,db=.0205*darkMix,wr=lum>.26?lerp(r,.71,.18):.73,wg=lum>.26?lerp(g,.69,.18):.70,wb=lum>.26?lerp(b,.62,.18):.64;
   colors[j]=lerp(dr,wr,t)*macro*salt;colors[j+1]=lerp(dg,wg,t)*macro*salt;colors[j+2]=lerp(db,wb,t)*macro*salt;
  }else if(kind==='polar'){
   const dark=1-smooth(.01,.12,lum),neutral=smooth(.3,.72,lum)*.24;
   colors[j]=(lerp(r,.71,neutral)+dark*.019)*macro*salt;colors[j+1]=(lerp(g,.71,neutral)+dark*.017)*macro*salt;colors[j+2]=(lerp(b,.68,neutral)+dark*.014)*macro*salt;
  }else{
   const dark=1-smooth(.018,.19,lum),guard=.035*Math.max(0,Math.sin(z*6+x*9+y*14))*(1-smooth(.18,.42,lum));
   colors[j]=(r*.97+dark*.025+guard)*macro*salt;colors[j+1]=(g*.98+dark*.012+guard*.48)*macro*salt;colors[j+2]=(b*.98+dark*.006+guard*.19)*macro*salt;
  }
  for(let k=0;k<3;k++)colors[j+k]=clamp(colors[j+k],.007,.95);
 }
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
}

const read3=(a,i,v)=>v.set(a.getX(i),a.getY(i),a.getZ(i));
const component=(a,i,k)=>k===0?a.getX(i):k===1?a.getY(i):k===2?a.getZ(i):a.getW(i);

// One skinned opaque guard-hair mesh. Area-weighted, tapered curved ribbons
// provide a fine silhouette instead of stacking several whole-body fur shells.
// Barycentric skin weights preserve the exact original skeleton and gait.
export function createGuardHairGeometry(body,kind,mobile){
 const source=body.geometry,positions=source.attributes.position,normals=source.attributes.normal,colors=source.attributes.color,uv=source.attributes.uv,joints=source.attributes.skinIndex,weights=source.attributes.skinWeight,index=source.index;
 if(!positions||!normals||!colors||!uv||!joints||!weights||!index)return null;
 const nTris=index.count/3,cdf=new Float64Array(nTris),v0=new THREE.Vector3(),v1=new THREE.Vector3(),v2=new THREE.Vector3(),e0=new THREE.Vector3(),e1=new THREE.Vector3();
 let area=0;for(let i=0;i<nTris;i++){read3(positions,index.getX(i*3),v0);read3(positions,index.getX(i*3+1),v1);read3(positions,index.getX(i*3+2),v2);area+=e0.subVectors(v1,v0).cross(e1.subVectors(v2,v0)).length()*.5;cdf[i]=area;}
 if(area<=1e-8)return null;
 const strands=mobile?6600:10400,verts=strands*5,ps=new Float32Array(verts*3),ns=new Float32Array(verts*3),cs=new Float32Array(verts*3),us=new Float32Array(verts*2),js=new Uint16Array(verts*4),ws=new Float32Array(verts*4),ix=new Uint32Array(strands*9);
 const p=new THREE.Vector3(),n=new THREE.Vector3(),t=new THREE.Vector3(),side=new THREE.Vector3(),root=new THREE.Vector3(),mid=new THREE.Vector3(),tip=new THREE.Vector3(),tmp=new THREE.Vector3(),normalSum=new THREE.Vector3();
 let written=0,pi=0,ii=0;
 for(let h=0;h<strands;h++){
  let a=0,b=nTris-1,target=((h+hash(h*137+59))/strands)*area;while(a<b){const m=(a+b)>>1;if(cdf[m]<target)a=m+1;else b=m;}
  const ids=[index.getX(a*3),index.getX(a*3+1),index.getX(a*3+2)],rr=Math.sqrt(hash(h*473+7)),q=hash(h*839+29),bc=[1-rr,rr*(1-q),rr*q];
  p.set(0,0,0);n.set(0,0,0);let r=0,g=0,bl=0,u=0,v=0;const jointMap=new Map();
  for(let k=0;k<3;k++){const id=ids[k],w=bc[k];read3(positions,id,tmp);p.addScaledVector(tmp,w);read3(normals,id,tmp);n.addScaledVector(tmp,w);r+=colors.getX(id)*w;g+=colors.getY(id)*w;bl+=colors.getZ(id)*w;u+=uv.getX(id)*w;v+=uv.getY(id)*w;for(let j=0;j<4;j++){const ji=component(joints,id,j),jw=component(weights,id,j)*w;if(jw>0)jointMap.set(ji,(jointMap.get(ji)||0)+jw);}}
  if(n.lengthSq()<.05)continue;n.normalize();
  const face=smooth(.56,.91,p.z),feet=1-smooth(-.47,-.23,p.y),under=1-smooth(-.22,.13,n.y),shoulder=Math.exp(-Math.pow((p.z-.21)/.39,2))*Math.max(0,n.y);
  // Muzzle, paw tips and belly stay tightly groomed. A longer mane and
  // shoulder/rump guard coat improves the recognizable wild-bear silhouette.
  const region=(1-face*.90)*(1-feet*.84)*(1-under*.42),length=(.009+hash(h*113+8)*.014+shoulder*.009)*region*(kind==='polar'?1.02:kind==='brown'?1.08:1);
  if(length<.003||face>.72||feet>.85&&n.y<-.3)continue;
  const desired=tmp.set((hash(h*41+91)-.5)*.24,-.26-feet*.95,-1.+feet*.82);
  t.copy(desired).addScaledVector(n,-desired.dot(n));if(t.lengthSq()<.002)t.set(1,0,0).addScaledVector(n,-n.x);t.normalize();
  side.crossVectors(n,t).normalize();
  const width=length*(.029+hash(h*21+713)*.035);
  root.copy(p).addScaledVector(n,-.00075);
  mid.copy(root).addScaledVector(n,length*.46).addScaledVector(t,length*.43);
  tip.copy(root).addScaledVector(n,length*.65).addScaledVector(t,length*.86);
  const points=[tmp.copy(root).addScaledVector(side,-width).clone(),tmp.copy(root).addScaledVector(side,width).clone(),tmp.copy(mid).addScaledVector(side,-width*.52).clone(),tmp.copy(mid).addScaledVector(side,width*.52).clone(),tip];
  const sorted=[...jointMap].sort((a,b)=>b[1]-a[1]).slice(0,4),total=sorted.reduce((s,j)=>s+j[1],0)||1,shade=.96+hash(h*193+899)*.075;
  const base=pi;
  for(let j=0;j<5;j++){const at=pi*3,pt=points[j],grade=j<2?.88:j<4?.97:1.02;
   ps.set([pt.x,pt.y,pt.z],at);normalSum.copy(n).addScaledVector(t,j<2?.03:j<4?.13:.24).normalize();ns.set(normalSum.toArray(),at);
   cs.set([clamp(r*grade*shade,0,.98),clamp(g*grade*shade,0,.98),clamp(bl*grade*shade,0,.98)],at);us.set([u+(j%2)*.001,v+j*.0015],pi*2);
   for(let k=0;k<4;k++){js[pi*4+k]=sorted[k]?.[0]||0;ws[pi*4+k]=(sorted[k]?.[1]||0)/total;}pi++;
  }
  ix.set([base,base+1,base+2,base+1,base+3,base+2,base+2,base+3,base+4],ii);ii+=9;written++;
 }
 if(!written)return null;
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(ps.subarray(0,pi*3),3));geo.setAttribute('normal',new THREE.BufferAttribute(ns.subarray(0,pi*3),3));geo.setAttribute('color',new THREE.BufferAttribute(cs.subarray(0,pi*3),3));geo.setAttribute('uv',new THREE.BufferAttribute(us.subarray(0,pi*2),2));geo.setAttribute('skinIndex',new THREE.BufferAttribute(js.subarray(0,pi*4),4));geo.setAttribute('skinWeight',new THREE.BufferAttribute(ws.subarray(0,pi*4),4));geo.setIndex(new THREE.BufferAttribute(ix.subarray(0,ii),1));geo.computeBoundingSphere();geo.userData.guardStrands=written;return geo;
}

export function addGuardHair(body,kind,mobile,detailMap){
 sculptBearAnatomy(body.parent,kind);
 const geometry=createGuardHairGeometry(body,kind,mobile);if(!geometry)return null;
 const m=new THREE.MeshStandardMaterial({map:body.material.map,color:0xffffff,roughness:.91,vertexColors:true,metalness:0,side:THREE.DoubleSide,envMapIntensity:.68});
 installCoatShader(m,kind,detailMap,true);
 const hair=new THREE.SkinnedMesh(geometry,m);hair.name='Bear_Guard_Hairs';hair.userData.bearGuardHair=true;hair.position.copy(body.position);hair.quaternion.copy(body.quaternion);hair.scale.copy(body.scale);hair.bindMode=body.bindMode;hair.bind(body.skeleton,body.bindMatrix);hair.bindMatrixInverse.copy(body.bindMatrixInverse);hair.castShadow=false;hair.receiveShadow=true;hair.frustumCulled=false;body.parent.add(hair);return hair;
}

const shaderNoise=`
float bearCoatHash(vec2 q){q=fract(q*vec2(123.34,456.21));q+=dot(q,q+45.32);return fract(q.x*q.y);}
float bearCoatNoise(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(bearCoatHash(i),bearCoatHash(i+vec2(1.,0.)),f.x),mix(bearCoatHash(i+vec2(0.,1.)),bearCoatHash(i+1.),f.x),f.y);}
`;
export function installCoatShader(m,kind,detailMap,guard=false){
 if(!m.map)return;
 m.roughness=guard?.92:.89;m.metalness=0;m.envMapIntensity=guard?.66:.77;
 if(m.normalMap)m.normalScale.multiplyScalar(1.13);
 m.onBeforeCompile=shader=>{
  shader.uniforms.bearFurDetail={value:detailMap};
  shader.vertexShader='varying vec3 vBearCoatRest;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBearCoatRest=position;');
  shader.fragmentShader='varying vec3 vBearCoatRest;uniform sampler2D bearFurDetail;\n'+shaderNoise+shader.fragmentShader
   .replace('#include <map_fragment>',`#include <map_fragment>
    vec2 fiberUv=vMapUv*vec2(4.7,3.8);
    float curl=(bearCoatNoise(vBearCoatRest.xz*43.+vBearCoatRest.y*12.)-.5)*.023;
    vec3 bearHair=texture2D(bearFurDetail,fiberUv+vec2(curl,0.)).rgb;
    float undercoat=bearCoatNoise(vBearCoatRest.xz*31.+vec2(vBearCoatRest.y*17.,4.7));
    float clump=bearCoatNoise(vBearCoatRest.xy*13.+vBearCoatRest.z*8.);
    diffuseColor.rgb*=mix(.68,1.33,bearHair.r)*mix(.83,1.15,undercoat)*mix(.92,1.08,clump);
   `)
   .replace('#include <normal_fragment_begin>',guard?`#include <normal_fragment_begin>
    #ifdef DOUBLE_SIDED
     normal*=faceDirection;
    #endif`:'#include <normal_fragment_begin>')
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    #ifdef USE_NORMALMAP_TANGENTSPACE
     vec2 hairSlope=(bearHair.gb-.5)*.79;
     normal=normalize(normal+tbn[0]*hairSlope.x+tbn[1]*hairSlope.y);
    #endif
   `)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+(bearHair.r-.5)*.16,.77,.98);
   `)
   .replace('#include <opaque_fragment>',`
    float coatFacing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    ${guard?'// Wisps only soften the silhouette; the central coat uses the continuous original UV groom.\n    if(coatFacing>0.34+0.20*bearCoatHash(floor(vBearCoatRest.xz*149.)))discard;':''}
    float coatLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
    float coatShadow=1.-smoothstep(.06,.42,coatLuma);
    vec3 coatBounce=pow(max(diffuseColor.rgb,vec3(0.)),vec3(.73));
    outgoingLight+=coatBounce*vec3(.93,.90,.86)*(.06+.20*coatFacing)*coatShadow;
    #if NUM_DIR_LIGHTS > 0
     float hairEdge=pow(1.-coatFacing,2.1);
     float hairSun=smoothstep(-.30,.72,dot(normal,directionalLights[0].direction));
     vec3 hairKey=clamp(directionalLights[0].color,vec3(0.),vec3(1.5));
     vec3 hairTint=mix(diffuseColor.rgb,sqrt(max(diffuseColor.rgb,vec3(0.))),.57);
     outgoingLight+=hairTint*hairKey*hairEdge*hairSun*(${guard?'.055+.085*bearHair.r':'.17+.28*bearHair.r'});
    #endif
    #include <opaque_fragment>
   `);
 };
 m.customProgramCacheKey=()=> 'bear-coat-fibers-v6-'+kind+'-'+Number(guard);m.needsUpdate=true;
}

export function createFeltHatGeometries(){
 const lathe=pts=>new THREE.LatheGeometry(pts.map(([x,y])=>new THREE.Vector2(x,y)),48);
 const brim=lathe([[0,-.045],[.68,-.045],[1.00,-.025],[1.21,.025],[1.34,.075],[1.36,.10],[1.33,.115],[1.19,.085],[.96,.025],[.66,.018],[0,.018]]);
 const crown=lathe([[0,0],[.73,0],[.76,.08],[.75,.28],[.70,.69],[.64,.88],[.50,.98],[.28,1],[0,.96]]);
 const band=lathe([[.754,0],[.768,.06],[.766,.95],[.746,1],[.738,.93],[.74,0]]);
 // A subtle pinched crown and asymmetric curved felt brim, not a toy cylinder.
 for(const geo of [brim,crown]){
  const a=geo.attributes.position;for(let i=0;i<a.count;i++){const x=a.getX(i),y=a.getY(i),z=a.getZ(i),r=Math.hypot(x,z);
   if(geo===crown){const top=smooth(.38,.95,y);a.setXYZ(i,x*(1-.12*top*Math.abs(z)/Math.max(r,.01)),y-.045*top*Math.cos(Math.atan2(z,x)*2),z);}
   else a.setY(i,y+.038*z*z-.029*x*x+.025*z);
  }a.needsUpdate=true;geo.computeVertexNormals();
 }
 return {hatBrim:brim,hatCrown:crown,hatBand:band};
}

export async function loadOriginalBearTextures(loader,anisotropy){
 const files=['fur','fur-normal','nose','nose-normal','eye'];
 const settled=await Promise.allSettled(files.map(async name=>{const t=await loader.loadAsync('/bear/models/bear-'+name+'-original.jpg');t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=name.includes('normal')?THREE.NoColorSpace:THREE.SRGBColorSpace;t.anisotropy=anisotropy;return t;}));if(settled.some(x=>x.status!=='fulfilled')){for(const x of settled)if(x.status==='fulfilled')x.value.dispose();return null;}return settled.map(x=>x.value);
}
export function restoreOriginalBearMaps(material,textures){
 if(!textures)return;
 const [fur,normal,nose,noseNormal,eye]=textures,assign=(key,t)=>{const old=material[key];if(old!==t){material[key]=t;if(old)old.dispose();}};
 if(material.name==='Fur'){assign('map',fur);assign('normalMap',normal);}
 else if(material.name==='Nose'||material.name==='Pad'){assign('map',nose);assign('normalMap',noseNormal);}
 else if(material.name==='Eye_Dark')assign('map',eye);
 material.needsUpdate=true;
}
