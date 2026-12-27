import * as THREE from 'three';

// A three-dimensional, wraparound mountain backdrop. All layers share a
// continuous skirt, so even the intro orbit sees mountains rather than a pair
// of floating polygons. They are distant scenery, not part of race physics.
const TAU=Math.PI*2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
function hash(seed,index){
 let x=Math.imul((seed^Math.imul(index+1,0x9e3779b1))>>>0,0x85ebca6b);
 x=Math.imul(x^(x>>>13),0xc2b2ae35);return ((x^(x>>>16))>>>0)/4294967296;
}
function noise(theta,frequency,seed){
 const t=((theta/TAU%1)+1)%1*frequency,i=Math.floor(t),u=smooth(t-i);
 return lerp(hash(seed,i),hash(seed,(i+1)%frequency),u);
}
function angularDistance(a,b){return ((a-b+Math.PI)%TAU+TAU)%TAU-Math.PI;}
const LAYERS=[
 {name:'foothills',inner:48,outer:118,height:12,base:2.2,peaks:15,width:.24,haze:.08},
 {name:'middle range',inner:87,outer:148,height:27,base:4.2,peaks:19,width:.18,haze:.16},
 {name:'high range',inner:116,outer:176,height:40,base:8.1,peaks:15,width:.22,haze:.27}
];
function peaksFor(seed,count,width){
 const phase=hash(seed,723)*TAU,spacing=TAU/count;
 return Array.from({length:count},(_,i)=>({
  theta:phase+i*spacing+(hash(seed,i*5+10)-.5)*spacing*.54,
  height:.48+.52*hash(seed,i*5+11),
  left:width*(.58+.91*hash(seed,i*5+12)),
  right:width*(.58+.91*hash(seed,i*5+13))
 }));
}
function massif(theta,peaks){
 let h=0,secondary=0;
 for(const p of peaks){
  const d=angularDistance(theta,p.theta),w=d<0?p.left:p.right;
  const g=p.height*Math.exp(-Math.pow(Math.abs(d)/w,1.42)*2.1);
  if(g>h){secondary=h;h=g;}else secondary=Math.max(secondary,g);
 }
 return h+.20*secondary;
}
function ridgeGeometry(seed,layer,mobile,mode='forest'){
 const desert=mode==='desert',alpine=mode==='river',woodland=mode==='forest';
 const sides=mobile?280:400,rows=mobile?13:17,count=(sides+1)*(rows+1);
 const pos=new Float32Array(count*3),indices=[];
 const peaks=peaksFor(seed,woodland?Math.max(7,Math.round(layer.peaks*.73)):layer.peaks,woodland?layer.width*1.6:alpine?layer.width*.82:layer.width);
 for(let j=0;j<=sides;j++){
  const theta=(j===sides?0:j/sides)*TAU;
  const broad=massif(theta,peaks);
  const serrations=1-Math.abs(2*noise(theta,39,seed^931)-1);
  const relief=.15+.75*broad+.23*(noise(theta,27,seed^123)-.5)+.19*(serrations-.5)+.19*(noise(theta,64,seed^971)-.5)+.072*(noise(theta,103,seed^721)-.5);
  // Sedimentary desert mesas form wider, flatter crowns and shoulders;
  // the existing other-biome ridge profile remains untouched.
  const desertTop=smooth(clamp((broad-.25)*2.65,0,1));
  // The wood lies in low rolling hills, the alpine river in a steep high
  // glacial valley. Same streamed world, unmistakably different skyline.
  const alpineRidge=clamp(.17+.71*broad+.29*(noise(theta,27,seed^123)-.5)+.19*(serrations-.5)+.14*(noise(theta,64,seed^971)-.5),.09,1.12);
  const woodRelief=clamp(.27+.60*broad+.08*(noise(theta,18,seed^123)-.5),.18,.92);
  const summit=desert?layer.base*.64+layer.height*(.12+.48*desertTop+.09*noise(theta,35,seed^423)+.035*serrations):alpine?(layer.base*.64+layer.height*(layer.height<16?1.12:1.55)*alpineRidge):woodland?(layer.base*.36+layer.height*.49*woodRelief):layer.base+layer.height*clamp(relief,0.08,1.08);
  const crest=.54+.23*(noise(theta,8,seed^831)-.5)+.15*(noise(theta,21,seed^29)-.5)+.08*(noise(theta,45,seed^49)-.5);
  for(let i=0;i<=rows;i++){
   const u=i/rows,r=lerp(layer.inner,layer.outer,u);
   const v=u<=crest?u/crest:(1-u)/(1-crest);
   // Smooth, uneven shoulders and sharper ridge crests. Gullies curve along
   // the slope rather than independent vertex jitter or triangular spikes.
   const profile=desert?(layer.height<16?Math.pow(Math.sin(clamp(v,0,1)*Math.PI/2),1.4):Math.pow(smooth(clamp(v*1.25,0,1)),.64)):alpine?Math.pow(clamp(v,0,1),.76):Math.pow(Math.sin(clamp(v,0,1)*Math.PI/2),woodland?1.08:1.25);
   const warp=theta+.055*Math.sin(u*4.2+theta*5);
   const drainage=Math.pow(1-Math.abs(2*noise(warp,34,seed^493)-1),2);
   const channels=drainage*(.20+.80*Math.sin(Math.PI*u))*profile*(.15+.35*(1-profile));
   const ledges=(noise(warp+.12*u,18,seed^7211)-.5)*Math.sin(Math.PI*u)*profile;
   const erosion=alpine?Math.pow(1-Math.abs(2*noise(warp+.02*Math.sin(u*8.),52,seed^793)-1),3)*Math.sin(Math.PI*u)*profile:0;
   const y=-2.6+(summit+2.6)*Math.max(0,profile-channels*(desert?1.13:alpine?1.42:woodland?.30:.76)-erosion*.15)+layer.height*(desert?.24:alpine?.29:woodland?.07:.18)*ledges;
   const k=(i*(sides+1)+j)*3;
   pos[k]=Math.sin(theta)*r;pos[k+1]=y;pos[k+2]=Math.cos(theta)*r;
  }
 }
 for(let i=0;i<rows;i++)for(let j=0;j<sides;j++){
  const k=i*(sides+1)+j,next=k+sides+1;
  indices.push(k,next,k+1,k+1,next,next+1);
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(pos,3));
 geometry.setIndex(indices);geometry.computeVertexNormals();
 // The duplicated 360° seam is position-identical; average the normals to
 // preserve continuous lighting instead of a bright stitch down the ridge.
 const n=geometry.attributes.normal;
 for(let i=0;i<=rows;i++){
  const a=i*(sides+1),b=a+sides,x=n.getX(a)+n.getX(b),y=n.getY(a)+n.getY(b),z=n.getZ(a)+n.getZ(b),l=Math.hypot(x,y,z)||1;
  n.setXYZ(a,x/l,y/l,z/l);n.setXYZ(b,x/l,y/l,z/l);
 }
 geometry.computeBoundingSphere();return geometry;
}

const PALETTES={
 forest:{foliage:0x4c6446,stone:0x697568,snow:0xe4e9e9,snowline:1000},
 river:{foliage:0x728368,stone:0x707c85,snow:0xe9eff0,snowline:25},
 snow:{foliage:0x869392,stone:0x7b7976,snow:0xe5ebed,snowline:4},
 desert:{foliage:0xbba180,stone:0x936850,snow:0xd9a374,snowline:1000}
};
const VERTEX=`
 varying vec3 vTerrain,vNormal;
 varying float vDistance;
 void main(){
  vTerrain=position;vNormal=normalize(mat3(modelMatrix)*normal);
  vec4 view=modelViewMatrix*vec4(position,1.);
  vDistance=length(view.xyz);
  gl_Position=projectionMatrix*view;
  // Mountains represent kilometres, although the race renderer keeps its
  // near/far clip planes close for stable depth and shadows. Compress their
  // depth into the far-backdrop band, preserving relative ordering and
  // leaving every playable obstacle and all actors in front of this terrain.
  float backgroundDepth=mix(.99973,.99997,clamp(-view.z/195.,0.,1.));
  gl_Position.z=backgroundDepth*gl_Position.w;
 }`;
const FRAGMENT=`
 varying vec3 vTerrain,vNormal;varying float vDistance;
 uniform vec3 foliage,stone,snow,atmosphere,keyDirection;
 uniform float snowline,layerHaze,layerHeight,desert,alpine,woodland;
 float hash2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float n2(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+1.),f.x),f.y);
 }
 void main(){
  vec3 n=normalize(vNormal);float up=clamp(n.y,0.,1.);
  float eye=clamp((vDistance-42.)/145.,0.,1.);
  float haze=clamp(layerHaze+eye*.10,0.,.86);
  if(layerHeight<0.){
   // Below the ring, the distant land meets every stream chunk. A broad
   // colour gradient hides the seam beneath the lower foothills.
   float floorGrain=n2(vTerrain.xz*.055);
   vec3 col=foliage*(.83+.18*floorGrain);
   gl_FragColor=vec4(mix(col,atmosphere,.45+eye*.40),1.);
  }else{
   vec2 world=vTerrain.xz;
   float coarse=n2(world*.15);
   float erosion=n2(world*.36+vec2(vTerrain.y*.105,-vTerrain.y*.091));
   float vein=n2(vec2(world.x*.42+world.y*.33,vTerrain.y*.115+coarse*.85));
   float cracks=1.-abs(2.*vein-1.);
   float elevationRock=smoothstep(layerHeight*.20,layerHeight*.72,vTerrain.y);
   float highRock=smoothstep(14.,25.,layerHeight)*.70*(1.-woodland*.88);
   float exposed=clamp((max(elevationRock,highRock)+.60*(1.-up)+.24*(coarse-.5))*(1.-woodland*.65)+alpine*.20,0.,1.);
   vec3 rock=mix(foliage,stone,exposed);
   float strata=.5+.5*sin(vTerrain.y*.68+world.x*.055+world.y*.04+coarse*4.2);
   float azimuth=atan(world.x,world.y);float radius=length(world);
   float ravine=.5+.5*sin(azimuth*43.+sin(azimuth*11.)*1.7+sin(radius*.083+azimuth*7.)*.9);
   float darkCrevice=smoothstep(.65,.94,ravine)*(.45+.55*coarse);
   rock*=.48+.38*coarse+.31*erosion+.16*strata+.10*vein;
   rock*=1.-.34*darkCrevice-.12*smoothstep(.71,.95,cracks);
   // Cheap slope normal perturbation reveals broken rock under directional
   // light without another texture lookup or actual microgeometry.
   n=normalize(n+vec3((erosion-.5)*.49,(coarse-.5)*.15,(vein-.5)*.49)*(1.-.50*up));
   float drift=smoothstep(snowline-2.8,snowline+4.0,vTerrain.y+6.*(coarse-.5)+5.*(erosion-.5)+4.*(vein-.5));
   float hold=smoothstep(.42,.90,up+.34*(erosion-.5)+.22*(vein-.5)-.22*darkCrevice);
   float ice=clamp(drift*hold,0.,1.);
   vec3 albedo=mix(rock,snow*(.84+.13*erosion),ice);
   if(desert>.5){
    // Eroded sedimentary bedding: long, discontinuous veins of variable
    // thickness, mineral patches and cooler exposed rock faces.
    float fold=n2(world*.027+vec2(4.2,9.3));
    float bedY=vTerrain.y*.36+world.x*.014-world.y*.019+fold*1.34+.23*erosion;
    float layerU=world.x*.043+world.y*.037;
    float mineral=n2(vec2(layerU,bedY));
    float fineBed=n2(vec2(layerU*.48+fold,bedY*2.7));
    float brokenBed=smoothstep(.35,.76,mineral*.78+fineBed*.22);
    float seams=smoothstep(.73,.92,fineBed)*smoothstep(.41,.70,mineral)*smoothstep(.25,.85,1.-up);
    float faceGrain=n2(world*.61+vec2(vTerrain.y*.12,-vTerrain.y*.37));
    vec3 sandstone=mix(stone,foliage,.16+.49*brokenBed+.16*fold+.12*up);
    albedo=sandstone*(.76+.25*erosion+.12*coarse+.10*faceGrain)*(1.-.19*seams-.25*darkCrevice);
    // The strongest vertical channels retain relief, without black stripes.
    n=normalize(n+vec3((faceGrain-.5)*.24,(fineBed-.5)*.13,(vein-.5)*.20)*(1.-up));
    haze=clamp(haze+.035,0.,.86);
   }
   if(alpine>.5){
    // Glacial erosion exposes gray-blue slate, ledges and gullies, with
    // snow retained in high shaded pockets instead of painted white tops.
    float aspect=n2(vec2(world.x*.19+world.y*.31,vTerrain.y*.26));
    float ledge=n2(vec2(world.x*.13+world.y*.039,vTerrain.y*.90+coarse*.7));
    float fissure=smoothstep(.72,.93,ledge)*smoothstep(.2,.8,1.-up);
    float strataA=.54+.46*sin(vTerrain.y*.83+world.x*.09+world.y*.04+aspect*3.1);
    float fineRock=n2(world*.93+vec2(vTerrain.y*.79,-vTerrain.y*.64));
    vec3 slate=mix(vec3(.095,.135,.175),vec3(.53,.49,.43),.21+.42*aspect+.27*strataA+.10*fineRock);
    albedo=mix(albedo,slate,exposed*(1.-ice)*.76);
    // Texture contrast is local to the close ranges; distant ranges still
    // lose detail naturally through aerial perspective.
    float localDetail=(1.-clamp(layerHaze+eye*.30,0.,.75));
    albedo*=1.-localDetail*(.45*fissure+.23*darkCrevice)+localDetail*(fineRock-.5)*.25;
    n=normalize(n+vec3((aspect-.5)*.49,(ledge-.5)*.28,(vein-.5)*.43)*(1.-up)*localDetail);
   }
   float sun=max(0.,dot(n,normalize(keyDirection)));
   float bounce=max(0.,dot(n,normalize(vec3(.34,.54,-.58))));
   vec3 lit=albedo*(.43+.58*sun+.20*bounce);
   lit+=albedo*sun*vec3(.14,.07,.015);
   // Aerial perspective belongs to the ranges and the viewing distance, not
   // a screen overlay: far ridges lose contrast first, near slopes keep it.
   haze=clamp(haze+(1.-smoothstep(-2.,12.,vTerrain.y))*.11,0.,.90);
   gl_FragColor=vec4(mix(lit,atmosphere,haze),1.);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
function material(layer){
 return new THREE.ShaderMaterial({
  uniforms:{
   foliage:{value:new THREE.Color(PALETTES.forest.foliage)},stone:{value:new THREE.Color(PALETTES.forest.stone)},
   snow:{value:new THREE.Color(PALETTES.forest.snow)},atmosphere:{value:new THREE.Color(0xb5b7ad)},
   keyDirection:{value:new THREE.Vector3(-.25,.45,.86).normalize()},snowline:{value:PALETTES.forest.snowline},
   layerHaze:{value:layer.haze},layerHeight:{value:layer.height},desert:{value:0},alpine:{value:0},woodland:{value:1}
  },
  vertexShader:VERTEX,fragmentShader:FRAGMENT,side:THREE.FrontSide
 });
}

// A far woodland has a canopy line rather than a bare green horizon.
// This single low-LOD instanced belt belongs only to forest scenery; it
// cannot intersect the playable streamed trail, and never casts shadows.
function distantTreeGeometry(){const p=[],ix=[],colors=[],sides=9;for(let tier=0;tier<7;tier++){const base=tier*.118+.07,r=.29*(1-tier*.108),top=base+.25,offset=p.length/3,twist=tier*.53;for(let i=0;i<sides;i++){const a=i/sides*TAU+twist,rr=r*(1+.18*Math.sin(i*3.1+tier*1.7)+.09*Math.cos(i*2.7+tier));p.push(Math.cos(a)*rr,base+.045*Math.sin(i*2.7+tier),Math.sin(a)*rr);const shade=.70+.16*Math.sin(i*2.1+tier*.9)+.025*tier;colors.push(shade,shade,shade);}p.push(.016*Math.sin(tier*2.6),top,.019*Math.cos(tier*2.1));colors.push(.96,.96,.96);for(let i=0;i<sides;i++)ix.push(offset+i,offset+sides,offset+(i+1)%sides);}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(ix);g.computeVertexNormals();return g;}
function woodlandMaterial(){const m=new THREE.MeshBasicMaterial({color:0xffffff,vertexColors:true,side:THREE.DoubleSide,fog:true});m.onBeforeCompile=shader=>{shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
 float backdrop=mix(.99973,.99997,clamp(-mvPosition.z/195.,0.,1.));gl_Position.z=backdrop*gl_Position.w;`);};m.customProgramCacheKey=()=> 'bear-distant-woods-depth-v1';return m;}
function sampleRingHeight(geometry,layer,r,theta,mobile){const sides=mobile?280:400,rows=mobile?13:17,j=((theta/TAU%1)+1)%1*sides,i=clamp((r-layer.inner)/(layer.outer-layer.inner),0,1)*rows,ij=Math.min(sides-1,Math.floor(j)),ii=Math.min(rows-1,Math.floor(i)),a=geometry.attributes.position;const y0=lerp(a.getY(ii*(sides+1)+ij),a.getY(ii*(sides+1)+ij+1),j-ij),y1=lerp(a.getY((ii+1)*(sides+1)+ij),a.getY((ii+1)*(sides+1)+ij+1),j-ij);return lerp(y0,y1,i-ii);}
export function createMountainLandscape(scene,{mobile=false}={}){
 const group=new THREE.Group();group.name='Bear distant mountain country';scene.add(group);
 const ground=new THREE.Mesh(new THREE.CircleGeometry(183,mobile?64:100).rotateX(-Math.PI/2),material({haze:.4,height:-1}));
 ground.position.y=-3.3;ground.name='Continuous distant ground';ground.frustumCulled=false;group.add(ground);
 const ranges=LAYERS.map(layer=>{
  const mesh=new THREE.Mesh(new THREE.BufferGeometry(),material(layer));
  mesh.name=layer.name;mesh.frustumCulled=false;group.add(mesh);return {mesh,layer};
 });
 const meshes=[ground,...ranges.map(v=>v.mesh)];
 const woods=new THREE.InstancedMesh(distantTreeGeometry(),woodlandMaterial(),mobile?370:540);woods.name='Distant woodland canopy';woods.frustumCulled=false;woods.castShadow=false;woods.receiveShadow=false;group.add(woods);
 function plantWoods(seed){const {mesh,layer}=ranges[0],mat=new THREE.Matrix4(),q=new THREE.Quaternion(),pos=new THREE.Vector3(),scale=new THREE.Vector3(),yAxis=new THREE.Vector3(0,1,0),color=new THREE.Color();const count=woods.instanceMatrix.count;
  for(let i=0;i<count;i++){const angle=i/count*TAU+(hash(seed,i*6+31)-.5)*.035,r=69+hash(seed,i*6+33)*34,h=1.65+hash(seed,i*6+37)*2.65;pos.set(Math.sin(angle)*r,sampleRingHeight(mesh.geometry,layer,r,angle,mobile)-.06,Math.cos(angle)*r);scale.set(h*(.84+hash(seed,i*6+39)*.20),h,h*(.84+hash(seed,i*6+41)*.20));q.setFromAxisAngle(yAxis,hash(seed,i*6+43)*TAU);mat.compose(pos,q,scale);woods.setMatrixAt(i,mat);color.setHex(0x536e50).lerp(new THREE.Color(0x3e5946),hash(seed,i*6+37)*.82);woods.setColorAt(i,color);}
  woods.instanceMatrix.needsUpdate=true;woods.instanceColor.needsUpdate=true;woods.count=count;
 }
 let currentSeed=null,currentBiome=null,disposed=false;
 function update({distance=0,biome='forest',seed=0,visible=true,fogColor,sunDirection}={}){
  if(disposed)return;
  group.visible=visible;woods.visible=biome==='forest';
  // Distant mountains show slow physical parallax instead of visibly
  // regenerating every streamed section. A whole 900m map moves the scaled
  // background by only 13.5 local units. All layers move together.
  group.position.z=(Number.isFinite(distance)?distance:0)*.985;
  seed=Number(seed)>>>0;
  biome=PALETTES[biome]?biome:'forest';
  const desert=biome==='desert';
  if(currentSeed!==seed||currentBiome!==biome){
   currentSeed=seed;
   for(let i=0;i<ranges.length;i++){
    const {mesh,layer}=ranges[i];mesh.geometry.dispose();
    mesh.geometry=ridgeGeometry((seed^Math.imul(i+1,0x6a09e667))>>>0,layer,mobile,biome);
   }
   if(biome==='forest')plantWoods(seed);
  }
  if(currentBiome!==biome){
   currentBiome=biome;const p=PALETTES[biome];
   for(const mesh of meshes){const u=mesh.material.uniforms;
    u.foliage.value.setHex(p.foliage);u.stone.value.setHex(p.stone);u.snow.value.setHex(p.snow);u.snowline.value=p.snowline;u.desert.value=Number(desert);u.alpine.value=Number(biome==='river');u.woodland.value=Number(biome==='forest');
   }
  }
  for(const mesh of meshes){
   const u=mesh.material.uniforms;
   if(fogColor?.isColor)u.atmosphere.value.copy(fogColor);
   if(sunDirection?.isVector3&&sunDirection.lengthSq()>.0001)u.keyDirection.value.copy(sunDirection);
  }
 }
 function dispose(){
  if(disposed)return;disposed=true;scene.remove(group);
  for(const mesh of meshes){mesh.geometry.dispose();mesh.material.dispose();}woods.geometry.dispose();woods.material.dispose();woods.dispose();
 }
 update();
 return {group,update,dispose};
}
