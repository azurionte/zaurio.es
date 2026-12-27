import * as THREE from 'three';

// A small world-space snow volume, not a screen overlay. The fixed pool wraps
// outside the viewing area as the camera travels; flakes retain world position
// and depth so the bear, trees, ground and rocks occlude them naturally.
export function createSnowfall(scene,mobile){
 const count=mobile?390:560,positions=new Float32Array(count*3),flakeData=new Float32Array(count*4);
 const halfWidth=17,halfDepth=23,height=15;
 let seed=0x65a39d21,elapsed=0,active=false,disposed=false;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<count;i++){
  const p=i*3,a=i*4;
  positions[p]=(random()*2-1)*halfWidth;positions[p+1]=random()*height;positions[p+2]=(random()*2-1)*halfDepth;
  flakeData[a]=.60+random()*.72; // gravity, m/s
  flakeData[a+1]=.025+Math.pow(random(),1.35)*.063; // varied flake radius
  flakeData[a+2]=random()*Math.PI*2; // independent drift phase
  flakeData[a+3]=.38+random()*.37; // mixed soft/bright flakes
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
 geometry.setAttribute('flakeData',new THREE.BufferAttribute(flakeData,4));
 const uniforms={
  clock:{value:0},volumeCenter:{value:new THREE.Vector3()},viewportHeight:{value:1},
  maxPixels:{value:7},volume:{value:new THREE.Vector3(halfWidth,height,halfDepth)}
 };
 const material=new THREE.ShaderMaterial({
  name:'BearSoftSnowfall',transparent:true,depthTest:true,depthWrite:false,
  blending:THREE.NormalBlending,uniforms,
  vertexShader:`
   attribute vec4 flakeData;
   uniform float clock,viewportHeight,maxPixels;
   uniform vec3 volumeCenter,volume;
   varying float opacity,spin;
   void main(){
    float phase=flakeData.z;
    // Small sideways breeze and slow, independent swaying. Periodic wrapping
    // occurs at the outer volume rather than dragging flakes with the player.
    vec3 p=position;
    p.x+=clock*.17+sin(clock*.79+phase)*.36;
    p.z+=clock*.045+cos(clock*.65+phase)*.23;
    p.y=.12+mod(p.y-clock*flakeData.x+volume.y,volume.y);
    p.x=volumeCenter.x+mod(p.x-volumeCenter.x+volume.x,2.*volume.x)-volume.x;
    p.z=volumeCenter.z+mod(p.z-volumeCenter.z+volume.z,2.*volume.z)-volume.z;
    vec4 view=modelViewMatrix*vec4(p,1.);
    float d=-view.z;
    float depthFade=smoothstep(1.6,3.8,d)*(1.-smoothstep(30.,44.,d));
    float edgeFade=1.-smoothstep(.76,1.,max(abs(p.x-volumeCenter.x)/volume.x,abs(p.z-volumeCenter.z)/volume.z));
    float heightFade=smoothstep(.15,.55,p.y)*(1.-smoothstep(volume.y-1.6,volume.y,p.y));
    opacity=flakeData.w*depthFade*edgeFade*heightFade;
    // Perspective-correct apparent size, with a cap to avoid enormous flakes
    // at the camera and subpixel noise far down the trail.
    float pixels=flakeData.y*projectionMatrix[1][1]*viewportHeight/max(d,.1);
    gl_PointSize=clamp(pixels,1.3,maxPixels);
    opacity*=smoothstep(.20,1.15,pixels);
    spin=phase+clock*.45;
    gl_Position=projectionMatrix*view;
    if(d<=0.||opacity<.005){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;}
   }`,
  fragmentShader:`
   varying float opacity,spin;
   void main(){
    vec2 p=gl_PointCoord*2.-1.;
    float r=length(p);
    if(r>1.)discard;
    // Rounded irregular edge, rather than confetti or a hard white square.
    float edge=.88+.065*cos(atan(p.y,p.x)*6.+spin);
    float shape=1.-smoothstep(.22,edge,r);
    float a=shape*opacity;
    if(a<.009)discard;
    gl_FragColor=vec4(vec3(.91,.95,1.),a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 });
 const points=new THREE.Points(geometry,material);
 points.name='Snowfall';points.visible=false;points.frustumCulled=false;points.renderOrder=10;
 scene.add(points);
 const direction=new THREE.Vector3();
 return {
  update(biome,camera,dt,viewportHeight,pixelRatio=1,reducedMotion=false){
   if(disposed)return;
   if(biome!=='snow'){
    points.visible=false;active=false;
    return;
   }
   if(!active){elapsed=0;active=true;}
   points.visible=true;
   // A reduced-motion device still gets a light snowfall, but fewer flakes
   // and slower drifting rather than a dense, rapidly moving foreground.
   geometry.setDrawRange(0,reducedMotion?Math.floor(count*.45):count);
   elapsed+=Math.max(0,Math.min(.12,Number(dt)||0))*(reducedMotion?.28:1);
   uniforms.clock.value=elapsed;
   camera.getWorldDirection(direction);
   uniforms.volumeCenter.value.copy(camera.position).addScaledVector(direction,11);
   uniforms.viewportHeight.value=Math.max(1,viewportHeight||1);
   uniforms.maxPixels.value=(mobile?8.5:10.0)*Math.max(1,Math.min(1.6,pixelRatio||1));
  },
  dispose(){
   if(disposed)return;
   disposed=true;scene.remove(points);geometry.dispose();material.dispose();
  }
 };
}
