import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

export function buildNara() {
  // All geometry is local, reusable, right-handed, Y-up and faces +Z.
  const g={asset:{version:"2.0",generator:"AUREKA NARA procedural generator"},scene:0,scenes:[{nodes:[0]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[],animations:[]};
  const chunks=[]; let offset=0;
  const vec=(a,b)=>a.map((x,i)=>x-b[i]);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const unit=a=>{const l=Math.hypot(...a);return a.map(x=>x/l)};
  const q=(x=0,y=0,z=0)=>{const [a,b,c]=[x,y,z].map(v=>v*Math.PI/360);return [Math.sin(a)*Math.cos(b)*Math.cos(c)+Math.cos(a)*Math.sin(b)*Math.sin(c),Math.cos(a)*Math.sin(b)*Math.cos(c)-Math.sin(a)*Math.cos(b)*Math.sin(c),Math.cos(a)*Math.cos(b)*Math.sin(c)+Math.sin(a)*Math.sin(b)*Math.cos(c),Math.cos(a)*Math.cos(b)*Math.cos(c)-Math.sin(a)*Math.sin(b)*Math.sin(c)]};
  function accessor(values,type,target,bounds=false){
    const a=target===34963?new Uint16Array(values):new Float32Array(values);
    const bytes=new Uint8Array(a.buffer);const pad=(4-bytes.length%4)%4;
    const view={buffer:0,byteOffset:offset,byteLength:bytes.length};if(target)view.target=target;
    const vi=g.bufferViews.push(view)-1;chunks.push(bytes,new Uint8Array(pad));offset+=bytes.length+pad;
    const n={SCALAR:1,VEC3:3,VEC4:4}[type], acc={bufferView:vi,componentType:target===34963?5123:5126,count:a.length/n,type};
    if(bounds){acc.min=Array(n).fill(Infinity);acc.max=Array(n).fill(-Infinity);a.forEach((v,i)=>{const j=i%n;acc.min[j]=Math.min(acc.min[j],v);acc.max[j]=Math.max(acc.max[j],v)})}
    return g.accessors.push(acc)-1;
  }
  // Analytic normals, outward winding and no zero-area pole triangles.
  function surface(rows,cols,fn){
    const p=[],n=[],ix=[];
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){const [v,w]=fn(i/rows,j/cols);p.push(...v);n.push(...unit(w))}
    const vertex=(i,a)=>a.slice(i*3,i*3+3);
    function tri(a,b,c){const d=cross(vec(vertex(b,p),vertex(a,p)),vec(vertex(c,p),vertex(a,p)));if(Math.hypot(...d)<1e-9)return;if(dot(d,vertex(a,n).map((x,i)=>x+n[b*3+i]+n[c*3+i]))<0)[b,c]=[c,b];ix.push(a,b,c)}
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){const a=i*(cols+1)+j,b=a+cols+1;tri(a,b,a+1);tri(a+1,b,b+1)}
    return {p,n,ix};
  }
  const circle=t=>[Math.cos(t*2*Math.PI),Math.sin(t*2*Math.PI)];
  const sphere=(r=12,c=20)=>surface(r,c,(v,u)=>{const [x,z]=circle(u),a=Math.PI*v,w=[Math.sin(a)*x,Math.cos(a),Math.sin(a)*z];return [w,w]});
  function capsule(){return surface(16,16,(v,u)=>{const [x,z]=circle(u);const a=v<=.5?Math.PI*v:Math.PI*v;const w=[Math.sin(a)*x,Math.cos(a),Math.sin(a)*z];return [[w[0],w[1]+(v<.5?.8:v>.5?-.8:0),w[2]],w]})}
  // Explicit cylinder rings keep the capsule's middle straight and its caps tangent.
  function roundedCapsule(){return surface(17,16,(v,u)=>{const i=Math.round(v*17),top=i<=8, a=(top?i:i-1)*Math.PI/16;const [x,z]=circle(u),w=[Math.sin(a)*x,Math.cos(a),Math.sin(a)*z];return [[w[0],w[1]+(top?.8:-.8),w[2]],w]})}
  function taperedTuft(){return surface(12,14,(v,u)=>{const [x,z]=circle(u);const a=Math.PI*v,r=Math.sin(a)*(1.15-.65*v),dr=Math.PI*Math.cos(a)*(1.15-.65*v)-.65*Math.sin(a),dy=2;return [[r*x,2*v-1,.28*v*v+r*z],[dy*x,-dr-.56*v*z,dy*z]]})}
  function torus(arc=2*Math.PI){return surface(24,10,(v,u)=>{const a=v*arc+(arc<6?Math.PI:0),b=u*2*Math.PI,ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);return [[(1+.12*cb)*ca,(1+.12*cb)*sa,.12*sb],[ca*cb,sa*cb,sb]]})}
  function beveledBox(){
    const out={p:[],n:[],ix:[]},grid=[-1,-.8,-.65,.65,.8,1];
    for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){
      const face=surface(5,5,(v,u)=>{const raw=[0,0,0];raw[axis]=sign;raw[(axis+1)%3]=grid[Math.round(v*5)];raw[(axis+2)%3]=grid[Math.round(u*5)];const core=raw.map(x=>Math.max(-.8,Math.min(.8,x))),norm=unit(vec(raw,core));return [core.map((x,i)=>x+.2*norm[i]),norm]});
      const base=out.p.length/3;out.p.push(...face.p);out.n.push(...face.n);out.ix.push(...face.ix.map(i=>i+base));
    }return out;
  }
  const geom={sphere:sphere(),small:sphere(8,12),capsule:roundedCapsule(),tuft:taperedTuft(),box:beveledBox(),torus:torus(),tube:torus(Math.PI)};
  const geometries={};for(const [key,v] of Object.entries(geom)){geometries[key]={attributes:{POSITION:accessor(v.p,"VEC3",34962,true),NORMAL:accessor(v.n,"VEC3",34962)},indices:accessor(v.ix,"SCALAR",34963,true)}}
  // glTF baseColorFactor is linear, not sRGB.
  const rgb=h=>h.match(/../g).map(s=>{const c=parseInt(s,16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
  const mats={};
  function mat(name,hex,roughness=.8,metallic=0,emissive){const m={name,pbrMetallicRoughness:{baseColorFactor:[...rgb(hex),1],roughnessFactor:roughness,metallicFactor:metallic}};if(emissive)m.emissiveFactor=rgb(hex).map(x=>x*.6);mats[name]=g.materials.push(m)-1}
  mat("Coat","F8FAFC",.75);mat("Fur","B4532A");mat("ChestFur","A84A24");mat("Skin","E8BE96");mat("Hands","D9A47C");mat("Blush","F4A28C");mat("White","FFFFFF",.35);mat("Iris","3B1D0E",.35);mat("Pupil","0F0A07",.28);mat("Mouth","522617");mat("Lanyard","133C33");mat("Clinical","0F766E",.55);mat("Silver","CBD5E1",.25,.85);mat("EmblemGreen","15803D");mat("Gold","FACC15",.45,.3);mat("Graphite","1E293B");mat("Screen","10B981",.35,0,true);mat("Seam","DCE4E8");
  const meshCache=new Map(),ids={};
  function mesh(shape,material){const key=shape+":"+material;if(!meshCache.has(key))meshCache.set(key,g.meshes.push({name:key,primitives:[{...geometries[shape],material:mats[material]}]})-1);return meshCache.get(key)}
  function node(name,parent,t=[0,0,0],r=[0,0,0],s=[1,1,1],shape,material){if(name in ids)throw Error("Duplicate "+name);const n={name,translation:t,rotation:q(...r),scale:s};if(shape)n.mesh=mesh(shape,material);const i=g.nodes.push(n)-1;ids[name]=i;if(parent!==null)(g.nodes[ids[parent]].children??=[]).push(i);return name}
  const group=(name,p,t,r)=>node(name,p,t,r);
  const part=(name,p,shape,m,t,s,r=[0,0,0])=>node(name,p,t,r,s,shape,m);
  const ball=(name,p,m,t,s,r)=>part(name,p,"sphere",m,t,s,r);
  const small=(name,p,m,t,s,r)=>part(name,p,"small",m,t,s,r);
  const box=(name,p,m,t,s,r)=>part(name,p,"box",m,t,s,r);
  function stroke(name,p,m,a,b,width,depth=.025){const dx=b[0]-a[0],dy=b[1]-a[1];return box(name,p,m,[(a[0]+b[0])/2,(a[1]+b[1])/2,a[2]], [width,Math.hypot(dx,dy)/2,depth],[0,0,-Math.atan2(dx,dy)*180/Math.PI])}
  group("NaraRoot",null);
  group("TorsoCoat","NaraRoot",[0,.79,0]);
  ball("CoatBody","TorsoCoat","Coat",[0,.02,0],[.65,.79,.43]);
  ball("Chest","TorsoCoat","ChestFur",[0,.49,.3],[.27,.36,.14]);
  for(const side of [-1,1]){
    box("Lapel"+side,"TorsoCoat","Coat",[side*.19,.43,.42],[.105,.33,.045],[0,0,-side*27]);
    stroke("Lanyard"+side,"TorsoCoat","Lanyard",[side*.24,.63,.45],[side*.055,.03,.49],.025);
    box("Pocket"+side,"TorsoCoat","Seam",[side*.35,-.12,.37],[.14,.16,.04]);
    box("PocketFace"+side,"TorsoCoat","Coat",[side*.35,-.11,.405],[.125,.14,.025]);
  }
  for(let i=0;i<3;i++)small("Button"+i,"TorsoCoat","Silver",[0,-.17-i*.19,.42-i*.04],[.037,.037,.022]);
  box("BreastPocket","TorsoCoat","Coat",[.36,.22,.375],[.15,.10,.04]);
  small("RSUDEmblem","TorsoCoat","EmblemGreen",[.36,.23,.425],[.085,.085,.018]);
  box("EmblemCrossV","TorsoCoat","Gold",[.36,.23,.445],[.018,.047,.008]);
  box("EmblemCrossH","TorsoCoat","Gold",[.36,.23,.446],[.047,.018,.008]);
  group("NaraID","TorsoCoat",[0,-.03,.49]);
  box("IDCard","NaraID","Coat",[0,0,0],[.19,.105,.027]);
  box("IDStripe","NaraID","EmblemGreen",[0,.07,.03],[.17,.018,.005]);
  const glyphs={N:[[0,0,0,1],[0,1,1,0],[1,0,1,1]],A:[[0,0,.5,1],[.5,1,1,0],[.23,.45,.77,.45]],R:[[0,0,0,1],[0,1,1,1],[1,1,1,.5],[1,.5,0,.5],[0,.5,1,0]]};
  [..."NARA"].forEach((letter,i)=>glyphs[letter].forEach(([a,b,c,d],j)=>stroke("ID"+i+"Stroke"+j,"NaraID","Graphite",[-.145+i*.079+a*.052,-.045+b*.075,.036],[-.145+i*.079+c*.052,-.045+d*.075,.036],.005,.004)));
  group("Stethoscope","TorsoCoat",[0,.66,.37]);
  part("StethTube","Stethoscope","tube","Clinical",[0,-.1,.04],[.34,.42,.25]);
  for(const side of [-1,1]){stroke("StethStem"+side,"Stethoscope","Clinical",[side*.34,-.1,.04],[side*.27,.13,.04],.035);small("Eartip"+side,"Stethoscope","Silver",[side*.27,.14,.04],[.044,.055,.04])}
  stroke("StethTail","Stethoscope","Clinical",[0,-.48,.06],[-.25,-.65,.08],.025);
  small("Diaphragm","Stethoscope","Silver",[-.25,-.66,.095],[.095,.095,.035]);
  small("DiaphragmInset","Stethoscope","Clinical",[-.25,-.66,.124],[.064,.064,.016]);
  // Orangutan proportions: wide cheek ruff, short legs and long arms.
  for(const side of [-1,1]){ball("Leg"+side,"NaraRoot","Fur",[side*.28,.18,0],[.22,.3,.22]);ball("Foot"+side,"NaraRoot","Hands",[side*.28,.09,.18],[.24,.13,.32])}
  group("HeadGroup","NaraRoot",[0,1.43,0]);
  ball("HeadFur","HeadGroup","Fur",[0,.61,0],[.83,.78,.66]);
  for(const side of [-1,1]){
    ball("CheekRuff"+side,"HeadGroup","Fur",[side*.61,.37,.12],[.32,.45,.37],[0,0,side*15]);
    for(let j=0;j<2;j++)part("CheekTuft"+side+"_"+j,"HeadGroup","tuft","Fur",[side*(.73-j*.06),.19-j*.08,.13],[.14,.26,.16],[0,0,side*150]);
    const ear=side<0?"EarRight":"EarLeft";group(ear,"HeadGroup",[side*.76,.65,0]);
    ball(ear+"Outer",ear,"Fur",[side*.055,0,0],[.22,.26,.16]);
    ball(ear+"Inner",ear,"Hands",[side*.055,0,.115],[.14,.18,.065]);
    ball("EyeMask"+side,"HeadGroup","Skin",[side*.30,.66,.48],[.37,.35,.22],[0,0,side*12]);
    small("Blush"+side,"HeadGroup","Blush",[side*.49,.41,.62],[.13,.075,.035]);
    const eye=side<0?"EyeRight":"EyeLeft";group(eye,"HeadGroup",[side*.29,.72,.63]);
    ball(eye+"Sclera",eye,"White",[0,0,0],[.205,.235,.12]);
    small(eye+"Iris",eye,"Iris",[-side*.013,-.012,.10],[.121,.142,.055]);
    small(eye+"Pupil",eye,"Pupil",[-side*.013,-.012,.145],[.069,.09,.028]);
    small(eye+"Glint",eye,"White",[-.04,.045,.169],[.032,.035,.014]);
    const lid=side<0?"EyelidRight":"EyelidLeft";
    group(lid,eye,[0,.22,.045]);g.nodes[ids[lid]].scale=[1,.025,1];
    ball(lid+"Surface",lid,"Skin",[0,-.22,0],[.21,.235,.145]);
    part("Brow"+side,"HeadGroup","capsule","ChestFur",[side*.29,.99,.57],[.035,.095,.034],[0,0,side*72]);
  }
  ball("Muzzle","HeadGroup","Skin",[0,.31,.56],[.36,.29,.24]);
  ball("Nose","HeadGroup","Hands",[0,.44,.765],[.145,.083,.059]);
  for(const side of [-1,1])small("Nostril"+side,"HeadGroup","Mouth",[side*.056,.43,.815],[.035,.021,.012]);
  ball("SmileInterior","HeadGroup","Mouth",[0,.23,.737],[.24,.085,.065]);
  for(const side of [-1,1])small("SmileCorner"+side,"HeadGroup","Mouth",[side*.203,.265,.727],[.055,.035,.023],[0,0,side*25]);
  group("JawLower","HeadGroup",[0,.25,.48]);
  ball("LowerLip","JawLower","Hands",[0,-.095,.25],[.23,.095,.075]);
  ball("Chin","JawLower","Skin",[0,-.15,.15],[.26,.14,.13]);
  group("HairTuft","HeadGroup",[0,1.28,0]);
  for(let i=0;i<3;i++)part("HairTuft"+i,"HairTuft","tuft","Fur",[(i-1)*.20,.13+(i===1?.06:0),.05],[.14,.35,.13],[0,0,-(i-1)*23]);
  for(const side of [-1,1]){
    const arm=side<0?"ArmRightGroup":"ArmLeftGroup",elbow=side<0?"ElbowRight":"ElbowLeft",hand=side<0?"HandRight":"HandLeft";
    group(arm,"NaraRoot",[side*.59,1.20,0],[0,0,side*14]);
    part(arm+"Sleeve",arm,"capsule","Coat",[0,-.28,0],[.18,.22,.18]);
    group(elbow,arm,[0,-.58,0],[side<0?-8:-54,0,side<0?0:-16]);
    part(elbow+"Sleeve",elbow,"capsule","Coat",[0,-.20,0],[.15,.17,.15]);
    group(hand,elbow,[0,-.51,.015]);
    ball(hand+"Palm",hand,"Hands",[0,-.065,0],[.15,.18,.095]);
    for(let j=0;j<4;j++)part(hand+"Finger"+j,hand,"capsule","Hands",[(j-1.5)*.065,-.23+(j===0||j===3?.026:0),.009],[.035,.070,.036],[side>0?-35:0,0,(j-1.5)*-5]);
    part(hand+"Thumb",hand,"capsule","Hands",[-side*.145,-.075,.038],[.046,.074,.045],[0,0,-side*40]);
  }
  group("AurekaTablet","HandLeft",[-.06,-.03,.17],[54,0,12]);
  box("TabletBody","AurekaTablet","Graphite",[0,0,0],[.29,.37,.044]);
  box("TabletScreen","AurekaTablet","Screen",[0,0,.043],[.255,.327,.01]);
  for(let i=0;i<3;i++)box("ChartBar"+i,"AurekaTablet","Lanyard",[-.14+i*.11,-.15+i*.035,.057],[.035,.07+i*.035,.006]);
  stroke("TabletCheckShort","AurekaTablet","White",[.035,.13,.057],[.10,.07,.057],.018,.006);
  stroke("TabletCheckLong","AurekaTablet","White",[.10,.07,.057],[.20,.21,.057],.018,.006);
  // Absolute TRS tracks, with rest-pose endpoints for seamless transitions.
  const timeCache=new Map();let clip;
  function animation(name){clip={name,samplers:[],channels:[]};g.animations.push(clip)}
  function track(name,path,times,values){const key=times.join(",");if(!timeCache.has(key))timeCache.set(key,accessor(times,"SCALAR",undefined,true));const a=accessor(values.flat(),path==="rotation"?"VEC4":"VEC3");const sampler=clip.samplers.push({input:timeCache.get(key),output:a,interpolation:"LINEAR"})-1;clip.channels.push({sampler,target:{node:ids[name],path}})}
  const rest=(n,p)=>g.nodes[ids[n]][p];
  function rot(n,t,angles){const base=rest(n,"rotation");function mul(a,b){return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]]}const vs=angles.map(a=>unit(mul(base,q(...a))));for(let i=1;i<vs.length;i++)if(dot(vs[i-1],vs[i])<0)vs[i]=vs[i].map(x=>-x);track(n,"rotation",t,vs)}
  const rise=(n,t,ys)=>track(n,"translation",t,ys.map(y=>rest(n,"translation").map((v,i)=>v+(i===1?y:0))));
  const scale=(n,t,ss)=>track(n,"scale",t,ss.map(s=>Array.isArray(s)?s:[s,s,s]));
  const zero=[0,0,0];
  animation("Idle_Breathing");
  const idle=[0,.8,1.6,2.4,3.2];
  scale("TorsoCoat",idle,[[1,1,1],[1.015,1.025,1.015],[1.026,1.04,1.026],[1.015,1.025,1.015],[1,1,1]]);
  rise("HeadGroup",idle,[0,.018,.035,.018,0]);rot("HairTuft",idle,[zero,[3,0,-3],[-2,0,2],[1,0,-1],zero]);rot("Stethoscope",idle,[zero,[2,0,3],[-2,0,-3],[1,0,1],zero]);
  for(const side of ["Left","Right"]){scale("Eyelid"+side,[0,1.4,1.5,1.6,3.2],[[1,.025,1],[1,.025,1],[1,1,1],[1,.025,1],[1,.025,1]]);rot("Ear"+side,[0,.55,.72,.9,3.2],[zero,[0,0,side==="Left"?6:-6],[0,0,side==="Left"?-3:3],zero,zero])}
  animation("Greet_Wave");const wave=[0,.3,.5,.7,.9,1.1,1.3,1.6];
  rot("ArmRightGroup",wave,[zero,[-15,0,-112],[-12,0,-130],[-25,0,-105],[-12,0,-130],[-25,0,-105],[-15,0,-112],zero]);
  rot("ElbowRight",wave,[zero,[-25,0,-12],[-15,0,-30],[-25,0,-5],[-15,0,-30],[-25,0,-5],[-15,0,-12],zero]);
  rot("HeadGroup",[0,.4,.8,1.2,1.6],[zero,[0,0,-8],[7,0,-8],[-2,0,-5],zero]);rot("JawLower",[0,.3,1.3,1.6],[zero,[9,0,0],[9,0,0],zero]);
  animation("Thinking_Analyze");const think=[0,.5,1.8,2.4];
  rot("HeadGroup",think,[zero,[5,0,12],[7,-5,12],zero]);
  rot("ArmRightGroup",think,[zero,[-22,0,-30],[-22,0,-30],zero]);rot("ElbowRight",think,[zero,[-110,0,65],[-105,0,68],zero]);rot("ArmLeftGroup",think,[zero,[-35,0,-14],[-38,0,-14],zero]);
  animation("Talking_Explain");const talk=[0,.15,.3,.45,.6,.75,.9,1.05,1.2];
  rot("JawLower",talk,[zero,[14,0,0],zero,[10,0,0],zero,[16,0,0],zero,[11,0,0],zero]);
  rot("ArmRightGroup",[0,.3,.6,.9,1.2],[zero,[-18,0,-30],[-10,0,-17],[-23,0,-35],zero]);rot("ArmLeftGroup",[0,.4,.8,1.2],[zero,[-12,0,8],[-18,0,4],zero]);
  animation("Alert_Warning");const alert=[0,.18,.4,.7,1.05,1.4];
  rise("NaraRoot",alert,[0,.14,.045,0,0,0]);rot("HeadGroup",alert,[zero,[-8,0,0],[0,22,0],[0,-18,0],[0,5,0],zero]);
  for(const side of ["Left","Right"]){scale("Eye"+side,alert,[1,1.12,1.12,1.12,1.04,1]);rot("Ear"+side,alert,[zero,[0,0,side==="Left"?-18:18],[0,0,side==="Left"?-18:18],[0,0,side==="Left"?-9:9],zero,zero])}
  animation("Celebrate_Target");const jump=[0,.22,.48,.72,1.02,1.3,1.55,1.8];
  rise("NaraRoot",jump,[0,-.06,.36,.13,0,.22,0,0]);
  for(const [side,sign] of [["Right",-1],["Left",1]])rot("Arm"+side+"Group",jump,[zero,[-12,0,sign*35],[-12,0,sign*135],[-8,0,sign*110],[-8,0,sign*65],[-12,0,sign*130],[-8,0,sign*50],zero]);
  g.buffers.push({byteLength:offset});
  const json=JSON.stringify(g); // ASCII-only labels and numeric JSON.
  const jlen=(json.length+3)&~3,total=12+8+jlen+8+offset;
  if(total>=160000)throw Error("NARA exceeds 160 KB: "+total);
  const bytes=new Uint8Array(total),dv=new DataView(bytes.buffer);
  dv.setUint32(0,0x46546c67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);
  dv.setUint32(12,jlen,true);dv.setUint32(16,0x4e4f534a,true);bytes.fill(32,20,20+jlen);
  for(let i=0;i<json.length;i++)bytes[20+i]=json.charCodeAt(i);
  dv.setUint32(20+jlen,offset,true);dv.setUint32(24+jlen,0x004e4942,true);
  let pos=28+jlen;for(const c of chunks){bytes.set(c,pos);pos+=c.length}
  return bytes;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = fileURLToPath(new URL('../public/models/nara-mascot.glb', import.meta.url));
  const bytes = buildNara();
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, bytes);
  console.log('NARA GLB: ' + bytes.length + ' bytes');
}
