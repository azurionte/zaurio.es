// World-coherent terrain used only for the rendered surface and visual grounding.
// Collision lanes and jump heights remain authoritative in race-engine.js.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u)};
export const terrainLaneX=lane=>-Number(lane||0)*2.5;
export function terrainOpenings(objects=[],biome='forest'){
 return objects.filter(o=>o.type==='gap'&&Number.isFinite(o.z)).map(o=>({id:o.id,z:o.z,lane:o.lane,all:biome==='river'}));
}
export function terrainChunkOpenings(openings,index){
 const z0=index*10;return openings.filter(o=>o.z>=z0-4.1&&o.z<=z0+14.1);
}
export function terrainOpeningKey(openings){return openings.map(o=>String(o.id)+'|'+o.z+'|'+o.lane+'|'+o.all).sort().join(';');}
export function terrainHoleAt(x,z,openings=[]){return openings.some(o=>Math.abs(z-o.z)<=2.06&&(o.all||Math.abs(x-terrainLaneX(o.lane))<=1.28));}
export function terrainRelief(x,z,seed=0,openings=[]){
 const phase=(seed%997)*.0127,ax=Math.abs(x);
 // Smooth, broad low-relief undulation of the playable three-lane trail. The
 // compacted running surface has shallow ruts, not artifical stepped ramps.
 const corr=.065*Math.sin(z*.58+phase)+.045*Math.sin(z*1.14+x*.52+phase*.7)+.035*Math.cos(x*1.7-z*.27);
 const rut=.055*(1-Math.cos((x+.07*Math.sin(z*.29))*Math.PI*2/2.5));
 const shoulder=smooth(2.72,5.25,ax)*(.30+.20*Math.sin(z*.32+x*.63+phase)+.15*Math.sin(z*.89-x*.65));
 const edge=Math.max(0,ax-3.75),hill=smooth(0,4.0,edge)*(.38+.65*Math.sin(z*.123+x*.39+phase)+.52*Math.cos(x*.29-z*.071)+.24*Math.sin(z*.67+x*.12)+.14*Math.sin(z*1.4+x*.8))+
  Math.max(0,edge-5)*(.19+.19*(.5+.5*Math.sin(z*.07+x*.08)));
 let height=corr+rut*(1-smooth(3.35,5.5,ax))+shoulder+hill;
 // A hole's cut edge is always flush with its existing wall (y=0). Flatten
 // the entire rectangular crossing, then feather back into the natural banks.
 let rim=1;for(const o of openings){const dz=Math.max(0,Math.abs(z-o.z)-2.12);if(dz>=1.38)continue;const dx=o.all?0:Math.max(0,Math.abs(x-terrainLaneX(o.lane))-1.28);if(dx>=1.0)continue;rim=Math.min(rim,smooth(0,1,Math.hypot(dx/.9,dz/1.35)));}
 return rim===0?0:height*rim;
}
export function terrainNormal(x,z,seed=0,openings=[]){
 const d=.055,sx=(terrainRelief(x+d,z,seed,openings)-terrainRelief(x-d,z,seed,openings))/(2*d),sz=(terrainRelief(x,z+d,seed,openings)-terrainRelief(x,z-d,seed,openings))/(2*d),n=Math.hypot(sx,1,sz);return [-sx/n,1/n,-sz/n];
}

// Cheap, smooth 2D value noise; texture coordinates are global, not chunk UVs.
const noiseGLSL=`
float bearHash2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float bearNoise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bearHash2(i),bearHash2(i+vec2(1.,0.)),f.x),mix(bearHash2(i+vec2(0.,1.)),bearHash2(i+1.),f.x),f.y);}
`;
export function installTerrainMaterial(material,uniforms){
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{bearTerrainBiome:{value:0}},uniforms);
  shader.vertexShader='varying vec2 vBearTerrainWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBearTerrainWorld=(modelMatrix*vec4(position,1.)).xz;');
  shader.fragmentShader='varying vec2 vBearTerrainWorld;uniform sampler2D bearPathMap;uniform float bearTerrainEnabled;uniform float bearTerrainBiome;\n'+noiseGLSL+shader.fragmentShader
   .replace('#include <map_fragment>',`#ifdef USE_MAP
    vec2 terrainP=vBearTerrainWorld;
    vec2 terrainA=terrainP*.38;
    // Rotate, scale and offset the second texture layer to conceal repetition.
    const mat2 terrainRotation=mat2(.806,.592,-.592,.806);
    vec2 terrainB=terrainRotation*terrainA*.63+vec2(17.37,8.29);
    float terrainMix=smoothstep(.22,.78,bearNoise2(terrainP*.31+8.));
    vec4 terrainGrass=mix(texture2D(map,terrainA),texture2D(map,terrainB),terrainMix*.80);
    float macro=bearNoise2(terrainP*.19+vec2(8.7,3.2));
    float detail=bearNoise2(terrainP*1.37+3.1);
    float terrainEdge=2.13+(bearNoise2(vec2(terrainP.y*.29,4.3))-.5)*1.12+(detail-.5)*.33;
    float pathBlend=(1.-smoothstep(terrainEdge,terrainEdge+1.62,abs(terrainP.x)))*bearTerrainEnabled;
    vec4 terrainPath=terrainGrass;
    float packed=1.-smoothstep(terrainEdge,terrainEdge+1.62,abs(terrainP.x));
    float dunePhase=0.,sandRidge=0.,sandStrength=0.;
    if(bearTerrainBiome>2.5){
     dunePhase=terrainP.x*9.4+terrainP.y*4.8+1.65*sin(terrainP.y*.73)+.65*sin(terrainP.x*.91-terrainP.y*.34);
     // Fade narrow aeolian ripples into the distance before aliasing.
     float rippleAA=1.-smoothstep(.65,2.4,fwidth(dunePhase));
     sandRidge=(.5+.5*cos(dunePhase))*rippleAA;
     sandStrength=mix(.16,1.,1.-packed)*rippleAA;
    }
    if(bearTerrainEnabled>.5){
     terrainPath=mix(texture2D(bearPathMap,terrainA*.96),texture2D(bearPathMap,terrainB*.91+1.7),terrainMix*.82);
     terrainGrass.rgb*=mix(vec3(.64,.79,.53),vec3(.93,.88,.72),macro);
     terrainPath.rgb*=mix(vec3(.66,.62,.56),vec3(.97,.91,.80),macro);
    }
    float terrainGrain=.90+.18*detail;
    if(bearTerrainBiome>2.5){
     // Warm quartz/ochre sand: compacted running track, fine leeward ripple crests,
     // broad darker mineral deposits. Entirely procedural, no extra sampler.
     float sandMottle=bearNoise2(terrainP*.70+33.7);
     vec2 gritCoord=terrainP*42.;
     float grit=mix(.5,bearNoise2(gritCoord),1.-smoothstep(.75,2.,length(fwidth(gritCoord))));
     vec3 sand=mix(vec3(.39,.19,.076),vec3(.69,.43,.20),macro*.75+detail*.25);
     sand*=mix(.91,1.10,sandMottle)+sandRidge*.16*(1.-packed);
     vec3 track=mix(vec3(.54,.32,.151),vec3(.73,.48,.255),macro);
     diffuseColor.rgb*=mix(sand,track,packed*.82)*mix(.83,1.17,grit);
    }else if(bearTerrainBiome>1.5){
     // Wind-scoured snow shoulders, compacted slushy track and occasional icy
     // blue shadows; no green soil bleeding through the snowy surface.
     float drift=smoothstep(.35,.68,macro*.72+detail*.28);
     vec3 packedSnow=mix(vec3(.64,.77,.84),vec3(.94,.97,.99),drift);
     vec3 powder=mix(vec3(.82,.90,.96),vec3(1.05,1.05,1.04),macro);
     diffuseColor*=terrainGrass*vec4(mix(powder,packedSnow,packed*.68),1.);
    }else if(bearTerrainBiome>.5){
     float wet=smoothstep(.38,.72,macro*.55+detail*.45);
     diffuseColor*=mix(terrainGrass*vec4(vec3(.84,.95,.97),1.),
       terrainPath*vec4(mix(vec3(.72,.80,.83),vec3(.98,.94,.87),wet),1.),pathBlend)*vec4(vec3(terrainGrain),1.);
    }else{
     diffuseColor*=mix(terrainGrass,terrainPath,pathBlend)*vec4(vec3(terrainGrain),1.);
    }
   #endif`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    #ifdef USE_MAP
     float dryGround=.96-.08*macro;
     roughnessFactor=mix(dryGround,clamp(roughnessFactor+.12-.08*detail,.69,.97),pathBlend);
     if(bearTerrainBiome>2.5)roughnessFactor=.94-.13*packed+.035*detail;
     else if(bearTerrainBiome>1.5)roughnessFactor=mix(.94,.66+.14*macro,packed);
     else if(bearTerrainBiome>.5)roughnessFactor=mix(.88,.68+.14*macro,pathBlend);
    #endif`)
   .replace('#include <normal_fragment_maps>',`
    #if defined(USE_NORMALMAP_TANGENTSPACE) && defined(USE_MAP)
     vec3 terrainN1=texture2D(normalMap,terrainA).xyz*2.-1.;
     vec3 terrainN2=texture2D(normalMap,terrainB).xyz*2.-1.;
     terrainN2.xy=transpose(terrainRotation)*terrainN2.xy;
     vec3 mapN=mix(terrainN1,terrainN2,terrainMix*.77);
     mapN.xy*=normalScale*mix(1.02,1.30,pathBlend);
     if(bearTerrainBiome>2.5){
      // Analytic gradient of the sand wave in world space, not UV spaces;
      // slope falls off on the wear-polished track and at subpixel scale.
      float slope=sin(dunePhase)*sandStrength*.013;
      vec3 sandSlope=mat3(viewMatrix)*vec3(slope*(9.4+.592*cos(terrainP.x*.91-terrainP.y*.34)),0.,slope*(4.8+1.2045*cos(terrainP.y*.73)-.221*cos(terrainP.x*.91-terrainP.y*.34)));
      normal=normalize(normal+sandSlope-normal*dot(normal,sandSlope));
     }else{
      if(bearTerrainBiome>1.5)mapN.xy*=mix(.72,1.05,1.-packed);
      normal=normalize(tbn*normalize(mapN));
     }
    #else
     #include <normal_fragment_maps>
    #endif`);
 };
 material.customProgramCacheKey=()=> 'bear-world-terrain-v4';material.needsUpdate=true;
}

export function installNatureDetail(material,kind,snowCover,detailMap){
 const detailed=!!material.normalMap&&!!material.map;
 if(detailed){material.normalScale.multiplyScalar(kind==='rock'?1.26:1.18);material.roughness=kind==='rock'?.89:.91;material.metalness=0;}
 material.onBeforeCompile=shader=>{
  shader.uniforms.bearSnowCover=snowCover;
  if(detailed){
   shader.uniforms.bearNatureDetail={value:detailMap};
   shader.vertexShader='varying vec3 vBearNatureWorld;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
    vec4 detailWorld=vec4(transformed,1.);
    #ifdef USE_INSTANCING
     detailWorld=instanceMatrix*detailWorld;
    #endif
    vBearNatureWorld=(modelMatrix*detailWorld).xyz;
   `);
   shader.fragmentShader='varying vec3 vBearNatureWorld;uniform sampler2D bearNatureDetail;\n'+noiseGLSL+shader.fragmentShader
    .replace('#include <map_fragment>',`#include <map_fragment>
     float natureGrain=texture2D(bearNatureDetail,vMapUv*vec2(5.3,4.7)).r;
     float naturePatch=bearNoise2(vBearNatureWorld.xz*.78+vBearNatureWorld.y*.35);
     diffuseColor.rgb*=mix(.84,1.17,naturePatch)*mix(.82,1.20,natureGrain);
    `)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
     roughnessFactor=clamp(roughnessFactor+.17*(naturePatch-.5)+.11*(natureGrain-.5),.69,1.);
    `);
  }
  shader.fragmentShader='uniform float bearSnowCover;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 surfaceWorldNormal=inverseTransformDirection(normal,viewMatrix);
   float snowMask=smoothstep(.15,.80,surfaceWorldNormal.y)*bearSnowCover;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.72,.76),snowMask*.85);
  `);
 };
 material.customProgramCacheKey=()=> 'bear-nature-detail-v3-'+Number(detailed);material.needsUpdate=true;
}
