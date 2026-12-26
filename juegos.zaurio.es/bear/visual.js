import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { createRiverReflection, createCinematicRenderer } from './cinematic.js';
import { terrainRelief,terrainNormal,terrainOpenings,terrainChunkOpenings,terrainOpeningKey,terrainHoleAt,installTerrainMaterial,installNatureDetail } from './terrain-detail.js';
import { createBearMotion,stepBearMotion,createBearSkeletonPose,clearBearSkeletonPose,applyBearSkeletonPose,bearRunTimeScale } from './bear-motion.js';
import { attachWindMaterial,windDepthMaterial,markWindSource } from './nature-wind.js';
import { createRaceIntroClock,raceIntroProgress,raceIntroPose } from './race-intro-camera.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const laneX=l=>-Number(l||0)*2.5;
const PALETTES={forest:{sky:0x9ebbc6,ground:0x4c603b,path:0x807458,leaf:0x314d32,trunk:0x5c4331,stone:0x8c9390,water:0x345f65},river:{sky:0xb0cad4,ground:0x647b56,path:0x908674,leaf:0x3e634d,trunk:0x655047,stone:0x829394,water:0x24585b},snow:{sky:0xc2d6e5,ground:0xd9e1df,path:0xbcc9c9,leaf:0x33564c,trunk:0x534a42,stone:0xa7b0b4,water:0x456f7c}};
const hash=n=>{let x=Math.imul(n|0,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296};
function surfaceTexture(){const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d');const img=ctx.createImageData(128,128);for(let i=0;i<16384;i++){const x=i%128,y=i>>7;const q=Math.round(162+42*hash(i+1)+18*Math.sin(x*.48)*Math.sin(y*.62));img.data.set([q,q,q,255],i*4)}ctx.putImageData(img,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.NoColorSpace;return t;}
function ringGeometry(rings,segments=32,axis='z',jitter=0){const pos=[],uv=[],ix=[];for(let i=0;i<rings.length;i++){const [at,cx,cy,rx,ry]=rings[i];for(let j=0;j<=segments;j++){const a=j/segments*Math.PI*2,k=j===segments?0:j;const phase=Math.sin(k*2.7+i*.59)*jitter+Math.cos(k*1.72-i*.73)*jitter*.5;const px=cx+Math.cos(a)*rx*(1+phase),py=cy+Math.sin(a)*ry*(1+phase);if(axis==='z')pos.push(px,py,at);else pos.push(px,at+Math.sin(k*2.27+i)*jitter*.20,py);uv.push(j/segments,i/(rings.length-1));if(i<rings.length-1&&j<segments){const k0=i*(segments+1)+j,k1=k0+segments+1; if(axis==='z')ix.push(k0,k0+1,k1,k0+1,k1+1,k1);else ix.push(k0,k1,k0+1,k0+1,k1,k1+1);}}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g;}
function bearBody(spec){const polar=spec==='polar',panda=spec==='panda';return ringGeometry([[-1.28,0,1.08,.015,.015],[-1.20,0,1.10,.28,.34],[-1.0,0,1.10,.58,.57],[-.65,0,1.13,panda?.72:.66,.68],[-.20,0,1.16,panda?.78:.70,.71],[.25,0,1.28,polar?.65:.74,.79],[.58,0,1.30,polar?.63:.71,.79],[.86,0,1.33,.58,.66],[1.10,0,1.43,.44,.49],[1.30,0,1.48,.10,.12]],36);}
function bearHead(spec){const polar=spec==='polar',panda=spec==='panda',length=polar?.17:panda?-.07:0,width=panda?1.13:polar?.92:1;return ringGeometry([[.73,0,1.49,.03,.03],[.87,0,1.55,.29*width,.32],[1.04,0,1.59,.48*width,.46],[1.23,0,1.60,.48*width,.45],[1.41,0,1.59,.37*width,.34],[1.58+length*.35,0,1.49,.30*width,.27],[1.75+length*.65,0,1.43,.26*width,.22],[1.88+length,0,1.43,.19*width,.16],[1.94+length,0,1.43,.012,.02]],36);}
function foliageShape(seed){const rings=[[-.50,0,0,.47,.47],[-.43,0,0,.93,.91],[-.30,.025,-.03,1.01,.92],[-.12,.025,-.04,.80,.80],[.09,0,0,.52,.56],[.28,.08,-.03,.30,.34],[.50,.085,-.04,.014,.014]];return ringGeometry(rings,19,'y',.16+seed*.025);}
function hillGeometry(){const pos=[],uv=[],ix=[],colors=[],cols=12,rows=12;for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){const x=i/cols,z=j/rows-.5,k=x*x;const y=k*(.50+Math.sin(x*7.9+Math.cos(z*Math.PI*2)*.7)*.29+Math.sin(z*Math.PI*2)*.23);pos.push(x,y,z);uv.push(x*7,(z+.5)*5);const v=.69+.31*hash(i*41+j*97);colors.push(v,v,v);if(i<cols&&j<rows){const p=j*(cols+1)+i;ix.push(p,p+cols+1,p+1,p+1,p+cols+1,p+cols+2);}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(ix);g.computeVertexNormals();return g;}
function furTexture(){
 const c=document.createElement('canvas'),size=256;c.width=c.height=size;const ctx=c.getContext('2d'),img=ctx.createImageData(size,size),heights=new Float32Array(size*size);
 // A seamless field of tapered, slightly curved hair strands. Preserve the asset's
 // baked fur pattern and add only directional microstructure along its UVs.
 const at=(x,y,n)=>hash((x+n)%n*317+((y+n)%n)*1543+n*733);
 const smooth=t=>t*t*(3-2*t);
 function field(x,y,cols,rows,offset){
  const u=x*cols/size,v=y*rows/size,ix=Math.floor(u),iy=Math.floor(v),fx=smooth(u-ix),fy=smooth(v-iy);
  const a=hash(((ix+cols)%cols)*137+((iy+rows)%rows)*719+offset);
  const b=hash(((ix+1)%cols)*137+((iy+rows)%rows)*719+offset);
  const d=hash(((ix+cols)%cols)*137+((iy+1)%rows)*719+offset);
  const e=hash(((ix+1)%cols)*137+((iy+1)%rows)*719+offset);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a,b,fx),THREE.MathUtils.lerp(d,e,fx),fy);
 }
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const bent=(x+size+4*Math.sin(y*Math.PI*4/size)+2*Math.sin((x+y)*Math.PI*6/size))%size;
  const guard=field(bent,y,92,12,9417),under=field(bent,y,52,22,1461),tuft=field(bent,y,18,8,3821);
  heights[x+y*size]=.5+.43*(guard-.5)+.22*(under-.5)+.18*(tuft-.5)+.025*(at(x,y,size)-.5);
 }
 const get=(x,y)=>heights[((x+size)%size)+((y+size)%size)*size];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=x+y*size,q=get(x,y),sx=(get(x+1,y)-get(x-1,y))*.72,sy=(get(x,y+1)-get(x,y-1))*.72;
  img.data.set([Math.round(255*q),Math.round(255*clamp(.5-sx,0,1)),Math.round(255*clamp(.5-sy,0,1)),255],i*4);
 }
 ctx.putImageData(img,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(2,2);t.colorSpace=THREE.NoColorSpace;return t;
}
export function createScene(canvas){
 const mobile=window.matchMedia?.('(pointer:coarse)')?.matches||window.innerWidth<650;const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});const maxRatio=Math.min(window.devicePixelRatio||1,mobile?1.20:1.55);renderer.setPixelRatio(maxRatio);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 const scene=new THREE.Scene();const camera=new THREE.PerspectiveCamera(54,1,.1,185);const hemi=new THREE.HemisphereLight(0x9caecf,0x6a4830,.76);const sun=new THREE.DirectionalLight(0xffbb75,3.10);const fill=new THREE.DirectionalLight(0xb0c9e8,.48);fill.position.set(7,11,-12);sun.position.set(-12,7.5,27);sun.castShadow=true;sun.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);Object.assign(sun.shadow.camera,{left:-23,right:23,top:27,bottom:-27,near:1,far:95});sun.shadow.normalBias=.035;sun.shadow.bias=-.0002;scene.add(sun,sun.target,hemi,fill,fill.target);
 const cinematic=createCinematicRenderer(renderer,scene,camera,sun,mobile),reflection=createRiverReflection(mobile);scene.add(reflection.mesh);const snowCover={value:0},windClock={value:0},windStrength={value:1},reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)'),windDepths=new Map();
 const tex=surfaceTexture(),furTex=furTexture();const geometries={sphere:new THREE.SphereGeometry(1,24,18),rock:new THREE.IcosahedronGeometry(1,1),cone:new THREE.ConeGeometry(1,1,7),cylinder:new THREE.CylinderGeometry(1,1,1,12),box:new THREE.BoxGeometry(1,1,1),torus:new THREE.TorusGeometry(1,.12,8,24),fishFin:new THREE.ConeGeometry(1,1,3),trunk:new THREE.CylinderGeometry(.43,1,1,10,3),crownA:foliageShape(1),crownB:foliageShape(2),hill:hillGeometry(),bodyBrown:bearBody('brown'),bodyPanda:bearBody('panda'),bodyPolar:bearBody('polar'),headBrown:bearHead('brown'),headPanda:bearHead('panda'),headPolar:bearHead('polar')};
 const owned=new Set();const mat=(color,opts={})=>{const m=new THREE.MeshStandardMaterial({color,roughness:.82,...opts});owned.add(m);return m};
 const ground=mat(0xffffff,{map:tex}),hills=mat(0xffffff,{map:tex,vertexColors:true}),trail=mat(0xffffff,{map:tex,bumpMap:tex,bumpScale:.08}),treeMat=mat(0xffffff,{map:tex,bumpMap:furTex,bumpScale:.045}),leafMat=mat(0xffffff,{map:tex}),leafShade=mat(0xffffff,{map:tex}),leafTip=mat(0xffffff,{map:tex}),stoneMat=mat(0xffffff,{map:tex,bumpMap:tex,bumpScale:.12,roughness:.92});const waterTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),img=ctx.createImageData(128,128);for(let y=0;y<128;y++)for(let x=0;x<128;x++){const q=Math.round(128+48*Math.sin(x*.23+y*.09+Math.sin(y*.19)*1.5)+29*Math.cos(y*.55+x*.04));img.data.set([q,q,q,255],(y*128+x)*4)}ctx.putImageData(img,0,0);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(7,3);return t})();const waterMat=mat(0x447f94,{roughness:.24,metalness:.15,bumpMap:waterTex,bumpScale:.105,transparent:false});trail.vertexColors=true;const waterClock={value:0};waterMat.roughness=.19;waterMat.metalness=.07;waterMat.onBeforeCompile=shader=>{shader.uniforms.bearWaterTime=waterClock;shader.vertexShader="varying vec3 vBearWaterWorld; varying vec3 vBearWaterLocal;\n"+shader.vertexShader.replace("#include <worldpos_vertex>","#include <worldpos_vertex>\nvec4 bearWaterPosition=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nbearWaterPosition=instanceMatrix*bearWaterPosition;\n#endif\nvBearWaterWorld=(modelMatrix*bearWaterPosition).xyz; vBearWaterLocal=position;");shader.fragmentShader="varying vec3 vBearWaterWorld; varying vec3 vBearWaterLocal; uniform float bearWaterTime;\n"+shader.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
 vec2 p=vBearWaterWorld.xz;float flow=bearWaterTime*1.1;
 float a=sin(p.x*3.1+p.y*1.7-flow*2.0+sin(p.y*1.3));float b=cos(p.y*6.3-p.x*.7+flow*3.4);float c=sin(p.x*8.2+p.y*2.8-flow*4.2);
 vec3 ripple=vec3(.13*a+.045*c,.12*b+.025*c,0.);
 normal=normalize(normal+ripple);
 `).replace("#include <color_fragment>",`#include <color_fragment>
 float fluid=.5+.5*sin(vBearWaterWorld.x*1.6+vBearWaterWorld.z*5.1-bearWaterTime*2.4+sin(vBearWaterWorld.z*2.2));
 diffuseColor.rgb*=mix(vec3(.64,.83,.80),vec3(1.13,1.13,1.06),fluid);
 float bankFoam=smoothstep(.43,.50,abs(vBearWaterLocal.z))*smoothstep(.70,.96,fluid)*.46;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.43,.42),bankFoam);
 `);};waterMat.customProgramCacheKey=()=>"bear-water-flow-v2";const rippleMat=new THREE.MeshBasicMaterial({color:0xc2e3db,transparent:true,opacity:.16,depthWrite:false});owned.add(rippleMat);const pitWall=mat(0x8b6b4c,{map:tex,bumpMap:tex,bumpScale:.17,roughness:.98}),pitFloor=mat(0x554435,{map:tex,bumpMap:tex,bumpScale:.10,roughness:1}),pitRim=mat(0x8d7b60,{map:tex,bumpMap:tex,bumpScale:.09,roughness:.98}),pebbleMat=mat(0x82786a,{map:tex,bumpMap:tex,bumpScale:.055,roughness:.97});const gold=mat(0xe4b55c,{metalness:.38,roughness:.27}),silvery=mat(0xbbd8d6,{metalness:.57,roughness:.28}),fishDark=mat(0x567985),fishEye=mat(0x101919),black=mat(0x111417),cream=mat(0xa1866c),muzzleBrown=mat(0x806047,{bumpMap:furTex,bumpScale:.025}),white=mat(0xf0f0e2),furBrown=mat(0x64432d,{bumpMap:furTex,bumpScale:.035}),furPanda=mat(0xe6e1d3,{bumpMap:furTex,bumpScale:.029}),furPolar=mat(0xe8e4d7,{bumpMap:furTex,bumpScale:.034}),furBlack=mat(0x242526,{bumpMap:furTex,bumpScale:.034}),logMat=mat(0x6a4731,{bumpMap:tex,bumpScale:.07});
 for(const m of [treeMat,leafMat,leafShade,leafTip])attachWindMaterial(m,'tree',windClock,windStrength);
 function mesh(kind,m,parent,x=0,y=0,z=0,sx=1,sy=sx,sz=sx,shadows=true){const v=new THREE.Mesh(geometries[kind],m);v.position.set(x,y,z);v.scale.set(sx,sy,sz);v.castShadow=shadows;v.receiveShadow=true;parent.add(v);return v}
 const scenery=new THREE.Group(),actors=new THREE.Group(),things=new THREE.Group(),staticBatch=new THREE.Group();scene.add(scenery,actors,things,staticBatch);const chunks=new Map(),objects=new Map(),bears=new Map(),objectBatches=new Map(),decorBatches=new Map();let biome='forest',worldSeed=0,decorDirty=true,disposed=false,groundPhoto=null,barkPhoto=null,snowPhoto=null,snowNormal=null,groundNormal=null,pathPhoto=null,pathRough=null,terrainUniforms=null,environmentDirty=false,currentSection=0,terrainGaps=[];const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),modelCache=new Map(),modelLoading=new Set();
 const natureAssets=new Map();const natureFiles={pine:'pine.glb',pineLow:'pine-low.glb',fern:'fern.glb',rock:'rock.glb',log:'log.glb'};for(const [kind,file] of Object.entries(natureFiles)){loader.loadAsync('/bear/nature/'+file).then(gltf=>{if(disposed){disposeModelAssets(gltf.scene);return}gltf.scene.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(gltf.scene),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<.001)throw new Error('Empty nature asset');gltf.scene.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=true;for(const m of Array.isArray(o.material)?o.material:[o.material]){if(m?.transparent&&m.alphaTest===0)m.alphaTest=.40;if(m?.isMeshStandardMaterial&&(kind==='pine'||kind==='pineLow'||kind==='rock'||kind==='log')){installNatureDetail(m,kind,snowCover,tex);}if(m?.isMeshStandardMaterial&&(kind==='pine'||kind==='pineLow'||kind==='fern'))attachWindMaterial(m,kind==='fern'?'fern':'tree',windClock,windStrength);}}});natureAssets.set(kind,{scene:gltf.scene,box,size,center});environmentDirty=true;for(const [id,g] of objects){disposeInstances(g);things.remove(g);objects.delete(id);}}).catch(()=>{});}
 function placeNature(g,kind,x,y,z,height,angle,shadow=false){const a=natureAssets.get(kind);if(!a)return false;const holder=new THREE.Group(),cl=a.scene.clone(true),factor=height/a.size.y;cl.scale.setScalar(factor);cl.position.set(-a.center.x*factor,-a.box.min.y*factor,-a.center.z*factor);holder.add(cl);holder.position.set(x,y,z);holder.rotation.y=angle;cl.traverse(o=>{if(o.isMesh){o.castShadow=shadow;o.receiveShadow=true;if(kind==='pine'||kind==='pineLow'||kind==='fern')markWindSource(o,x,y,z+g.position.z,height);}});g.add(holder);return true;}
 const squirrelGroup=new THREE.Group(),squirrelActors=new Map();scene.add(squirrelGroup);let squirrelTemplate=null,fishTemplate=null;
 loader.loadAsync('/bear/nature/squirrel.glb').then(gltf=>{if(disposed){disposeModelAssets(gltf.scene);return}gltf.scene.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(gltf.scene);const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());if(size.y>0)squirrelTemplate={gltf,box,size,center};}).catch(()=>{});
 loader.loadAsync('/bear/nature/salmon.glb').then(gltf=>{if(disposed){disposeModelAssets(gltf.scene);return}gltf.scene.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(gltf.scene);const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());if(size.z>0)fishTemplate={gltf,box,size,center};}).catch(()=>{});
 function syncSquirrels(state,local,d,dt){const picked=new Set(local?.pickedSquirrels||[]),fish=new Set(local?.fish||[]);const active=[...(state.objects||[]).filter(o=>o.type==='fish'&&!fish.has(o.id)&&o.z>d-12&&o.z<d+75).map(o=>({...o,kind:'fish'})),...(state.objects||[]).filter(o=>o.type==='squirrel'&&!picked.has(o.id)&&o.z>d-12&&o.z<d+75).map(o=>({...o,kind:'pickup'})),...(state.projectiles||[]).filter(o=>o.z>d-15&&o.z<d+90).map(o=>({...o,kind:'projectile'}))];const ids=new Set(active.map(o=>o.id));for(const [id,a] of squirrelActors)if(!ids.has(id)){if(a.mixer){a.mixer.stopAllAction();a.mixer.uncacheRoot(a.model);a.model.traverse(o=>{if(o.isSkinnedMesh)o.skeleton?.dispose?.()});}squirrelGroup.remove(a.group);squirrelActors.delete(id);}
 for(const o of active){let a=squirrelActors.get(o.id);if(!a){const g=new THREE.Group();squirrelGroup.add(g);let ring=null;if(o.kind==='pickup'||o.kind==='fish'){ring=mesh('torus',gold,g,0,.025,0,.43,.43,.43,false);ring.rotation.x=Math.PI/2;}a={group:g,ring,model:null,mixer:null,z:o.z};squirrelActors.set(o.id,a);}const template=o.kind==='fish'?fishTemplate:squirrelTemplate;if(template&&!a.model){const {gltf,box,center,size}=template;const model=cloneSkeleton(gltf.scene),sc=(o.kind==='fish'?.90:.65)/Math.max(size.y,size.z);model.scale.setScalar(sc);model.position.set(-center.x*sc,-box.min.y*sc,-center.z*sc);if(o.kind==='fish'){model.rotation.y=Math.PI/2;model.position.y+=.46;}a.group.add(model);a.model=model;const mixer=new THREE.AnimationMixer(model),clip=gltf.animations.find(c=>o.kind==='fish'?/swim/i.test(c.name):o.kind==='projectile'?/run/i.test(c.name):/idle|sit/i.test(c.name))||gltf.animations[0];if(clip)mixer.clipAction(clip).play();a.mixer=mixer;model.traverse(m=>{if(m.isMesh){m.castShadow=false;m.receiveShadow=true}});}
 a.z+=(o.z-a.z)*(1-Math.exp(-dt*20));a.group.position.set(laneX(o.lane),visualGround(laneX(o.lane),a.z)+(o.kind==='projectile'?.12+Math.abs(Math.sin(performance.now()*.012))*.32:.12),a.z);if(a.model&&o.kind==='fish')a.model.position.y=.48+Math.sin(performance.now()*.003+o.z)*.10;a.mixer?.update(dt);if(a.ring)a.ring.rotation.z+=dt*.85;}
 }
 // The original animated meshes already contain UV-baked base colour and normal detail.
 // Layer a shared, mipmapped fine-fur texture over those maps rather than replacing them.
 const hatOnly=a=>['hat','sombrero'].includes(String(a||'').toLowerCase())?'hat':'none';
 function refineBearMaterials(model,kind){
  const seen=new Set();model.traverse(o=>{if(!o.isMesh)return;for(const m of Array.isArray(o.material)?o.material:[o.material]){
   if(!m?.isMeshStandardMaterial||seen.has(m))continue;seen.add(m);
   if(m.name==='Fur'){
    m.roughness=.86;m.metalness=0;m.envMapIntensity=.78;
    if(m.normalMap)m.normalScale.multiplyScalar(1.48);
    if(m.map)m.onBeforeCompile=shader=>{
     shader.uniforms.bearFurDetail={value:furTex};
     shader.fragmentShader='uniform sampler2D bearFurDetail;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
       vec3 bearHair=texture2D(bearFurDetail,vMapUv*vec2(4.,3.)).rgb;
       diffuseColor.rgb*=mix(.72,1.30,bearHair.r);
      `)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
       // The packed slopes add fine, tangent-aligned strand relief to the baked normal,
       // without creating more geometry or replacing the unique coat of each species.
       #ifdef USE_NORMALMAP_TANGENTSPACE
        vec2 hairSlope=(bearHair.gb-.5)*.64;
        normal=normalize(normal+tbn[0]*hairSlope.x+tbn[1]*hairSlope.y);
       #endif
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
       roughnessFactor=clamp(roughnessFactor+(bearHair.r-.5)*.21,.73,.96);
      `)
      .replace('#include <opaque_fragment>',`
       // Soft local bounce on the coat: gently recover detail in deep brown and
       // black fur and avoid adding much light to white fur. This does not lift
       // the forest, sky or shadows on the ground.
       float coatFacing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
       float coatLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
       float coatShadow=1.-smoothstep(.055,.40,coatLuma);
       vec3 coatBounce=pow(max(diffuseColor.rgb,vec3(0.)),vec3(.68));
       outgoingLight+=coatBounce*vec3(1.0,.90,.77)*(.07+.20*coatFacing)*coatShadow;
       // Soft forward scattering through grazing guard hairs, coloured by the
       // actual directional key light rather than a fixed character outline.
       #if NUM_DIR_LIGHTS > 0
        float hairEdge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.6);
        float hairSun=smoothstep(-.17,.82,dot(normal,directionalLights[0].direction));
        vec3 hairKey=clamp(directionalLights[0].color,vec3(0.),vec3(1.45));
        vec3 hairTint=mix(diffuseColor.rgb,sqrt(max(diffuseColor.rgb,vec3(0.))),.42);
        outgoingLight+=hairTint*hairKey*hairEdge*hairSun*.38;
       #endif
       #include <opaque_fragment>
      `);
    };
    m.customProgramCacheKey=()=> 'bear-fur-direction-v3';
   }else if(m.name==='Nose'){
    m.roughness=.23;m.envMapIntensity=1.22;
    if(m.normalMap)m.normalScale.multiplyScalar(.90);
    // Retain texture pores but vary the natural moisture highlights across the nose.
    if(m.map)m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     roughnessFactor=clamp(.18+dot(texture2D(map,vMapUv).rgb,vec3(.2126,.7152,.0722))*.24,.18,.39);
    `);};m.customProgramCacheKey=()=> 'bear-nose-moisture-v1';
   }else if(m.name==='Eye_Dark'){
    m.roughness=.075;m.metalness=0;m.envMapIntensity=1.45;
   }
   if(m.map)m.map.anisotropy=Math.min(mobile?2:8,renderer.capabilities.getMaxAnisotropy());
   if(m.normalMap)m.normalMap.anisotropy=Math.min(mobile?2:4,renderer.capabilities.getMaxAnisotropy());
   m.needsUpdate=true;
  }});
 }
 function requestModel(kind){kind=['brown','panda','polar'].includes(kind)?kind:'brown';if(modelCache.has(kind)||modelLoading.has(kind)||disposed)return;modelLoading.add(kind);loader.loadAsync('/bear/models/'+kind+'.glb').then(gltf=>{if(disposed){disposeModelAssets(gltf.scene);return}gltf.scene.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(gltf.scene),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());if(!Number.isFinite(size.z)||size.z<.1)throw new Error('Invalid bear bounds');refineBearMaterials(gltf.scene,kind);modelCache.set(kind,{gltf,box,size,center,factor:2.65/size.z});}).catch(()=>{modelCache.set(kind,null)}).finally(()=>modelLoading.delete(kind));}
 function disposeModelAssets(model){const gs=new Set(),ms=new Set(),ts=new Set();model.traverse(o=>{if(!o.isMesh)return;if(o.geometry)gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){if(!m)continue;ms.add(m);for(const v of Object.values(m))if(v?.isTexture)ts.add(v)}});for(const g of gs)g.dispose();for(const m of ms)m.dispose();for(const t of ts)t.dispose();}
 function mountModel(b,p,template,localId,total){const rig=new THREE.Group(),model=cloneSkeleton(template.gltf.scene),{factor,box,center,size}=template;model.scale.setScalar(factor);model.position.set(-center.x*factor,-box.min.y*factor,-center.z*factor+.14);rig.add(model);b.root.add(rig);model.traverse(o=>{if(o.isMesh){o.castShadow=total<=3||String(p.id)===String(localId);o.receiveShadow=true;}});rig.updateMatrixWorld(true);let head=null;model.traverse(o=>{if(o.isBone){const name=o.name.toLowerCase();if(!head&&/head|skull/.test(name)&&!/(tip|end|nub|eye|jaw|ear)/.test(name))head=o;}});const w=size.x*factor,h=size.y*factor,front=(box.max.z-center.z)*factor+.14;const accessory=hatOnly(p.accessory),anchor=new THREE.Group(),shift=new THREE.Group();rig.add(anchor);anchor.add(shift);const bone=accessory==='hat'?head:null;const initialPos=new THREE.Vector3(),initialQuat=new THREE.Quaternion(),rigQ=new THREE.Quaternion();if(bone){bone.getWorldPosition(initialPos);rig.worldToLocal(initialPos);bone.getWorldQuaternion(initialQuat);rig.getWorldQuaternion(rigQ);initialQuat.premultiply(rigQ.invert());anchor.position.copy(initialPos);shift.position.copy(initialPos).multiplyScalar(-1);}if(accessory==='hat'){const y=h*.93,z=front-.48,r=w*.33;mesh('cylinder',b.accent,shift,0,y,z,r*1.35,.055,r*1.23);mesh('cylinder',b.accent,shift,0,y+.115,z,r*.77,.23,r*.76);mesh('cylinder',black,shift,0,y+.055,z,r*.79,.04,r*.78,false);}const mixer=new THREE.AnimationMixer(model),clips=template.gltf.animations||[],find=re=>clips.find(c=>re.test(c.name)),idle=find(/idle/i)||find(/stand/i)||clips[0],run=find(/run/i)||find(/trot/i)||find(/walk/i)||idle;b.model={rig,model,anchor,bone,initialQuat,mixer,idle,run,action:null,lastActive:null,pose:createBearSkeletonPose(model)};b.body.visible=false;}
 function updateModel(b,p,active,dt,localId,total,motion,baseSpeed){const kind=['brown','panda','polar'].includes(p.bear)?p.bear:'brown';if(!b.model){requestModel(kind);const template=modelCache.get(kind);if(template)mountModel(b,p,template,localId,total);}if(!b.model)return;const m=b.model;if(m.lastActive!==active){const clip=active?m.run:m.idle;if(clip){const next=m.mixer.clipAction(clip);if(m.action!==next){if(m.action)m.action.fadeOut(.16);next.reset().fadeIn(.16).play();m.action=next;}next.timeScale=active?1.17:1;}m.lastActive=active;}clearBearSkeletonPose(m.pose);if(m.action)m.action.timeScale=active?bearRunTimeScale(motion,baseSpeed):1;m.mixer.update(dt);applyBearSkeletonPose(m.pose,motion);m.rig.rotation.set(motion.pitch,motion.yaw,motion.bank,'YXZ');m.rig.position.y=-.095*motion.land;if(m.bone){m.rig.updateMatrixWorld(true);const pos=new THREE.Vector3(),q=new THREE.Quaternion(),rigQ=new THREE.Quaternion();m.bone.getWorldPosition(pos);m.rig.worldToLocal(pos);m.bone.getWorldQuaternion(q);m.rig.getWorldQuaternion(rigQ);q.premultiply(rigQ.invert());m.anchor.position.copy(pos);m.anchor.quaternion.copy(q.multiply(m.initialQuat.clone().invert()));}}
 function detachModel(b){if(!b.model)return;b.model.mixer.stopAllAction();b.model.mixer.uncacheRoot(b.model.model);b.model.model.traverse(o=>{if(o.isSkinnedMesh)o.skeleton?.dispose?.()});b.root.remove(b.model.rig);b.model=null;b.body.visible=true;}

 // Static obstacle and decoration batches stream only when their membership changes.
 // Reuse two scratch matrices and write directly into typed instance buffers instead of
 // constructing/cloning a Matrix4 for every instance on every frame.
 const batchLocal=new THREE.Matrix4(),batchWorld=new THREE.Matrix4(),rippleEntries=[],rippleMeshes=[];
 let lastBatchedObjectCount=0;
 function batch(groups,map,target){
  const byKey=new Map(),isObjects=target===things;
  if(isObjects){rippleEntries.length=0;rippleMeshes.length=0;}
  for(const group of groups){group.updateMatrixWorld(true);group.traverse(m=>{
   if(!m.isMesh)return;
   const key=m.geometry.uuid+'|'+(Array.isArray(m.material)?m.material.map(v=>v.uuid).join(','):m.material.uuid)+'|'+m.castShadow;
   let entry=byKey.get(key);if(!entry){entry={geometry:m.geometry,material:m.material,shadow:m.castShadow,sources:[],count:0,wind:!Array.isArray(m.material)&&m.material.userData.bearWindKind&&!!m.userData.bearWindRoot};byKey.set(key,entry);}
   entry.sources.push(m);entry.count+=m.isInstancedMesh?m.count:1;
  });}
  for(const [key,mesh] of map)if(!byKey.has(key))mesh.count=0;
  for(const [key,b] of byKey){
   let m=map.get(key);if(!m||m.instanceMatrix.count<b.count){if(m){target.remove(m);if(m.userData.windOwnedGeometry)m.geometry.dispose();m.dispose();}
    const capacity=Math.max(32,Math.ceil(b.count/32)*32),geometry=b.wind?b.geometry.clone():b.geometry;
    m=new THREE.InstancedMesh(geometry,b.material,capacity);
    if(b.wind){const roots=new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4);roots.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('bearWindRoot',roots);m.userData.windOwnedGeometry=true;
     if(b.shadow){let depth=windDepths.get(b.material);if(!depth){depth=windDepthMaterial(b.material,windClock,windStrength);windDepths.set(b.material,depth);}m.customDepthMaterial=depth;}
    }
    m.castShadow=b.shadow;m.receiveShadow=true;m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);target.add(m);map.set(key,m);}
   m.count=b.count;const dst=m.instanceMatrix.array,roots=b.wind?m.geometry.getAttribute('bearWindRoot'):null;let offset=0;const ripples=isObjects&&b.material===rippleMat;
   if(ripples)rippleMeshes.push(m);
   for(const source of b.sources){
    if(source.isInstancedMesh){for(let i=0;i<source.count;i++){source.getMatrixAt(i,batchLocal);batchWorld.multiplyMatrices(source.matrixWorld,batchLocal);dst.set(batchWorld.elements,offset);if(ripples)rippleEntries.push({mesh:m,offset,x:dst[offset+12],z:dst[offset+14]});offset+=16;}}
    else{dst.set(source.matrixWorld.elements,offset);if(roots){const w=source.userData.bearWindRoot;roots.setXYZW(offset/16,w[0],w[1],w[2],w[3]);}if(ripples)rippleEntries.push({mesh:m,offset,x:dst[offset+12],z:dst[offset+14]});offset+=16;}
   }
   m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,offset);m.instanceMatrix.needsUpdate=true;if(roots){roots.clearUpdateRanges();roots.addUpdateRange(0,b.count*4);roots.needsUpdate=true;}
  }
 }
 function updateRipples(t){
  for(const r of rippleEntries)r.mesh.instanceMatrix.array[r.offset+12]=r.x+.18*Math.sin(t*2+r.z);
  for(const m of rippleMeshes){m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,m.count*16);m.instanceMatrix.needsUpdate=true;}
 }

 function setBiome(name){name=String(name||'forest').toLowerCase();if(name==='alpine')name='river';if(!(name in PALETTES))name='forest';biome=name;snowCover.value=biome==='snow'?1:0;const p=PALETTES[biome];scene.background=new THREE.Color(0xb9c1c9);scene.fog=new THREE.FogExp2(biome==='snow'?0xc9d1d6:biome==='river'?0xaab7b9:0xb5b7ad,biome==='river'?.0043:biome==='snow'?.0055:.0045);const photo=biome==='snow'?(snowPhoto||tex):(groundPhoto||tex);for(const m of [ground,hills,trail]){if(m.map!==photo){m.map=photo;m.needsUpdate=true}}ground.color.setHex(p.ground);hills.color.setHex(p.ground);trail.color.setHex(p.path);if(photo!==tex){for(const m of [ground,hills,trail])m.color.lerp(new THREE.Color(0xffffff),biome==='snow'?.8:.7);}trail.normalMap=biome==='snow'?snowNormal:groundNormal;trail.normalScale.set(biome==='snow'?.84:.96,biome==='snow'?.84:.96);trail.roughnessMap=biome==='snow'?null:pathRough;trail.needsUpdate=true;if(terrainUniforms){terrainUniforms.bearTerrainEnabled.value=biome==='snow'?0:1;}leafMat.color.setHex(p.leaf);leafShade.color.setHex(p.leaf).multiplyScalar(.69);leafTip.color.setHex(p.leaf).lerp(new THREE.Color(0x84a360),.22);treeMat.color.setHex(p.trunk);if(barkPhoto)treeMat.color.lerp(new THREE.Color(0xffffff),.76);stoneMat.color.setHex(p.stone);waterMat.color.setHex(p.water);sun.color.setHex(biome==='snow'?0xffd0ac:0xffc693);sun.intensity=biome==='snow'?2.65:3.1;hemi.intensity=biome==='snow'?.83:.72;fill.intensity=biome==='snow'?.42:.51;for(const c of chunks.values())dropChunk(c);chunks.clear();}
 setBiome('forest');
 const textureLoader=new THREE.TextureLoader();let grassReady=false,hdr=null;
 const tilePhoto=(t,color=false)=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=Math.min(8,renderer.capabilities?.getMaxAnisotropy?.()||1);return t;};
 Promise.all([textureLoader.loadAsync('/bear/nature/path-diff.jpg'),textureLoader.loadAsync('/bear/nature/ground-normal.jpg'),textureLoader.loadAsync('/bear/nature/path-rough.jpg'),textureLoader.loadAsync('/bear/nature/snow-diff.jpg'),textureLoader.loadAsync('/bear/nature/snow-normal.jpg')]).then(([pd,gn,pr,sd,sn])=>{if(disposed){[pd,gn,pr,sd,sn].forEach(t=>t.dispose());return;}pathPhoto=tilePhoto(pd,true);groundNormal=tilePhoto(gn);pathRough=tilePhoto(pr);snowPhoto=tilePhoto(sd,true);snowNormal=tilePhoto(sn);terrainUniforms={bearPathMap:{value:pathPhoto},bearTerrainEnabled:{value:biome==='snow'?0:1}};
 installTerrainMaterial(trail,terrainUniforms);setBiome(biome);environmentDirty=true;
 }).catch(()=>{});
const grassGeometry=new THREE.PlaneGeometry(1,1),grassMaterial=mat(0xffffff,{side:THREE.DoubleSide,roughness:.89,alphaTest:.44,emissive:0x516a36,emissiveIntensity:.42});attachWindMaterial(grassMaterial,'grass',windClock,windStrength);
 // Source grass atlas already has a single photographic tuft near its bottom edge. Crop in UV space to use its full silhouette, not the surrounding transparent sheet.
 const grassUV=grassGeometry.attributes.uv;for(let i=0;i<grassUV.count;i++)grassUV.setXY(i,(90+329*grassUV.getX(i))/512,(167*grassUV.getY(i))/512);grassUV.needsUpdate=true;
 Promise.all([textureLoader.loadAsync('/bear/nature/grass-diff.jpg'),textureLoader.loadAsync('/bear/nature/grass-alpha.jpg')]).then(([color,alpha])=>{if(disposed){color.dispose();alpha.dispose();return;}color.colorSpace=THREE.SRGBColorSpace;grassMaterial.map=color;grassMaterial.emissiveMap=color;grassMaterial.alphaMap=alpha;grassMaterial.needsUpdate=true;grassReady=true;environmentDirty=true;}).catch(()=>{});
 new HDRLoader().loadAsync('/bear/nature/forest-slope.hdr').then(t=>{if(disposed){t.dispose();return;}hdr=t;t.mapping=THREE.EquirectangularReflectionMapping;scene.environment=t;scene.environmentIntensity=.27;}).catch(()=>{});

 function prepPhoto(t,repeats){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeats,repeats);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(4,renderer.capabilities?.getMaxAnisotropy?.()||1);return t;}
 textureLoader.loadAsync('/bear/textures/forest-ground.webp').then(t=>{if(disposed){t.dispose();return;}groundPhoto=prepPhoto(t,1.2);pitWall.map=groundPhoto;pitWall.bumpMap=groundPhoto;pitWall.needsUpdate=true;pitFloor.map=groundPhoto;pitFloor.bumpMap=groundPhoto;pitFloor.needsUpdate=true;pitRim.map=groundPhoto;pitRim.needsUpdate=true;const active=biome;const p=PALETTES[active];if(active!=='snow'){for(const m of [ground,hills,trail]){m.map=groundPhoto;m.needsUpdate=true}ground.color.setHex(p.ground).lerp(new THREE.Color(0xffffff),.57);hills.color.copy(ground.color);trail.color.setHex(p.path).lerp(new THREE.Color(0xffffff),.70);}}).catch(()=>{});
 textureLoader.loadAsync('/bear/textures/bark.webp').then(t=>{if(disposed){t.dispose();return;}barkPhoto=prepPhoto(t,2);treeMat.map=barkPhoto;treeMat.bumpMap=barkPhoto;treeMat.bumpScale=.075;treeMat.color.setHex(PALETTES[biome].trunk).lerp(new THREE.Color(0xffffff),.76);treeMat.needsUpdate=true;}).catch(()=>{});
 const farSpine=new THREE.Group();scene.add(farSpine);const ridgeGeometry=new THREE.PlaneGeometry(155,40,52,10);ridgeGeometry.rotateX(-Math.PI/2);const ridgePositions=ridgeGeometry.attributes.position;for(let i=0;i<ridgePositions.count;i++){const x=ridgePositions.getX(i),z=ridgePositions.getZ(i),crest=5+9*Math.pow(Math.sin(x*.071+.5)*.5+.5,1.4)+7*Math.pow(Math.sin(x*.13+2)*.5+.5,2);ridgePositions.setY(i,Math.max(0,crest*(1-Math.abs(z)/22)+Math.sin(z*.31+x*.51)*1.5));}ridgeGeometry.computeVertexNormals();const ridgeMat=mat(0x53695f,{roughness:1});const ridge=new THREE.Mesh(ridgeGeometry,ridgeMat);ridge.position.set(0,-2,118);farSpine.add(ridge);ridge.frustumCulled=false;const rearRidge=new THREE.Mesh(ridgeGeometry,ridgeMat);rearRidge.position.set(0,-2,mobile?-88:-108);rearRidge.rotation.y=Math.PI;rearRidge.frustumCulled=false;rearRidge.visible=false;farSpine.add(rearRidge);const distantFloorGeo=new THREE.PlaneGeometry(155,100).rotateX(-Math.PI/2),distantFloorMat=mat(0x697365,{roughness:1});const distantFloor=new THREE.Mesh(distantFloorGeo,distantFloorMat),rearFloor=new THREE.Mesh(distantFloorGeo,distantFloorMat);distantFloor.position.set(0,-.8,120);rearFloor.position.set(0,-.8,mobile?-98:-118);rearFloor.visible=false;farSpine.add(distantFloor,rearFloor);const skyGeo=new THREE.SphereGeometry(160,24,12),skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{top:{value:new THREE.Color(0x46688b)},horizon:{value:new THREE.Color(0xd9b39a)},sunDirection:{value:new THREE.Vector3(-.21,.33,.92).normalize()}},vertexShader:'varying vec3 vDir; void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec3 vDir;uniform vec3 top;uniform vec3 horizon;uniform vec3 sunDirection;void main(){vec3 d=normalize(vDir);float h=max(0.,d.y);vec3 c=mix(horizon,top,smoothstep(-.02,.52,h));float s=max(0.,dot(d,sunDirection));float disk=smoothstep(.9991,.99984,s);c+=vec3(2.30,1.20,.34)*disk;c+=vec3(.39,.14,.030)*pow(s,24.);c+=vec3(.13,.047,.012)*pow(s,7.);vec2 q=d.xz/(max(.13,h)+.13);float cloud=sin(q.x*4.+sin(q.y*2.7))*sin(q.y*3.1+sin(q.x*2.4))+.35*sin(q.x*10.1+q.y*6.2)+.18*sin(q.y*22.-q.x*12.);float cover=smoothstep(.32,1.12,cloud)*smoothstep(.09,.55,h);vec3 cloudLight=mix(vec3(.12,.13,.20),vec3(.65,.27,.11),pow(s,3.));c=mix(c,cloudLight,cover*.39);gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });const sky=new THREE.Mesh(skyGeo,skyMat);sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky);
 function compactChunk(g,floor,castShadow=false){const exclude=new Set(floor.map(f=>f.m)),groups=new Map();for(const v of [...g.children]){if(!v.isMesh||v.isInstancedMesh||exclude.has(v)||v.userData.bearWindRoot)continue;const key=v.geometry.uuid+'|'+v.material.uuid;let a=groups.get(key);if(!a){a=[];groups.set(key,a)}a.push(v);}for(const a of groups.values()){if(a.length<2)continue;const first=a[0],m=new THREE.InstancedMesh(first.geometry,first.material,a.length);m.receiveShadow=true;m.castShadow=castShadow;for(let i=0;i<a.length;i++){a[i].updateMatrix();m.setMatrixAt(i,a[i].matrix);g.remove(a[i]);}m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();g.add(m);}}
 function dropChunk(c){c.group.traverse(o=>{if(o.isInstancedMesh)o.dispose()});c.decor.traverse(o=>{if(o.isInstancedMesh)o.dispose()});scenery.remove(c.group);c.tiles.geometry.dispose();decorDirty=true;}
 // One instanced draw for soft hoof/paw grounding across the whole lobby or race.
 // Wind, jump animation and movement only adjust transforms/opacity; no shadow-map passes.
 const pawCanvas=document.createElement('canvas');pawCanvas.width=pawCanvas.height=64;
 const pawCtx=pawCanvas.getContext('2d'),pawGradient=pawCtx.createRadialGradient(32,32,1,32,32,32);
 pawGradient.addColorStop(0,'rgb(255,255,255)');pawGradient.addColorStop(.35,'rgb(205,205,205)');pawGradient.addColorStop(.75,'rgb(50,50,50)');pawGradient.addColorStop(1,'rgb(0,0,0)');pawCtx.fillStyle=pawGradient;pawCtx.fillRect(0,0,64,64);
 const pawTexture=new THREE.CanvasTexture(pawCanvas);pawTexture.colorSpace=THREE.NoColorSpace;
 const pawGeometry=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),pawFade=new THREE.InstancedBufferAttribute(new Float32Array(32),1);pawFade.setUsage(THREE.DynamicDrawUsage);pawGeometry.setAttribute('pawFade',pawFade);
 const pawMaterial=new THREE.MeshBasicMaterial({color:0x17130e,alphaMap:pawTexture,transparent:true,opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 pawMaterial.onBeforeCompile=shader=>{
  shader.vertexShader='attribute float pawFade; varying float vPawFade;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvPawFade=pawFade;');
  shader.fragmentShader='varying float vPawFade;\n'+shader.fragmentShader.replace('#include <alphamap_fragment>','#include <alphamap_fragment>\ndiffuseColor.a*=vPawFade;');
 };
 pawMaterial.customProgramCacheKey=()=> 'bear-paw-contact-v1';
 const pawShadows=new THREE.InstancedMesh(pawGeometry,pawMaterial,32);pawShadows.count=0;pawShadows.frustumCulled=false;pawShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(pawShadows);
 const pawPos=new THREE.Vector3(),pawMat=new THREE.Matrix4(),pawScale=new THREE.Vector3(),pawQuat=new THREE.Quaternion();
 function updatePawShadows(players,gaps){
  let n=0;
  for(const p of players){
   const b=bears.get(String(p.id));if(!b?.root.visible||p.status==='fallen'||p.status==='eliminated')continue;
   if(b.model&&!b.model.contactPaws){b.model.contactPaws=[];b.model.model.traverse(o=>{if(o.isBone&&/^(Front|Hind)_Paw_[LR]$/i.test(o.name))b.model.contactPaws.push(o);});}
   b.root.updateMatrixWorld(true);
   const contacts=b.model?.contactPaws?.length?b.model.contactPaws:b.parts.map(part=>part.pivot);
   for(const joint of contacts){
    if(n>=32)break;
    if(b.model?.contactPaws?.length)joint.getWorldPosition(pawPos);
    else {pawPos.set(0,-.7,.1);joint.localToWorld(pawPos);}
    const x=pawPos.x,z=pawPos.z,floor=terrainHeight(x,z);
    if(gaps.some(g=>Math.abs(g.z-z)<2.06&&(g.type==='river-cross'||Math.abs(x-laneX(g.lane))<1.28)))continue;
    const elevation=Math.max(0,pawPos.y-floor-.15),fade=1-clamp(elevation/.50,0,1);
    if(fade<.035)continue;
    const width=.39+(1-fade)*.13,length=.57+(1-fade)*.15;
    pawPos.y=floor+.013;pawScale.set(width,1,length);pawMat.compose(pawPos,pawQuat,pawScale);pawShadows.setMatrixAt(n,pawMat);pawFade.setX(n,fade);n++;
   }
  }
  pawShadows.count=n;pawShadows.instanceMatrix.needsUpdate=true;pawFade.needsUpdate=true;
 }
 function terrainHeight(x,z,openings=terrainGaps){return terrainRelief(x,z,worldSeed,openings);}
 function visualGround(x,z){return terrainHoleAt(x,z,terrainGaps)?0:terrainHeight(x,z);}
 function chunk(index){
  const g=new THREE.Group();g.position.z=index*10;scenery.add(g);
  const localOpenings=terrainChunkOpenings(terrainGaps,index),terrainKey=terrainOpeningKey(localOpenings);
  // Preserve the exact lane boundaries (±1.25, ±3.75), but add intermediate
  // vertices so broad ruts and relief survive tessellation. Analytic normals
  // use the same world surface across shared chunk borders.
  const floor=[],xs=[-20,-18.5,-17,-15.5,-14,-12.5,-11,-9.5,-8,-7,-6,-5.25,-4.75,-4.25,-3.75,-3.125,-2.5,-1.875,-1.25,-.625,0,.625,1.25,1.875,2.5,3.125,3.75,4.25,4.75,5.25,6,7,8,9.5,11,12.5,14,15.5,17,18.5,20],rows=20,p=[],uv=[],normals=[],colors=[],ix=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<xs.length;i++){
   const x=xs[i],z=j*.5+index*10,h=terrainHeight(x,z,localOpenings);
   p.push(x,h,j*.5);uv.push(x*.36,z*.36);normals.push(...terrainNormal(x,z,worldSeed,localOpenings));
   const edge=clamp((Math.abs(x)-3.75)/6,0,1),shade=.89+hash(Math.round(x*97+z*13)+worldSeed)*.075;
   colors.push(shade*(1-edge*.11),shade*(1+edge*.06),shade*(1-edge*.16));
   if(j<rows&&i<xs.length-1){const cellX=(x+xs[i+1])/2,cellZ=z+.25,k=j*xs.length+i,idx=[k,k+xs.length,k+1,k+1,k+xs.length,k+xs.length+1];ix.push(...idx);floor.push({lane:Math.abs(cellX)<3.75?-Math.round(cellX/2.5):null,z:cellZ,ix:idx,visible:true});}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(ix);
  const tiles=new THREE.Mesh(geometry,trail);tiles.receiveShadow=true;g.add(tiles);

 const decor=new THREE.Group();decor.position.z=g.position.z;const near=index<=currentSection+(mobile?2:4)&&index>=currentSection-1,openAt=(x,z)=>terrainHoleAt(x,z+index*10,localOpenings);for(const side of [-1,1]){for(let i=0;i<(near?(mobile?5:7):(mobile?3:4));i++){const n=index*97+i*5+side*791+worldSeed,z=hash(n)*10,h=6.2+hash(n+2)*9.4,clearance=4.9+h*.31,x=side*(clearance+hash(n+1)*(16.5-clearance)),base=terrainHeight(x,z+index*10);if(openAt(x,z))continue;const kind=near?'pine':natureAssets.has('pineLow')?'pineLow':'pine';if(!placeNature(decor,kind,x,base,z,h,hash(n+3)*6.28,near&&i<(mobile?3:5))){const tr=mesh('trunk',treeMat,decor,x,base+h/2,z,.17+h*.017,h,.17+h*.017,false);tr.rotation.z=(hash(n+3)-.5)*.045;markWindSource(tr,x,base,z+index*10,h);for(let k=0;k<4;k++){const a=mesh('crownB',k===0?leafShade:leafMat,decor,x,base+h*(.37+k*.17),z,h*(.22-k*.045),h*.30,h*(.23-k*.045),false);a.rotation.y=hash(n+k+39)*6.28;markWindSource(a,x,base,z+index*10,h);}}}
 if(index%3===0){const n=index*271+side*81+worldSeed,x=side*(6.4+hash(n)*5),z=2+hash(n+3)*5,base=terrainHeight(x,z+index*10);for(let r=0;r<3;r++){const rx=x+side*r*.85,rz=z+r*1.4;if(!openAt(rx,rz))placeNature(decor,'rock',rx,terrainHeight(rx,rz+index*10),rz,1.15+hash(n+r*31)*1.8,hash(n+r*7)*6.28,near);}}
 if(grassReady&&near&&biome!=='snow'){for(let i=0;i<(mobile?36:78);i++){const n=worldSeed+index*791+side*47+i*31,x=side*(3.53+hash(n)*7.4),z=hash(n+2)*10,h=.14+hash(n+3)*.37,base=terrainHeight(x,z+index*10);if(openAt(x,z))continue;for(let k=0;k<2;k++){const tuft=new THREE.Mesh(grassGeometry,grassMaterial);tuft.position.set(x,base+h*.42,z);tuft.scale.set(h*1.85,h*.85,1);tuft.rotation.y=hash(n+1)*Math.PI+k*Math.PI*.5;tuft.receiveShadow=true;markWindSource(tuft,x,base,z+index*10,h);decor.add(tuft);}}}
 for(let i=0;i<(near?(mobile?14:22):6);i++){const n=index*123+i*13+side*18+worldSeed,x=side*(3.95+hash(n+2)*7.8),z=hash(n)*10,base=terrainHeight(x,z+index*10),r=.18+hash(n+3)*.65;if(openAt(x,z))continue;if(i%3===0){if(!placeNature(decor,'rock',x,base,z,r*1.25,hash(n+1)*6.28)){const b=mesh('rock',stoneMat,decor,x,base+r*.24,z,r,r*.75,r*.8,false);b.rotation.set(hash(n+3),hash(n+1)*7,hash(n+2));}}else if(biome!=='snow'&&near){placeNature(decor,'fern',x,base,z,.24+hash(n+8)*.48,hash(n+9)*6.28,false);}}}
 if(near&&biome!=='snow'&&index%2===0)for(const side of [-1,1]){const n=index*941+side*37+worldSeed,x=side*(5.2+hash(n)*3),z=2+hash(n+3)*5,base=terrainHeight(x,z+index*10);if(openAt(x,z))continue;placeNature(decor,'log',x,base,z,.56+hash(n+8)*.20,hash(n+4)*6.28,true);for(let f=0;f<3;f++){const dx=x+(hash(n+f*7)-.5)*1.6,dz=z+(hash(n+f*11)-.5)*1.8;if(Math.abs(dx)>4.&&!openAt(dx,dz))placeNature(decor,'fern',dx,terrainHeight(dx,dz+index*10),dz,.45+hash(n+f)*.38,hash(n+f*21)*6.28,false);}}
 // Small stones are surface detail only, not obstacles. Keep them below the
 // paw/collectible silhouette and out of any hole or crossing.
 if(near&&biome!=='snow')for(let i=0;i<(mobile?18:32);i++){const n=index*3277+i*83+worldSeed,x=(hash(n)-.5)*7.0,z=hash(n+2)*10,r=.025+.061*hash(n+4);if(openAt(x,z))continue;const pebble=mesh('rock',pebbleMat,decor,x,terrainHeight(x,z+index*10)+r*.14,z,r,r*.44,r*.72,false);pebble.rotation.set(hash(n+7)*.4,hash(n+5)*6.28,0);}
 compactChunk(decor,[]);decorDirty=true;const result={group:g,floor,tiles,decor,near,terrainKey};chunks.set(index,result);return result;}
 function makeBear(p){const root=new THREE.Group(),body=new THREE.Group();root.add(body);actors.add(root);const panda=p.bear==='panda',polar=p.bear==='polar',base=panda?furPanda:polar?furPolar:furBrown,limb=panda?furBlack:base;const parts=[];const species=panda?'Panda':polar?'Polar':'Brown',snout=polar?.17:panda?-.07:0;mesh('body'+species,base,body);mesh('head'+species,base,body);mesh('sphere',panda?white:polar?white:muzzleBrown,body,0,1.38,1.73+snout,.225,.15,.23);mesh('sphere',black,body,0,1.455,1.93+snout,.16,.098,.065);mesh('sphere',black,body,0,1.295,1.83+snout,.17,.014,.055,false);for(let s of [-1,1]){const ear=panda?.17:.135;const e=mesh('sphere',limb,body,s*.36,1.98,1.08,ear,ear*.92,ear*.63);e.rotation.z=s*.24;mesh('sphere',panda?furBlack:muzzleBrown,body,s*.36,1.99,1.161,ear*.58,ear*.59,.033);if(panda){const spot=mesh('sphere',furBlack,body,s*.32,1.65,1.49,.18,.19,.075);spot.rotation.z=s*.31;spot.rotation.y=s*.37;}mesh('sphere',black,body,s*.315,1.67,1.51+snout*.26,.059,.046,.048);mesh('sphere',white,body,s*.327,1.686,1.542+snout*.26,.012,.012,.011);for(let front of [true,false]){const pivot=new THREE.Group();pivot.position.set(s*.48,front?1.12:.94,front?.66:-.78);body.add(pivot);const upper=mesh('sphere',limb,pivot,0,-.20,front?.015:-.09,front?.253:.28,.45,front?.26:.32);upper.rotation.x=front?-.07:.18;mesh('sphere',limb,pivot,0,-.5,.04,.20,.32,.21);mesh('sphere',limb,pivot,0,-.71,.12,.245,.16,.33);for(let j=-1;j<=1;j++)mesh('sphere',black,pivot,j*.10,-.75,.39,.024,.021,.063,false);compactChunk(pivot,[],true);parts.push({pivot,sign:s*(front?1:-1)})}}mesh('sphere',base,body,0,1.14,-1.25,.125,.13,.14);const accessory=hatOnly(p.accessory);let accent;try{accent=mat(/^#[0-9a-f]{6}$/i.test(p.color||'')?p.color:'#da9e43',{roughness:.83,bumpMap:tex,bumpScale:.035})}catch{accent=mat(0xda9e43)}if(accessory==='hat'){mesh('cylinder',accent,body,0,2.035,1.10,.58,.07,.53);mesh('cylinder',accent,body,0,2.19,1.10,.36,.25,.35);mesh('cylinder',black,body,0,2.08,1.10,.37,.05,.36,false)}
 {const n=56,clumps=new THREE.InstancedMesh(geometries.cone,base,n);clumps.castShadow=false;clumps.receiveShadow=true;const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);for(let i=0;i<n;i++){const z=-.87+hash(i*19+99)*1.45,a=(hash(i*19+103)-.5)*Math.PI*1.72,rad=Math.sqrt(Math.max(.04,1-((z+.2)/1.01)**2)),x=Math.sin(a)*.719*rad,y=1.12+Math.cos(a)*.719*rad;const tangent=new THREE.Vector3(Math.sin(a)*.29,Math.cos(a)*.29,-1).normalize();q.setFromUnitVectors(up,tangent);m.compose(new THREE.Vector3(x,y,z),q,new THREE.Vector3(.025,.079+hash(i+79)*.036,.025));clumps.setMatrixAt(i,m);}clumps.instanceMatrix.needsUpdate=true;clumps.computeBoundingSphere();body.add(clumps);}compactChunk(body,[],true);return {root,body,parts,key:p.bear+'|'+accessory+'|'+p.color,accent,px:NaN,pz:NaN,py:0};}
 function disposeInstances(group){group.traverse(o=>{if(o.isInstancedMesh)o.dispose()})}
 function fittingNature(g,kind,x,y,z,w,h,d,angle=0){const a=natureAssets.get(kind);if(!a)return null;const p=new THREE.Group(),cl=a.scene.clone(true);const sx=w/Math.max(.001,a.size.x),sy=h/Math.max(.001,a.size.y),sz=d/Math.max(.001,a.size.z);cl.scale.set(sx,sy,sz);cl.position.set(-a.center.x*sx,-a.box.min.y*sy,-a.center.z*sz);p.add(cl);p.position.set(x,y,z);p.rotation.y=angle;cl.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});g.add(p);return p;}
 function makeObject(o){const group=new THREE.Group();group.position.set(laneX(o.lane),o.type==='gap'||o.type==='river-cross'?0:visualGround(laneX(o.lane),Number(o.z)||0),Number(o.z)||0);if(o.type==='fish'){mesh('sphere',silvery,group,0,.65,0,.18,.27,.54);const tail=mesh('fishFin',fishDark,group,0,.65,-.55,.30,.39,.24);tail.rotation.x=-Math.PI/2;mesh('fishFin',gold,group,0,.91,-.03,.12,.32,.31);for(const s of [-1,1]){mesh('sphere',fishEye,group,s*.15,.74,.36,.043,.043,.055,false);const fin=mesh('fishFin',fishDark,group,s*.18,.59,.02,.17,.22,.23);fin.rotation.z=s*-.8;}const glow=mesh('torus',gold,group,0,.04,0,.39,.39,.39,false);glow.rotation.x=Math.PI/2;}else if(o.type==='log'){if(!fittingNature(group,'log',0,0,0,2.28,.62,.72)){const log=mesh('cylinder',logMat,group,0,.38,0,.35,2.28,.35);log.rotation.z=Math.PI/2;for(const s of [-1,1]){const end=mesh('cylinder',cream,group,s*1.14,.38,0,.29,.03,.29);end.rotation.z=Math.PI/2;const ring=mesh('torus',logMat,group,s*1.17,.38,0,.17,.17,.17,false);ring.rotation.y=Math.PI/2;const branch=mesh('cylinder',logMat,group,s*.53,.63,.03,.10,.46,.1);branch.rotation.z=s*.48;}}}else if(o.type==='rock'){if(!fittingNature(group,'rock',0,0,0,2.20,.75,1.05,.2)){for(let i=0;i<3;i++){const rock=mesh('rock',stoneMat,group,(i-1)*.66,.4-i*.05,hash(i+2)-.5,.57,.65,.64);rock.rotation.y=i*1.7;}}}else if(o.type==='river-cross'){mesh('box',waterMat,group,0,-.38,0,40.1,.09,4.0,false);for(const bank of [-1,1]){const wall=mesh('box',pitWall,group,0,-.20,bank*1.99,40.1,.43,.42,false);wall.receiveShadow=true;for(let i=0;i<16;i++){const x=(i-7.5)*2.1;const rad=.16+hash(i*79+bank*17)*.24;const rock=mesh('rock',stoneMat,group,x,-.035,bank*(1.79+.15*hash(i*29)),rad*.99,rad*.48,rad*.73,false);rock.rotation.y=hash(i+bank*199)*6.28;}}for(let lane=-1;lane<=1;lane++){if(lane===o.gapLane)continue;const x=laneX(lane);if(!fittingNature(group,'rock',x,-.27,0,2.35,.42,3.8,.06*lane)){const stone=mesh('rock',stoneMat,group,x,-.18,0,1.30,.30,1.95,false);stone.rotation.y=.06*lane;}for(let i=0;i<2;i++)mesh('rock',stoneMat,group,x+(i-.5)*.8,-.25,-1.62,0.65,.18,.40,false);}for(let i=0;i<6;i++){const r=mesh('torus',rippleMat,group,(i-2.5)*1.12,-.33,Math.sin(i)*1.3,.65,.16,.13,false);r.rotation.x=Math.PI/2;}}else if(o.type==='gap'){mesh('box',biome==='forest'?pitFloor:waterMat,group,0,-.46,0,2.48,.04,4.0,false);for(const bank of [-1,1]){mesh('box',pitWall,group,0,-.24,bank*1.99,2.48,.46,.40,false);mesh('box',pitWall,group,bank*1.24,-.24,0,.24,.46,4.0,false);
    // Keep the collision rectangle and cut geometry exact; broken soil and
    // exposed stones feather the otherwise artificial straight side walls.
    for(let i=0;i<8;i++){const n=worldSeed+Math.round(o.z*97)+bank*67+i*31,zz=-1.60+i*.46+(hash(n)-.5)*.11,x=bank*(1.23+(hash(n+3)-.5)*.13),r=.13+hash(n+2)*.10;
     const clump=mesh('rock',biome==='snow'?stoneMat:pitRim,group,x,-.065,zz,r*.84,r*.61,r*1.24,false);clump.rotation.set(hash(n+5)*.5,hash(n+4)*6.28,hash(n+6)*.3);
    }
   }for(const z of [-1.77,1.77]){for(let i=0;i<5;i++){const x=-1.05+i*.50+(hash(i*79+Math.round(o.z))-.5)*.11,h=.12+hash(i*31+Math.round(z*17)+worldSeed)*.16;if(!fittingNature(group,'rock',x,-.12,z+(hash(i*83)-.5)*.15,.42,h,.42,hash(i*17)*6.28)){const r=mesh('rock',pitWall,group,x,-.10,z,.26,h,.22);r.rotation.y=i;}}}if(biome!=='forest')for(let i=0;i<4;i++){const r=mesh('torus',rippleMat,group,.33*Math.sin(i),-.33,-1.1+i*.7,.42,.18,.16,false);r.rotation.x=Math.PI/2;}}if(o.type!=='gap'&&o.type!=='river-cross')compactChunk(group,[],true);return group;}
 function syncObjects(list,d,local){
  const cleared=new Set(local?.clearedObstacles||[]),relevant=[];
  for(const o of list){if(o.type==='fish'||o.type==='squirrel'||!Number.isFinite(o.z)||o.z<=d-16||o.z>=d+100||cleared.has(String(o.id)))continue;
   if(biome==='river'&&o.type==='gap')relevant.push({id:'river-'+o.id,type:'river-cross',lane:0,z:o.z,gapLane:o.lane});
   else relevant.push(o);
  }
  const ids=new Set(relevant.map(o=>String(o.id)));let dirty=objects.size!==lastBatchedObjectCount;
  for(const [id,g] of objects){if(!ids.has(id)){disposeInstances(g);things.remove(g);objects.delete(id);dirty=true;}}
  for(const o of relevant){
   const id=String(o.id),key=biome+'|'+worldSeed+'|'+o.type+'|'+o.lane+'|'+o.z+'|'+(o.gapLane??'');let g=objects.get(id);
   if(g&&g.userData.obstacleKey!==key){disposeInstances(g);things.remove(g);objects.delete(id);g=null;}
   if(!g){g=makeObject(o);g.userData.obstacleKey=key;objects.set(id,g);dirty=true;}
  }
  if(dirty){batch(objects.values(),objectBatches,things);lastBatchedObjectCount=objects.size;}
  updateRipples(performance.now()/1000);
  return relevant;
 }
 function resize(){const w=Math.max(1,canvas.clientWidth||window.innerWidth),h=Math.max(1,canvas.clientHeight||window.innerHeight);const r=renderer.getPixelRatio();if(Math.abs(canvas.width-w*r)>1||Math.abs(canvas.height-h*r)>1)renderer.setSize(w,h,false);if(camera.aspect!==w/h){camera.aspect=w/h;camera.updateProjectionMatrix();}}
 const look=new THREE.Vector3(),camPos=new THREE.Vector3(),introClock=createRaceIntroClock();let lastPhase='',lastTime=0,compositionKey='',avgFrame=1/60,lastAdapt=0,adaptWarmUntil=0,adaptSamples=0,slowWindows=0,fastWindows=0;
 // One adaptive-resolution controller targets healthy ~60 Hz frame pacing.
 // Downshift early on sustained misses; recover slowly. Hidden-tab, phase and
 // resource-loading gaps never count as evidence that the GPU needs a lower DPR.
 function adaptiveFrame(state,t){
  const elapsed=lastTime>0?t-lastTime:1/60,delta=clamp(elapsed,.001,.12);
  const phase=state.phase||'lobby',loading=environmentDirty||phase!==lastPhase||(state.biome&&state.biome!==biome)||Number(state.seed||0)!==worldSeed;
  if(!lastTime||document.hidden||elapsed>.35||loading){avgFrame=1/60;adaptSamples=0;slowWindows=0;fastWindows=0;lastAdapt=t;adaptWarmUntil=t+1.35;}
  else if(t>adaptWarmUntil){
   avgFrame=avgFrame*.94+clamp(elapsed,.001,.12)*.06;adaptSamples++;
   if(t-lastAdapt>=.90&&adaptSamples>=15){
    lastAdapt=t;adaptSamples=0;slowWindows=avgFrame>.0205?slowWindows+1:0;fastWindows=avgFrame<=.0178?fastWindows+1:0;
    const px=renderer.getPixelRatio(),floor=Math.min(maxRatio,mobile?.70:.80);let next=px;
    if((slowWindows>=2||avgFrame>.029)&&px>floor+.015)next=Math.max(floor,px-(avgFrame>.029?.14:.10));
    else if(fastWindows>=5&&px<maxRatio-.015)next=Math.min(maxRatio,px+.045);
    if(Math.abs(next-px)>.014){renderer.setPixelRatio(next);slowWindows=0;fastWindows=0;adaptWarmUntil=t+.75;avgFrame=1/60;}
   }
  }
  lastTime=t;return delta;
 }
 function composeCamera(race){const w=Math.max(1,canvas.clientWidth||window.innerWidth),h=Math.max(1,canvas.clientHeight||window.innerHeight),portrait=w<h,key=w+'x'+h+'|'+race;if(key===compositionKey)return;compositionKey=key;if(race)camera.clearViewOffset();else camera.setViewOffset(w,h,portrait?0:-Math.round(w*.18),portrait?Math.round(h*.33):0,w,h);}
 function render(state,localId,time){state=state||{};const t=performance.now()/1000,delta=adaptiveFrame(state,t);if(state.biome&&state.biome!==biome)setBiome(state.biome);const seed=Number(state.seed)||0;if(seed!==worldSeed){worldSeed=seed;for(const c of chunks.values())dropChunk(c);chunks.clear();}const players=Array.isArray(state.players)?state.players:[];const local=players.find(p=>p.id===localId)||players[0];const race=state.phase==='racing'||state.phase==='countdown'||state.phase==='results';const dist=race?Number(local?.distance)||0:0;const section=Math.floor(dist/10);terrainGaps=terrainOpenings(race?(state.objects||[]).filter(o=>o.z>dist-25&&o.z<dist+130):[],biome);if(environmentDirty){for(const c of chunks.values())dropChunk(c);chunks.clear();environmentDirty=false;}currentSection=section;for(const [i,c] of chunks){const near=i<=section+(mobile?2:4)&&i>=section-1;if(c.near!==near||c.terrainKey!==terrainOpeningKey(terrainChunkOpenings(terrainGaps,i))){dropChunk(c);chunks.delete(i);}}windClock.value=t;windStrength.value=(reducedMotion?.matches?0:(biome==='snow'?.72:biome==='river'?1.05:1));waterClock.value=t;waterTex.offset.set(t*.09,t*.034);const startChunk=race?section-(state.phase==='countdown'?(mobile?7:9):2):section-(mobile?7:9),endChunk=race?section+(mobile?8:10):section+(mobile?6:8);for(let i=startChunk;i<=endChunk;i++)if(!chunks.has(i))chunk(i);for(const [i,c] of chunks)if(i<startChunk||i>endChunk){dropChunk(c);chunks.delete(i)}if(decorDirty){batch([...chunks.values()].map(c=>c.decor),decorBatches,staticBatch);decorDirty=false;}sky.position.set(0,0,dist);farSpine.position.z=dist;farSpine.visible=race;rearRidge.visible=rearFloor.visible=state.phase==='countdown';ridgeMat.color.setHex(biome==='snow'?0x919ca5:biome==='river'?0x506365:0x53695f).lerp(scene.fog.color,.55);distantFloorMat.color.copy(ridgeMat.color).lerp(ground.color,.34);const relevant=syncObjects(race?(state.objects||[]):[],dist,local);syncSquirrels(race?state:{},local,dist,delta);const gaps=relevant.filter(o=>o.type==='gap'||o.type==='river-cross');for(const c of chunks.values()){const z0=c.group.position.z,nearby=gaps.filter(g=>g.z>z0-2&&g.z<z0+12),gapKey=nearby.map(g=>g.id+'|'+g.z+'|'+g.lane).join(';');if(c.gapKey===gapKey)continue;c.gapKey=gapKey;let changed=false;for(const item of c.floor){const visible=!nearby.some(g=>(g.type==='river-cross'||(item.lane!==null&&Number(g.lane)===item.lane))&&Math.abs(Number(g.z)-item.z)<1.9);if(visible===item.visible)continue;item.visible=visible;changed=true;}if(changed)c.tiles.geometry.setIndex(c.floor.filter(f=>f.visible).flatMap(f=>f.ix));}
 const portrait=(canvas.clientWidth||window.innerWidth)<(canvas.clientHeight||window.innerHeight),lobbyCols=Math.max(1,Math.min(portrait?3:5,players.length)),lobbyRows=Math.max(1,Math.ceil(players.length/lobbyCols));const ids=new Set(players.map(p=>String(p.id)));for(const [id,b] of bears){if(!ids.has(id)){detachModel(b);disposeInstances(b.root);actors.remove(b.root);b.accent.dispose();owned.delete(b.accent);bears.delete(id)}}for(let i=0;i<players.length;i++){const p=players[i],id=String(p.id),key=p.bear+'|'+hatOnly(p.accessory)+'|'+p.color;let b=bears.get(id);if(b&&b.key!==key){detachModel(b);disposeInstances(b.root);actors.remove(b.root);b.accent.dispose();owned.delete(b.accent);bears.delete(id);b=null}if(!b){b=makeBear(p);bears.set(id,b)}const row=Math.floor(i/lobbyCols),rowSize=Math.min(lobbyCols,players.length-row*lobbyCols);const overlap=race&&p.id!==localId&&local&&Number(p.lane)===Number(local.lane)&&Math.abs(Number(p.distance)-Number(local.distance))<2.8;const peerIndex=overlap?players.filter(q=>q.id!==localId&&Number(q.lane)===Number(local.lane)&&Math.abs(Number(q.distance)-Number(local.distance))<2.8).findIndex(q=>q.id===p.id):0;const sideOffset=overlap?(peerIndex%2===0?.97:-.97):0;const depthOffset=overlap?Math.floor(peerIndex/2)*1.15:0;const targetX=race?laneX(p.lane)+sideOffset:((i%lobbyCols)-(rowSize-1)/2)*2.40;const targetZ=race?(Number(p.distance)||0)+depthOffset:((lobbyRows-1)/2-row)*2.8;const targetY=race?(Number(p.y)||0):0;const snap=lastPhase!==state.phase||!Number.isFinite(b.px);const k=snap?1:1-Math.exp(-delta*15);b.px=snap?targetX:b.px+(targetX-b.px)*k;b.pz=snap?targetZ:b.pz+(targetZ-b.pz)*k;b.py=snap?targetY:b.py+(targetY-b.py)*k;b.root.position.set(b.px,b.py+visualGround(b.px,b.pz),b.pz);const active=state.phase==='racing'&&!['fallen','eliminated','finished'].includes(String(p.status));const motion=stepBearMotion(b.motion??=createBearMotion(),{active,dt:delta,distance:Number(p.distance),elapsed:state.elapsed,speed:state.speed||12,x:b.px,targetX,y:targetY});updateModel(b,p,active,delta,localId,players.length,motion,state.speed||12);const gait=motion.gait+i*.45;for(const part of b.parts)part.pivot.rotation.x=active?(Math.sin(gait)*part.sign*.57*(1-motion.air)+motion.air*(part.sign>0?-.44:.42)):Math.sin(t*1.6+i)*.025;b.body.position.y=active?Math.abs(Math.sin(gait))*.085*(1-motion.air)-.095*motion.land:Math.sin(t*1.8+i)*.02;b.body.rotation.set(motion.pitch,motion.yaw,motion.bank,'YXZ');b.root.visible=!['fallen','eliminated'].includes(String(p.status))||p.id===localId;b.root.rotation.x=['fallen','eliminated'].includes(String(p.status))?-.4:0;}
 updatePawShadows(players,gaps);
 const countdown=state.phase==='countdown',introProgress=raceIntroProgress(introClock,state,t*1000,reducedMotion?.matches);
 if(race){const b=local&&bears.get(String(local.id));const x=b?.px||0,z=b?.pz||0;if(countdown){const pose=raceIntroPose(introProgress,{x,z,portrait,side:state.seed%2===0?1:-1});camPos.set(...pose.cam);look.set(...pose.look);if(Math.abs(camera.fov-pose.fov)>.01){camera.fov=pose.fov;camera.updateProjectionMatrix();}}else{camPos.set(x*.66,portrait?4.10:3.95,z-6.7);look.set(x*(portrait?.96:.38),1.30,z+7.5);}}else{const angle=Math.sin(t*.23)*.27,aspect=(canvas.clientWidth||window.innerWidth)/(canvas.clientHeight||window.innerHeight);const distance=players.length===1?(aspect<1?6.7:5.7):Math.max(8.2,(lobbyCols*2.3+1.6)/(Math.max(.4,aspect)*1.02))+(lobbyRows-1)*1.4;camPos.set(Math.sin(angle)*distance*.5,(aspect<1?2.15:2.65)+(lobbyRows-1)*1.55,distance);look.set(0,1.3,0);}if(!countdown&&camera.fov!==54){camera.fov=54;camera.updateProjectionMatrix();}if(countdown)camera.position.copy(camPos);else camera.position.lerp(camPos,lastPhase!==state.phase?1:1-Math.exp(-delta*8));if(race&&portrait&&!countdown)camera.position.x=camPos.x;camera.lookAt(look);sun.position.set(-12,7.5,dist+27);sun.target.position.set(0,0,dist+9);sun.target.updateMatrixWorld();if(race){fill.position.set(7,11,dist-12);fill.target.position.set(0,0,dist+3);fill.color.setHex(0xb0c9e8);fill.intensity=biome==='snow'?.42:.51;}else{fill.position.set(camera.position.x+3.0,camera.position.y+6.0,camera.position.z+4.0);fill.target.position.set(0,1.2,0);fill.color.setHex(0xffe0bb);fill.intensity=1.05;}fill.target.updateMatrixWorld();skyMat.uniforms.sunDirection.value.copy(sun.position).sub(sun.target.position).normalize();lastPhase=state.phase||'lobby';resize();composeCamera(race);const crossing=biome==='river'&&race?relevant.filter(o=>o.type==='river-cross'&&o.z>dist-2.5&&o.z<dist+(mobile?36:55)).sort((a,b)=>a.z-b.z)[0]:null;reflection.update(crossing?.z,t,scene.fog,!!crossing&&renderer.extensions.has("EXT_color_buffer_float"));cinematic.render(biome,t);}
 function dispose(){disposed=true;pawShadows.dispose();pawTexture.dispose();pawGeometry.dispose();pawMaterial.dispose();for(const a of squirrelActors.values()){a.mixer?.stopAllAction();a.model?.traverse(o=>{if(o.isSkinnedMesh)o.skeleton?.dispose?.()});}squirrelActors.clear();if(squirrelTemplate)disposeModelAssets(squirrelTemplate.gltf.scene);if(fishTemplate)disposeModelAssets(fishTemplate.gltf.scene);[pathPhoto,groundNormal,pathRough,snowPhoto,snowNormal].forEach(t=>t?.dispose());for(const a of natureAssets.values())disposeModelAssets(a.scene);natureAssets.clear();skyGeo.dispose();skyMat.dispose();ridgeGeometry.dispose();distantFloorGeo.dispose();waterTex.dispose();grassGeometry.dispose();grassMaterial.map?.dispose();grassMaterial.alphaMap?.dispose();hdr?.dispose();for(const b of bears.values())detachModel(b);for(const tpl of modelCache.values())if(tpl)disposeModelAssets(tpl.gltf.scene);modelCache.clear();for(const m of [...objectBatches.values(),...decorBatches.values()]){if(m.userData.windOwnedGeometry)m.geometry.dispose();m.dispose();}for(const m of windDepths.values())m.dispose();windDepths.clear();for(const b of bears.values())disposeInstances(b.root);for(const g of objects.values())disposeInstances(g);for(const c of chunks.values())dropChunk(c);chunks.clear();for(const g of Object.values(geometries))g.dispose();for(const m of owned)m.dispose();tex.dispose();furTex.dispose();groundPhoto?.dispose();barkPhoto?.dispose();reflection.dispose();cinematic.dispose();renderer.dispose();}
 return {setBiome,render,resize,dispose};
}
