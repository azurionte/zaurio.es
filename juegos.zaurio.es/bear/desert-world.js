import * as THREE from 'three';
const TAU=Math.PI*2;
const rand=n=>{let x=Math.imul(n|0,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296};
// One shared ribbed saguaro mesh and a second tiny spine mesh; both are
// batched with the existing chunk renderer rather than cloned per individual rib.
function saguaroGeometry(){
 const vertices=[],colors=[],indices=[],spines=[];
 const dark=new THREE.Color(0x397541),light=new THREE.Color(0x79aa5b);
 const tube=(points,radii,ribs,seed)=>{
  const curve=new THREE.CatmullRomCurve3(points.map(([x,y])=>new THREE.Vector3(x,y,0)));
  const steps=points.length*5,segments=ribs*4,base=vertices.length/3;
  for(let i=0;i<=steps;i++){
   const t=i/steps,p=curve.getPoint(t),d=curve.getTangent(t).normalize(),n=new THREE.Vector3(d.y,-d.x,0);
   const v=t*(radii.length-1),k=Math.min(radii.length-2,Math.floor(v)),r=THREE.MathUtils.lerp(radii[k],radii[k+1],v-k);
   for(let j=0;j<=segments;j++){
    const a=TAU*j/segments,ridge=.5+.5*Math.cos(a*ribs),rad=r*(.84+.16*ridge),dx=n.x*Math.cos(a),dy=n.y*Math.cos(a),dz=Math.sin(a);
    vertices.push(p.x+dx*rad,p.y+dy*rad,p.z+dz*rad);
    const c=dark.clone().lerp(light,.25+.60*ridge);colors.push(c.r,c.g,c.b);
    if(i<steps&&j<segments){const q=base+i*(segments+1)+j,next=q+segments+1;indices.push(q,next,q+1,q+1,next,next+1);}
    if(i>1&&i<steps-1&&i%3===0&&j%4===0){
     const x=p.x+dx*rad,y=p.y+dy*rad,z=p.z+dz*rad,l=.035+.018*rand(seed+i*53+j);
     // Three slender needle tips per areole, no thousands of objects.
     for(const side of [-1,0,1]){
      const tangent=new THREE.Vector3(-n.x*Math.sin(a),-n.y*Math.sin(a),Math.cos(a));
      spines.push(x+tangent.x*.006,y+tangent.y*.006,z+tangent.z*.006,x-tangent.x*.006,y-tangent.y*.006,z-tangent.z*.006,
       x+dx*l+tangent.x*side*.015,y+dy*l+.008*side+tangent.y*side*.015,z+dz*l+tangent.z*side*.015);
     }
    }
   }
  }
 };
 tube([[0,.015],[-.025,.56],[.01,1.30],[.03,1.72],[.03,1.83]],[.17,.23,.22,.15,.008],11,13);
 tube([[-.10,.64],[-.40,.70],[-.59,.94],[-.60,1.27],[-.58,1.37]],[.13,.14,.12,.105,.006],8,41);
 tube([[.09,.92],[.39,.95],[.61,1.15],[.65,1.52],[.65,1.64]],[.12,.145,.12,.105,.005],8,73);
 const body=new THREE.BufferGeometry();body.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));body.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));body.setIndex(indices);body.computeVertexNormals();
 const sp=new THREE.BufferGeometry();sp.setAttribute('position',new THREE.Float32BufferAttribute(spines,3));sp.computeVertexNormals();
 return [body,sp];
}
function scrubGeometry(){
 const p=[],indices=[];
 for(let i=0;i<9;i++){
  const angle=i*2.3999,rad=.20+.38*rand(i*19+5),height=.26+.38*rand(i*31+2),tip=[Math.cos(angle)*rad,height,Math.sin(angle)*rad],start=p.length/3;
  const width=.016+.017*rand(i*41);p.push(-Math.sin(angle)*width,0,Math.cos(angle)*width,Math.sin(angle)*width,0,-Math.cos(angle)*width,...tip);
  indices.push(start,start+1,start+2);
  // A forked dry silhouette around the end of each stalk.
  for(const a of [-.54,.55]){const k=p.length/3,x=tip[0]*.63,z=tip[2]*.63,y=tip[1]*.58; p.push(x-width*.35,y,z,x+width*.35,y,z, x+Math.cos(angle+a)*.17, y+.14,z+Math.sin(angle+a)*.17);indices.push(k,k+1,k+2);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
export function createDesertKit(material){
 const [body,spines]=saguaroGeometry(),scrub=scrubGeometry(),rock=new THREE.IcosahedronGeometry(1,1);
 const g=rock.attributes.position;for(let i=0;i<g.count;i++)g.setXYZ(i,g.getX(i)*(1+.12*Math.sin(g.getY(i)*8)),g.getY(i)*(.88+.12*Math.cos(g.getZ(i)*9)),g.getZ(i));rock.computeVertexNormals();
 const cactusMat=material(0xffffff,{vertexColors:true,roughness:.89}),spineMat=material(0xe4c28a,{roughness:1,side:THREE.DoubleSide}),scrubMat=material(0xa58f51,{roughness:1,side:THREE.DoubleSide}),rockMat=material(0xb87547,{roughness:.94});
 function add(parent,geo,mat,x,y,z,sx,sy,sz,a,shadow=false){const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.rotation.y=a;o.castShadow=shadow;o.receiveShadow=true;parent.add(o);return o;}
 function cactus(parent,x,y,z,scale=1,a=0,detail=true,shadow=true){
  // Hazard footprint is about 1.5m wide; visually stays within its 2.5m lane.
  add(parent,body,cactusMat,x,y,z,scale,scale,scale,a,shadow);
  if(detail)add(parent,spines,spineMat,x,y,z,scale,scale,scale,a,false);
 }
 function decorate(parent,{index,seed,near,mobile,height,openAt}){
  for(const side of [-1,1]){
   const count=near?(mobile?3:5):2;
   for(let i=0;i<count;i++){
    const n=seed+index*3097+side*997+i*271,scale=.65+1.5*rand(n+13),x=side*(4.9+rand(n+1)*11.5),z=rand(n+8)*10;
    if(!openAt(x,z))cactus(parent,x,height(x,z),z,scale,(rand(n+4)-.5)*Math.PI*1.6,near&&(!mobile||i<2),near&&i<2);
   }
   for(let i=0;i<(near?(mobile?9:15):4);i++){
    const n=seed+index*8191+side*761+i*139,x=side*(3.92+rand(n+2)*13.4),z=rand(n+6)*10;
    if(openAt(x,z))continue;
    const h=height(x,z),s=.35+rand(n+7)*.7;
    if(i%3===0)add(parent,rock,rockMat,x,h+s*.10,z,s*.9,s*.35,s*.65,rand(n+4)*TAU,near&&i<4);
    else add(parent,scrub,scrubMat,x,h-.025,z,s,s,s,rand(n+3)*TAU,false);
   }
  }
 }
 return {cactus,decorate,dispose(){body.dispose();spines.dispose();scrub.dispose();rock.dispose();}};
}
