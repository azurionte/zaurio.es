import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Render a genuine reflected view on the nearest crossing only: bounded cost
// even when several river objects are streamed in ahead of the player.
export function createRiverReflection(mobile){
  const shader={
    name:'BearRiverReflection',
    uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},time:{value:0},fogColor:{value:new THREE.Color(0x9cb4bd)},fogDensity:{value:.014}},
    vertexShader:`uniform mat4 textureMatrix; varying vec4 vReflect; varying vec2 vSurface; varying vec3 vWorld;
      void main(){vReflect=textureMatrix*vec4(position,1.);vSurface=uv;vWorld=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform sampler2D tDiffuse; uniform vec3 color; uniform float time;uniform vec3 fogColor;uniform float fogDensity;
      varying vec4 vReflect; varying vec2 vSurface; varying vec3 vWorld;
      void main(){
       vec2 p=vWorld.xz;vec2 coord=vReflect.xy/vReflect.w;
       float a=sin(p.x*3.0+p.y*1.6-time*2.7+sin(p.y*2.));float b=sin(p.x*7.7-p.y*4.3-time*4.1);
       vec2 distortion=vec2(a*.0022+b*.00075,cos(p.y*7.1+p.x*.9-time*3.6)*.0032+a*.0008);
       vec2 reflectedUV=clamp(coord+distortion,vec2(.002),vec2(.998));
       vec3 reflection=texture2D(tDiffuse,reflectedUV).rgb;
       vec3 V=normalize(cameraPosition-vWorld);float fresnel=.16+.72*pow(1.-clamp(V.y+.04*a,0.,1.),3.0);
       vec3 water=color*(.78+.22*a+.07*b);
       vec3 rgb=mix(water,reflection,clamp(fresnel,0.,.86));
       float foam=(1.-smoothstep(.0,.075,min(vSurface.y,1.-vSurface.y)))*smoothstep(.72,.99,.5+.30*a+.25*b);
       rgb=mix(rgb,vec3(.46,.61,.58),foam*.39);
       float dist=length(cameraPosition-vWorld);float fog=1.-exp(-fogDensity*fogDensity*dist*dist);
       gl_FragColor=vec4(mix(rgb,fogColor,fog),1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
      }`
  };
  const g=new THREE.PlaneGeometry(40.0,3.83);
  const r=new Reflector(g,{color:0x1d5550,shader,textureWidth:mobile?256:512,textureHeight:mobile?256:512,clipBias:.003,multisample:0});
  r.rotation.x=-Math.PI/2;r.position.y=-.328;r.visible=false;r.frustumCulled=true;
  // A real planar reflection is retained. Only the distant crossing's reflected
  // camera is refreshed less often; surface ripples and the main scene stay full-rate.
  const drawReflection=r.onBeforeRender,lastCamera=new THREE.Vector3();let lastTime=-Infinity,lastZ=NaN,currentTime=0;
  let force=true;
  r.onBeforeRender=function(renderer,scene,camera,...args){
    const distance=Math.abs(camera.position.z-r.position.z),interval=mobile?(distance>17?.12:.060):(distance>24?.075:.040);
    const movement=mobile?(distance>17?1.35:.68):(distance>24?.95:.52);
    if(!force&&currentTime-lastTime<interval&&camera.position.distanceToSquared(lastCamera)<movement*movement)return;
    force=false;lastTime=currentTime;lastCamera.copy(camera.position);drawReflection.call(this,renderer,scene,camera,...args);
  };
  return {mesh:r,update(z,time,fog,enabled){const was=r.visible;r.visible=enabled&&Number.isFinite(z);if(r.visible){if(!was||z!==lastZ||time<lastTime){force=true;lastZ=z;}currentTime=time;r.position.z=z;r.material.uniforms.time.value=time;r.material.uniforms.fogColor.value.copy(fog.color);r.material.uniforms.fogDensity.value=fog.density;}},dispose(){r.dispose();g.dispose();}};
}

// Depth-aware atmospheric scattering from the existing directional shadow map.
// Rays terminate at actual scene geometry (no shafts painted over the bear/HUD).
// A scaled depth-effect pass and full-resolution depth-aware composite, with
// fewer ray samples on phones and a single adaptive DPR controller in visual.js.
export function createCinematicRenderer(renderer,scene,camera,sun,mobile){
 const size=new THREE.Vector2();let target,effectsTarget,pass,composite,screen,quad,geometry;let lastWidth=0,lastHeight=0,broken=false;
 const quality=mobile?6:11,aoSamples=mobile?6:10,effectScale=mobile?.58:.74;
 try{
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);depth.minFilter=depth.magFilter=THREE.NearestFilter;
  target=new THREE.WebGLRenderTarget(1,1,{depthTexture:depth,depthBuffer:true,stencilBuffer:false,type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  effectsTarget=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false,type:THREE.UnsignedByteType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  screen=new THREE.Scene();const postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  geometry=new THREE.PlaneGeometry(2,2);
  pass=new THREE.ShaderMaterial({name:'BearCinematicAtmosphereScaled',depthTest:false,depthWrite:false,toneMapped:false,uniforms:{
   tDepth:{value:depth},tShadow:{value:null},shadowEnabled:{value:0},shadowMatrix:{value:new THREE.Matrix4()},invProjection:{value:new THREE.Matrix4()},invView:{value:new THREE.Matrix4()},cameraWorld:{value:new THREE.Vector3()},lightDir:{value:new THREE.Vector3()},mistColor:{value:new THREE.Color(0xffddb4)},fogColor:{value:new THREE.Color(0x91a6a0)},fogStrength:{value:.018},pixel:{value:new THREE.Vector2(1,1)},projectionScale:{value:new THREE.Vector2(1,1)},biome:{value:0},time:{value:0},exposureBias:{value:1}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
    varying vec2 vUv;uniform sampler2D tDepth;uniform sampler2D tShadow;uniform float shadowEnabled;
    uniform mat4 shadowMatrix, invProjection, invView;uniform vec3 cameraWorld,lightDir,mistColor,fogColor;uniform float fogStrength,biome,time,exposureBias;uniform vec2 pixel,projectionScale;
    #include <common>
    #include <packing>
    vec3 worldAt(vec2 uv,float depth){vec4 q=invProjection*vec4(uv*2.-1.,depth*2.-1.,1.);q/=q.w;return (invView*q).xyz;}
    float sunVisibility(vec3 p){vec4 q=shadowMatrix*vec4(p,1.);vec3 uv=q.xyz/q.w;if(uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.||uv.z<0.||uv.z>1.)return .55;float d=unpackRGBAToDepth(texture2D(tShadow,uv.xy));return smoothstep(uv.z-.0018,uv.z+.0005,d);}
    void main(){
     float depth=texture2D(tDepth,vUv).x;
     vec3 endPoint=worldAt(vUv,min(depth,.99999));vec3 dir=normalize(endPoint-cameraWorld);float distanceToSurface=min(length(endPoint-cameraWorld),48.);
     float stride=distanceToSurface/${quality.toFixed(1)};float rays=0.;float mist=0.;
     float phase=.32+.68*pow(max(0.,dot(dir,lightDir)),5.);
     float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*.75+.125;
     for(int i=0;i<${quality};i++){
      vec3 p=cameraWorld+dir*(float(i)+jitter)*stride;
      float heightFog=exp(-max(.0,p.y-.30)*.105);float cloud=.80+.20*sin(p.z*.21+p.x*.16+time*.12)*sin(p.x*.22-p.z*.13);
      float density=heightFog*cloud;
      float illuminated=shadowEnabled>.5?sunVisibility(p):.55;
      rays+=density*illuminated*stride;mist+=density*stride;
     }
     float haze=(1.-exp(-fogStrength*mist*.28))*.32;float rayAmount=rays*fogStrength*phase*.78*(depth>.99999?.55:1.);float ao=0.;
     // Screen-space ambient occlusion: reconstruct the receiver normal from
     // the actual depth buffer, then integrate near-field hemisphere blockers.
     // This grounds paws, fallen logs, rocks and roots without a painted vignette.
     if(depth<.99999){
      float z=length(endPoint-cameraWorld);
      if(z<30.){
       vec2 px=vec2(pixel.x*1.5,0.);vec2 py=vec2(0.,pixel.y*1.5);
       vec3 dl=endPoint-worldAt(clamp(vUv-px,.001,.999),min(texture2D(tDepth,clamp(vUv-px,.001,.999)).x,.99999));
       vec3 dr=worldAt(clamp(vUv+px,.001,.999),min(texture2D(tDepth,clamp(vUv+px,.001,.999)).x,.99999))-endPoint;
       vec3 db=endPoint-worldAt(clamp(vUv-py,.001,.999),min(texture2D(tDepth,clamp(vUv-py,.001,.999)).x,.99999));
       vec3 dt=worldAt(clamp(vUv+py,.001,.999),min(texture2D(tDepth,clamp(vUv+py,.001,.999)).x,.99999))-endPoint;
       vec3 normalRaw=cross(length(dl)<length(dr)?dl:dr,length(db)<length(dt)?db:dt);
       if(length(normalRaw)>.000001){
        vec3 N=normalize(normalRaw);if(dot(N,cameraWorld-endPoint)<0.)N=-N;
        float radius=.84;vec2 radUV=clamp(projectionScale*radius/max(z,2.),pixel*2.,vec2(.042));float occ=0.;
        for(int j=0;j<${aoSamples};j++){
         float a=6.2831853*(float(j)+jitter*.45)/${aoSamples.toFixed(1)};
         float ring=mix(.40,1.,mod(float(j),2.));vec2 uv=clamp(vUv+vec2(cos(a),sin(a))*radUV*ring,.001,.999);
         float sampleDepth=texture2D(tDepth,uv).x;if(sampleDepth<.99999){vec3 delta=worldAt(uv,sampleDepth)-endPoint;float dist=length(delta);
          if(dist>.035&&dist<radius*1.40){float above=dot(N,delta);occ+=max(0.,above-.025)/max(.1,dist)*(1.-smoothstep(radius*.35,radius*1.4,dist));}
         }
        }
        ao=clamp(occ/${aoSamples.toFixed(1)}*2.7,0.,.39)*max(0.,1.-z/30.);
       }
      }
     }
     gl_FragColor=vec4(clamp(ao,0.,1.),clamp(rayAmount,0.,1.),clamp(haze,0.,1.),1.);
    }`});
  // Composite full-resolution scene colour; use reconstructed view depth when
  // upsampling the expensive AO/volumetric buffer so paws and silhouettes remain crisp.
  composite=new THREE.ShaderMaterial({name:'BearCinematicComposite',depthTest:false,depthWrite:false,uniforms:{
   tColor:{value:target.texture},tDepth:{value:depth},tEffects:{value:effectsTarget.texture},effectsSize:{value:new THREE.Vector2(1,1)},cameraNear:{value:camera.near},cameraFar:{value:camera.far},
   mistColor:pass.uniforms.mistColor,fogColor:pass.uniforms.fogColor,biome:pass.uniforms.biome,exposureBias:pass.uniforms.exposureBias},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
    varying vec2 vUv;uniform sampler2D tColor,tDepth,tEffects;uniform vec2 effectsSize;uniform float cameraNear,cameraFar,biome,exposureBias;uniform vec3 mistColor,fogColor;
    #include <common>
    #include <packing>
    float viewDepth(vec2 uv){return -perspectiveDepthToViewZ(texture2D(tDepth,clamp(uv,.001,.999)).x,cameraNear,cameraFar);}
    void addSample(vec2 cell,float weight,float z,inout vec3 sum,inout float weights){
      vec2 uv=clamp((cell+.5)/effectsSize,vec2(.5)/effectsSize,1.-vec2(.5)/effectsSize);
      float d=(viewDepth(uv)-z)/max(.10,z*.018);float w=weight/(1.+d*d*4.);
      sum+=texture2D(tEffects,uv).rgb*w;weights+=w;
    }
    void main(){
      vec3 color=texture2D(tColor,vUv).rgb;float z=viewDepth(vUv);
      vec2 coord=vUv*effectsSize-.5,cell=floor(coord),f=fract(coord);vec3 sum=vec3(0.);float weights=0.;
      addSample(cell,(1.-f.x)*(1.-f.y),z,sum,weights);
      addSample(cell+vec2(1.,0.),f.x*(1.-f.y),z,sum,weights);
      addSample(cell+vec2(0.,1.),(1.-f.x)*f.y,z,sum,weights);
      addSample(cell+vec2(1.,1.),f.x*f.y,z,sum,weights);
      vec3 e=weights>.00005?sum/weights:texture2D(tEffects,vUv).rgb;
      color=mix(color,fogColor,e.b);color+=mistColor*e.g;color*=1.-e.r;
      // Preserve the existing sunset filmic colour separation and vignette.
      float lum=dot(color,vec3(.2126,.7152,.0722));vec3 grade=mix(color,vec3(lum),biome==2.? .08:.035);
      grade=mix(grade*vec3(.88,.96,1.07),grade*vec3(1.10,1.015,.85),smoothstep(.10,.85,lum));
      vec2 centered=(vUv-.5)*vec2(1.,.80);float vignette=1.-.15*smoothstep(.22,.75,length(centered));
      gl_FragColor=vec4(max(vec3(0.),(grade*.97+max(vec3(0.),grade-vec3(.06))*.025)*vignette*exposureBias),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  quad=new THREE.Mesh(geometry,pass);quad.frustumCulled=false;screen.add(quad);
  const render=(biome,t)=>{
   if(broken){renderer.render(scene,camera);return;}
   renderer.getDrawingBufferSize(size);const w=Math.max(1,size.x|0),h=Math.max(1,size.y|0);
   if(w!==lastWidth||h!==lastHeight){target.setSize(w,h);const ew=Math.max(1,Math.round(w*effectScale)),eh=Math.max(1,Math.round(h*effectScale));effectsTarget.setSize(ew,eh);composite.uniforms.effectsSize.value.set(ew,eh);lastWidth=w;lastHeight=h;pass.uniforms.pixel.value.set(1/w,1/h);}
   try{
    renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);
    const u=pass.uniforms;u.invProjection.value.copy(camera.projectionMatrixInverse);u.projectionScale.value.set(camera.projectionMatrix.elements[0]*.5,camera.projectionMatrix.elements[5]*.5);u.invView.value.copy(camera.matrixWorld);u.cameraWorld.value.setFromMatrixPosition(camera.matrixWorld);u.lightDir.value.copy(sun.position).sub(sun.target.position).normalize();
    u.tShadow.value=sun.shadow.map?.texture||target.texture;u.shadowEnabled.value=sun.shadow.map?1:0;u.shadowMatrix.value.copy(sun.shadow.matrix);u.fogColor.value.copy(scene.fog.color);u.time.value=t;
    u.biome.value=biome==='snow'?2:biome==='river'?1:0;u.mistColor.value.setHex(biome==='snow'?0xffc59c:0xffb96e);u.fogStrength.value=biome==='snow'?.008:biome==='river'?.010:.012;
    quad.material=pass;renderer.setRenderTarget(effectsTarget);renderer.render(screen,postCamera);renderer.setRenderTarget(null);
    quad.material=composite;renderer.render(screen,postCamera);
   }catch(e){renderer.setRenderTarget(null);broken=true;renderer.render(scene,camera);console.warn('Cinematic effects unavailable',e?.message||String(e));}
  };
  return {render,dispose(){target.dispose();effectsTarget.dispose();depth.dispose();pass.dispose();composite.dispose();geometry.dispose();}};
 }catch(e){target?.dispose();effectsTarget?.dispose();pass?.dispose();composite?.dispose();geometry?.dispose();return {render(){renderer.render(scene,camera)},dispose(){}};}
}
