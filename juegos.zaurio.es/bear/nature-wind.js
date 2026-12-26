import * as THREE from 'three';

// A shared GPU deformation, applied identically to the color and shadow-depth
// passes. Root position/height are fixed per instance; no animated CPU matrices.
const windGLSL=`
#ifdef USE_INSTANCING
 attribute vec4 bearWindRoot;
 uniform float bearWindTime;
 uniform float bearWindStrength;
 vec3 bearWindOffset(vec3 p){
  mat4 basis=modelMatrix*instanceMatrix;
  vec3 world=(basis*vec4(p,1.)).xyz;
  float h=clamp((world.y-bearWindRoot.y)/max(bearWindRoot.w,.06),0.,1.05);
  float phase=dot(bearWindRoot.xz,vec2(.219,.173));
  float wave=sin(bearWindTime*.91+phase)+.42*sin(bearWindTime*1.61+phase*.57+1.);
  float gust=.78+.22*sin(bearWindTime*.37+phase*.30);
  float broad=(.34+.66*wave/1.42)*gust;
  float flutter=sin(bearWindTime*2.7+world.x*1.16+world.z*.94+h*5.4)
               +.35*sin(bearWindTime*4.2+world.z*1.84-world.x*.63);
  float bend=h*h*(.72+.28*h);
  float b=BEAR_WIND_BEND*bearWindRoot.w*bend*bearWindStrength;
  float f=BEAR_WIND_FLUTTER*bearWindRoot.w*h*h*bearWindStrength;
  vec3 shift=vec3(.92*broad*b+.28*flutter*f,-.035*abs(broad)*b,.39*broad*b+.67*flutter*f);
  // Instance rotation and scale are orthogonal; return a local-space offset
  // so Three's usual projection, world position and shadow code stay intact.
  return vec3(dot(shift,basis[0].xyz)/max(dot(basis[0].xyz,basis[0].xyz),.00001),
              dot(shift,basis[1].xyz)/max(dot(basis[1].xyz,basis[1].xyz),.00001),
              dot(shift,basis[2].xyz)/max(dot(basis[2].xyz,basis[2].xyz),.00001));
 }
#endif
`;
function windShader(shader,clock,strength,kind){
 shader.uniforms.bearWindTime=clock;shader.uniforms.bearWindStrength=strength;
 const low=kind==='grass'||kind==='fern';
 const defs='#define BEAR_WIND_BEND '+(low?'.24':'.047')+'\n#define BEAR_WIND_FLUTTER '+(low?'.10':'.010')+'\n';
 shader.vertexShader=defs+windGLSL+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
 #ifdef USE_INSTANCING
  transformed+=bearWindOffset(transformed);
 #endif
 `);
}
export function attachWindMaterial(material,kind,clock,strength){
 if(!material||material.userData.bearWindKind)return;
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey();
 material.userData.bearWindKind=kind;
 material.onBeforeCompile=shader=>{prior.call(material,shader);windShader(shader,clock,strength,kind);};
 material.customProgramCacheKey=()=>key+'|bear-wind-v2-'+kind;material.needsUpdate=true;
}
export function windDepthMaterial(source,clock,strength){
 const m=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:source.map,alphaMap:source.alphaMap,alphaTest:source.alphaTest,side:source.side});
 m.onBeforeCompile=shader=>windShader(shader,clock,strength,source.userData.bearWindKind);
 m.customProgramCacheKey=()=> 'bear-wind-depth-v2-'+source.userData.bearWindKind;
 return m;
}
export function markWindSource(mesh,baseX,baseY,baseZ,height){
 // World base shared across trunk/top/needles, so branches never detach.
 mesh.userData.bearWindRoot=[baseX,baseY,baseZ,Math.max(.05,height)];
}

// Pure equivalent for deterministic tests and for demonstrating the root anchor.
export function windEnvelope(x,y,z,height,clock,strength=1,kind='tree'){
 const h=Math.min(1.05,Math.max(0,y/Math.max(.06,height))),phase=x*.219+z*.173;
 const wave=Math.sin(clock*.91+phase)+.42*Math.sin(clock*1.61+phase*.57+1),gust=.78+.22*Math.sin(clock*.37+phase*.30),broad=(.34+.66*wave/1.42)*gust;
 const flutter=Math.sin(clock*2.7+x*1.16+z*.94+h*5.4)+.35*Math.sin(clock*4.2+z*1.84-x*.63),bend=h*h*(.72+.28*h),low=kind==='grass'||kind==='fern',b=(low?.24:.047)*height*bend*strength,f=(low?.10:.010)*height*h*h*strength;
 return [.92*broad*b+.28*flutter*f,-.035*Math.abs(broad)*b,.39*broad*b+.67*flutter*f];
}
