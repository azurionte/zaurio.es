import * as THREE from 'three';
import {alpineChannel} from './terrain-detail.js';
// Decorative alpine stream outside the running lanes. It shares the crossing
// height, joins transverse river gaps, and uses the same world-coherent bank
// profile as the terrain. No collision, state or scoring code is involved.
const waterY=-.335;
const vertex=`
 varying vec3 vWaterWorld;varying vec2 vWaterUV;
 #include <fog_pars_vertex>
 void main(){vWaterUV=uv;vec4 world=modelMatrix*vec4(position,1.);vWaterWorld=world.xyz;vec4 mvPosition=viewMatrix*world;gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
 }`;
const fragment=`
 varying vec3 vWaterWorld;varying vec2 vWaterUV;
 uniform float flowTime;uniform vec3 sunDirection;
 #include <fog_pars_fragment>
 float hash2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+vec2(1.)),f.x),f.y);}
 void main(){vec2 p=vWaterWorld.xz;float t=flowTime*.66;
  float phase=p.x*3.4+p.y*2.7-t*1.7+sin(p.y*.59-t*.3)*1.25;
  float r1=sin(phase),r2=sin(p.x*7.9-p.y*1.3+t*2.7),r3=sin(p.x*1.3+p.y*5.2-t*3.1);
  float waveAA=1.-smoothstep(.75,2.7,fwidth(phase));
  vec3 n=normalize(vec3((.075*r1+.034*r2)*waveAA,1.,(.064*r3+.028*r2)*waveAA));
  vec3 viewDir=normalize(cameraPosition-vWaterWorld);float edge=abs(vWaterUV.x*2.-1.);
  float fresnel=.025+.70*pow(1.-clamp(dot(n,viewDir),0.,1.),4.3);
  float shallow=smoothstep(.55,.93,edge),bed=noise2(p*4.8);
  vec3 deep=mix(vec3(.029,.130,.157),vec3(.055,.242,.240),.5+.17*r1+.12*noise2(p*.51));
  vec3 bottom=mix(vec3(.066,.121,.113),vec3(.158,.238,.218),bed);
  vec3 refracted=mix(deep,bottom,shallow*.86);
  vec3 reflectDir=reflect(-viewDir,n);float skyHeight=clamp(reflectDir.y,0.,1.);
  float broadReflection=noise2(vec2(p.x*.62,p.y*.19)+vec2(0.,t*.11));
  vec3 reflected=mix(vec3(.095,.160,.165),vec3(.085,.18,.27),smoothstep(.035,.75,skyHeight));
  // Reflected tree/rock silhouettes and broken sky patches, not a flat
  // bright stripe. Low frequency persists when fine waves are subpixel.
  reflected*=mix(.52,1.42,broadReflection);
  float cloud=noise2(reflectDir.xz*4.2+reflectDir.y*2.7);reflected=mix(reflected,vec3(.28,.29,.26),smoothstep(.56,.88,cloud)*.23);
  float sun=pow(max(0.,dot(normalize(sunDirection),reflectDir)),27.);reflected+=vec3(.58,.34,.15)*sun*.67;
  vec3 color=mix(refracted,reflected,fresnel);
  float current=noise2(vec2(p.x*6.4,p.y*.78-t*1.6)+r1*.22);
  float crest=smoothstep(.78,.93,current)*waveAA*(.17+.28*shallow);
  float foam=smoothstep(.84,.95,edge)*smoothstep(.68,.91,noise2(vec2(p.x*5.,p.y*3.2-t*2.5)))*.32;
  color=mix(color,vec3(.29,.50,.46),crest+foam*.66);
  gl_FragColor=vec4(color,1.);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
export function createAlpineRiver(){
 const time={value:0},direction={value:new THREE.Vector3(-.25,.4,.85).normalize()};
 const material=new THREE.ShaderMaterial({uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),flowTime:time,sunDirection:direction},vertexShader:vertex,fragmentShader:fragment,fog:true,side:THREE.FrontSide});
 function build(index,seed,openings=[]){const z0=index*10,rows=[];for(let i=0;i<=40;i++)rows.push(i*.25);for(const o of openings){if(!o.all)continue;for(const end of [o.z-2.0,o.z+2.0])if(end>z0&&end<z0+10)rows.push(end-z0);}rows.sort((a,b)=>a-b);const zs=rows.filter((z,i)=>i===0||z-rows[i-1]>.0001),pos=[],uv=[],ix=[],cols=6;
  for(let j=0;j<zs.length;j++){const zz=zs[j],z=z0+zz,{center,halfWidth}=alpineChannel(z,seed);for(let i=0;i<=cols;i++){const u=i/cols,x=center+(u*2-1)*halfWidth*1.12;pos.push(x,waterY,zz);uv.push(u,z*.25);if(j+1<zs.length&&i<cols&&!openings.some(o=>o.all&&Math.abs(z0+(zz+zs[j+1])*.5-o.z)<2.0)){const k=j*(cols+1)+i;ix.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2);}}}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(ix);geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,material);mesh.name='Continuous alpine river';mesh.userData.alpineWater=true;return mesh;
 }
 return {build,update(t,sun){time.value=t;if(sun)direction.value.copy(sun);},dispose(){material.dispose();}};
}
