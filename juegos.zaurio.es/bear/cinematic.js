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
 const size=new THREE.Vector2();let target,effectsTarget,softTarget,pass,softPass,composite,screen,quad,geometry;let lastWidth=0,lastHeight=0,broken=false;
 const quality=mobile?12:19,aoSamples=mobile?6:10,effectScale=mobile?.48:.61;
 try{
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const depth=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);depth.minFilter=depth.magFilter=THREE.NearestFilter;
  target=new THREE.WebGLRenderTarget(1,1,{depthTexture:depth,depthBuffer:true,stencilBuffer:false,type:hdr?THREE.HalfFloatType:THREE.UnsignedByteType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  effectsTarget=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false,type:THREE.UnsignedByteType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  softTarget=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false,type:THREE.UnsignedByteType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  screen=new THREE.Scene();const postCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  geometry=new THREE.PlaneGeometry(2,2);
  pass=new THREE.ShaderMaterial({name:'BearCinematicAtmosphereScaled',depthTest:false,depthWrite:false,toneMapped:false,uniforms:{
   tDepth:{value:depth},tShadow:{value:null},shadowEnabled:{value:0},shadowMatrix:{value:new THREE.Matrix4()},shadowTexel:{value:new THREE.Vector2(1/1024,1/1024)},invProjection:{value:new THREE.Matrix4()},invView:{value:new THREE.Matrix4()},cameraWorld:{value:new THREE.Vector3()},lightDir:{value:new THREE.Vector3()},mistColor:{value:new THREE.Color(0xffddb4)},fogColor:{value:new THREE.Color(0x91a6a0)},fogStrength:{value:.018},pixel:{value:new THREE.Vector2(1,1)},projectionScale:{value:new THREE.Vector2(1,1)},biome:{value:0},time:{value:0},exposureBias:{value:1}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
    varying vec2 vUv;uniform sampler2D tDepth;uniform sampler2D tShadow;uniform float shadowEnabled;
    uniform mat4 shadowMatrix, invProjection, invView;uniform vec3 cameraWorld,lightDir,mistColor,fogColor;uniform float fogStrength,biome,time,exposureBias;uniform vec2 pixel,projectionScale,shadowTexel;
    #include <common>
    #include <packing>
    vec3 worldAt(vec2 uv,float depth){vec4 q=invProjection*vec4(uv*2.-1.,depth*2.-1.,1.);q/=q.w;return (invView*q).xyz;}
    vec2 sunVisibility(vec3 p,float jitter,bool beamSample){
      vec4 q=shadowMatrix*vec4(p,1.);vec3 uv=q.xyz/q.w;
      // Do not invent sunlight beyond the real shadow camera. Feather its
      // border to zero so the streaming shadow extent never creates a stripe.
      vec3 edge=min(uv,vec3(1.)-uv);
      if(min(edge.x,min(edge.y,edge.z))<=0.)return vec2(0.);
      float coverage=smoothstep(.0,.065,min(edge.x,edge.y))*smoothstep(.0,.025,edge.z);
      float a=6.2831853*jitter;
      vec2 lookup=uv.xy+vec2(cos(a),sin(a))*shadowTexel*.70;
      float d=unpackRGBAToDepth(texture2D(tShadow,lookup));
      float lit=smoothstep(uv.z-.00115,uv.z+.00045,d);
      float edgeLight=0.;
      if(beamSample){
       // A broad comparison across the actual light-space occluders picks out
       // the illuminated gaps bordering canopy shadows instead of brightening
       // every clear-air ray equally. Alternating sample sides avoids extra passes.
       vec2 beside=lookup+vec2(jitter<.5?-.023:.023,(jitter-.5)*.009);
       float other=unpackRGBAToDepth(texture2D(tShadow,clamp(beside,.001,.999)));
       edgeLight=lit*(1.-smoothstep(uv.z-.00115,uv.z+.00045,other));
      }
      return vec2(lit,edgeLight)*coverage;
    }
    void main(){
     float depth=texture2D(tDepth,vUv).x;
     vec3 endPoint=worldAt(vUv,min(depth,.99999));vec3 dir=normalize(endPoint-cameraWorld);
     float distanceToSurface=min(length(endPoint-cameraWorld),38.);
     // Single-scattering volume: forward scattering towards the real sun,
     // exponential height haze, and Beer-Lambert extinction along the ray.
     // A modest side/back contribution keeps the shafts readable in the lobby.
     float g=.58;float mu=clamp(dot(dir,lightDir),-1.,1.);
     float hg=(1.-g*g)/pow(max(.12,1.+g*g-2.*g*mu),1.5);
     float phase=clamp(.17+.37*hg,.22,1.55);
     float transmittance=1.;float scattering=0.;float edgeScatter=0.;
     // Stable interleaved ray positions (not flickering frame-to-frame).
     float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
     // The ray samples have identical centres in neighbouring pixels:
     // scattering remains smooth instead of a visible low-resolution stipple.
     float jitter=.50;
     for(int i=0;i<${quality};i++){
      float r0=float(i)/${quality.toFixed(1)},r1=float(i+1)/${quality.toFixed(1)};
      float t0=distanceToSurface*pow(r0,1.20),t1=distanceToSurface*pow(r1,1.20);
      float segment=t1-t0;
      vec3 p=cameraWorld+dir*mix(t0,t1,jitter);
      float heightFog=exp(-max(.0,p.y-.20)*.090);
      float volume=.84+.16*sin(p.z*.17+p.x*.18)*sin(p.x*.25-p.z*.14);
      float density=fogStrength*heightFog*volume;
      float attenuation=exp(-density*segment);
      vec2 visibility=shadowEnabled>.5?sunVisibility(p,fract(float(i)*.61803399),mod(float(i),2.)<.5):vec2(0.);
      float amount=transmittance*(1.-attenuation);
      scattering+=amount*visibility.x;edgeScatter+=amount*visibility.y*2.;
      transmittance*=attenuation;
     }
     // The scene already contains its biome fog: do not wash out the terrain.
     // Only illuminated air contributes to the visible golden shafts.
     // Existing scene fog already handles aerial perspective; never double it in post.
     // The broad atmosphere is subdued; light shafts that physically skirt
     // tree shadows retain their full strength and warm contrast.
     float farFade=1.-.83*smoothstep(18.,38.,distanceToSurface);
     // No general golden mist. Retain the sunlit gaps adjacent to actual canopy
     // shadow, at low density, and never paint them over the sky.
     float rayAmount=clamp((scattering*.035+min(scattering*.92,edgeScatter*2.7))*phase*farFade*(depth>.99999?0.:1.),0.,.14);
     float ao=0.;float contact=0.;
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
        // Boost contact at the actual low trail/rock receivers, not the bear's
        // concave dorsal coat or upper canopies (retain their original AO).
        float ground=smoothstep(.35,.82,N.y)*(1.-smoothstep(.62,1.35,endPoint.y));
        float radius=.84;vec2 radUV=clamp(projectionScale*radius/max(z,2.),pixel*2.,vec2(.042));float occ=0.;float raisedBlocker=0.;float sunContact=0.;
        for(int j=0;j<${aoSamples};j++){
         float a=6.2831853*(float(j)+grain*.45)/${aoSamples.toFixed(1)};
         float ring=mix(.40,1.,mod(float(j),2.));vec2 uv=clamp(vUv+vec2(cos(a),sin(a))*radUV*ring,.001,.999);
         float sampleDepth=texture2D(tDepth,uv).x;if(sampleDepth<.99999){vec3 delta=worldAt(uv,sampleDepth)-endPoint;float dist=length(delta);
          if(dist>.035&&dist<radius*1.40){float above=dot(N,delta);
           // Raised geometry (rock, root, trunk) earns extra occlusion; shallow
           // path relief and texture variation do not darken the entire road.
           float nearWeight=1.;
           if(ground>.02&&above>.08){
            float raised=smoothstep(.08,.27,above)*(1.-smoothstep(radius*.65,radius*1.4,dist));
            raisedBlocker=max(raisedBlocker,raised);
            nearWeight+=.65*ground*raised*(1.-smoothstep(.20,.70,dist));
            // Directional contact estimate from this *same* real depth sample.
            // No extra screen-space ray loop/texture lookup on phones.
            float towardsSun=dot(delta,lightDir)/max(.1,dist);
            sunContact=max(sunContact,raised*smoothstep(.40,.86,towardsSun)*(1.-smoothstep(.22,1.,dist)));
           }
           occ+=max(0.,above-.025)/max(.1,dist)*(1.-smoothstep(radius*.35,radius*1.4,dist))*nearWeight;}
         }
        }
        // Horizontal ground receives deeper, tightly localized contact occlusion;
        // bear fur and vertical foliage retain a gentler ambient response.
        ao=clamp(occ/${aoSamples.toFixed(1)}*mix(2.7,3.8,ground*raisedBlocker),0.,mix(.39,.48,ground*raisedBlocker))*max(0.,1.-z/30.);
        // The real sun shadow map remains the primary cast shadow. This
        // near-field directional contribution adds only contact detail lost
        // to its finite texel size, using no depth samples beyond the SSAO.
        if(shadowEnabled>.5)contact=.28*sunContact*ground*smoothstep(.03,.32,dot(N,lightDir))*(1.-smoothstep(10.,19.,z));
       }
      }
     }
     gl_FragColor=vec4(clamp(ao,0.,1.),clamp(rayAmount,0.,1.),clamp(contact,0.,1.),1.);
    }`});
  // Smooth the volumetric channel at its own reduced resolution, preserving
  // near-field AO and silhouettes. Depth-aware taps prevent the bear/tree
  // edges from acquiring halos, unlike an unoccluded screen overlay.
  softPass=new THREE.ShaderMaterial({name:'BearSoftSunShafts',depthTest:false,depthWrite:false,toneMapped:false,uniforms:{
   tEffects:{value:effectsTarget.texture},tDepth:{value:depth},effectPixel:{value:new THREE.Vector2(1,1)},cameraNear:{value:camera.near},cameraFar:{value:camera.far}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
   fragmentShader:`
    varying vec2 vUv;uniform sampler2D tEffects,tDepth;uniform vec2 effectPixel;uniform float cameraNear,cameraFar;
    #include <packing>
    float viewDepth(vec2 uv){return -perspectiveDepthToViewZ(texture2D(tDepth,clamp(uv,.001,.999)).x,cameraNear,cameraFar);}
    void addRay(vec2 offset,float z,inout float sum,inout float weights){
     vec2 uv=clamp(vUv+offset*effectPixel,.001,.999);float diff=(viewDepth(uv)-z)/max(.18,z*.04);
     float w=.24/(1.+diff*diff*3.);sum+=texture2D(tEffects,uv).g*w;weights+=w;
    }
    void main(){
     vec3 e=texture2D(tEffects,vUv).rgb;float sum=e.g*.45;float weights=.45;float z=viewDepth(vUv);
     addRay(vec2(2.,0.),z,sum,weights);addRay(vec2(-2.,0.),z,sum,weights);
     addRay(vec2(0.,2.),z,sum,weights);addRay(vec2(0.,-2.),z,sum,weights);
     gl_FragColor=vec4(e.r,sum/max(weights,.001),e.b,1.);
    }`});
  // Composite full-resolution scene colour; use reconstructed view depth when
  // upsampling the expensive AO/volumetric buffer so paws and silhouettes remain crisp.
  composite=new THREE.ShaderMaterial({name:'BearCinematicComposite',depthTest:false,depthWrite:false,uniforms:{
   tColor:{value:target.texture},tDepth:{value:depth},tEffects:{value:softTarget.texture},effectsSize:{value:new THREE.Vector2(1,1)},cameraNear:{value:camera.near},cameraFar:{value:camera.far},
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
      vec3 color=texture2D(tColor,vUv).rgb;float rawDepth=texture2D(tDepth,vUv).x;float z=-perspectiveDepthToViewZ(rawDepth,cameraNear,cameraFar);
      vec2 coord=vUv*effectsSize-.5,cell=floor(coord),f=fract(coord);vec3 sum=vec3(0.);float weights=0.;
      addSample(cell,(1.-f.x)*(1.-f.y),z,sum,weights);
      addSample(cell+vec2(1.,0.),f.x*(1.-f.y),z,sum,weights);
      addSample(cell+vec2(0.,1.),(1.-f.x)*f.y,z,sum,weights);
      addSample(cell+vec2(1.,1.),f.x*f.y,z,sum,weights);
      vec3 e=rawDepth>.99999?vec3(0.):weights>.00005?sum/weights:texture2D(tEffects,vUv).rgb;
      color=(color*(1.-e.b)+mistColor*e.g)*(1.-e.r);
      // A restrained scene-linear grade before the filmic shoulder: neutral
      // whites, subtly cooler shadow colour, deep but readable blacks and
      // natural saturation. The key light itself still supplies warm sunset.
      float lum=dot(color,vec3(.2126,.7152,.0722));
      float highlights=smoothstep(.22,1.4,lum);
      vec3 balance=biome==2.?mix(vec3(.935,1.013,1.065),vec3(.985,1.0,1.022),highlights):
       mix(vec3(.945,1.023,1.086),vec3(.975,1.003,1.030),highlights);
      vec3 grade=color*balance;
      float y=dot(grade,vec3(.2126,.7152,.0722));
      float saturation=biome==2.?mix(1.03,1.0,highlights):mix(1.11,1.035,highlights);
      grade=max(vec3(0.),mix(vec3(y),grade,saturation));
      // Retain the toe and shoulder of ACES while adding only a mild mid-tone
      // contrast curve; no extra bleach, colour split or crushed shadows.
      grade*=mix(.94,1.045,smoothstep(.045,.65,y));
      vec2 centered=(vUv-.5)*vec2(1.,.80);
      float vignette=1.-.055*smoothstep(.30,.82,length(centered));
      gl_FragColor=vec4(max(vec3(0.),grade*vignette*exposureBias),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  quad=new THREE.Mesh(geometry,pass);quad.frustumCulled=false;screen.add(quad);
  const render=(biome,t)=>{
   if(broken){renderer.render(scene,camera);return;}
   renderer.getDrawingBufferSize(size);const w=Math.max(1,size.x|0),h=Math.max(1,size.y|0);
   if(w!==lastWidth||h!==lastHeight){target.setSize(w,h);const ew=Math.max(1,Math.round(w*effectScale)),eh=Math.max(1,Math.round(h*effectScale));effectsTarget.setSize(ew,eh);softTarget.setSize(ew,eh);softPass.uniforms.effectPixel.value.set(1/ew,1/eh);composite.uniforms.effectsSize.value.set(ew,eh);lastWidth=w;lastHeight=h;pass.uniforms.pixel.value.set(1/w,1/h);}
   try{
    renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);
    const u=pass.uniforms;u.invProjection.value.copy(camera.projectionMatrixInverse);u.projectionScale.value.set(camera.projectionMatrix.elements[0]*.5,camera.projectionMatrix.elements[5]*.5);u.invView.value.copy(camera.matrixWorld);u.cameraWorld.value.setFromMatrixPosition(camera.matrixWorld);u.lightDir.value.copy(sun.position).sub(sun.target.position).normalize();
    u.tShadow.value=sun.shadow.map?.texture||target.texture;u.shadowEnabled.value=sun.castShadow&&sun.shadow.map?1:0;u.shadowMatrix.value.copy(sun.shadow.matrix);u.shadowTexel.value.set(1/Math.max(1,sun.shadow.mapSize.x),1/Math.max(1,sun.shadow.mapSize.y));u.fogColor.value.copy(scene.fog.color);u.time.value=t;
    u.biome.value=biome==='snow'?2:biome==='river'?1:0;u.mistColor.value.setHex(biome==='snow'?0xffe2c5:0xffd0a1);u.fogStrength.value=biome==='snow'?.0045:biome==='river'?.0058:.0065;
    quad.material=pass;renderer.setRenderTarget(effectsTarget);renderer.render(screen,postCamera);
    quad.material=softPass;renderer.setRenderTarget(softTarget);renderer.render(screen,postCamera);renderer.setRenderTarget(null);
    quad.material=composite;renderer.render(screen,postCamera);
   }catch(e){renderer.setRenderTarget(null);broken=true;renderer.render(scene,camera);console.warn('Cinematic effects unavailable',e?.message||String(e));}
  };
  return {render,dispose(){target.dispose();effectsTarget.dispose();softTarget.dispose();depth.dispose();pass.dispose();softPass.dispose();composite.dispose();geometry.dispose();}};
 }catch(e){target?.dispose();effectsTarget?.dispose();softTarget?.dispose();pass?.dispose();softPass?.dispose();composite?.dispose();geometry?.dispose();return {render(){renderer.render(scene,camera)},dispose(){}};}
}
