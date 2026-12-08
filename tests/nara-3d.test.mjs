import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildNara } from '../scripts/build-nara-3d.mjs';

function validateNara(bytes, assert) {
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  assert(d.getUint32(0,true)===0x46546c67&&d.getUint32(4,true)===2&&d.getUint32(8,true)===bytes.length,"header");
  assert(bytes.length<160000,"size budget");
  const j=d.getUint32(12,true),binStart=28+j;
  assert(j%4===0&&d.getUint32(16,true)===0x4e4f534a&&d.getUint32(24+j,true)===0x004e4942&&binStart+d.getUint32(20+j,true)===bytes.length,"chunks");
  const g=JSON.parse(String.fromCharCode(...bytes.subarray(20,20+j)));
  assert(g.asset.version==="2.0"&&g.buffers[0].byteLength===bytes.length-binStart,"glTF version and BIN length");
  const names=g.nodes.map(n=>n.name);
  assert(new Set(names).size===names.length,"unique names");
  for(const n of ["NaraRoot","TorsoCoat","Stethoscope","HeadGroup","HairTuft","EarLeft","EarRight","EyeLeft","EyeRight","EyelidLeft","EyelidRight","JawLower","ArmRightGroup","ArmLeftGroup","AurekaTablet","HandRightThumb","HandLeftThumb","NaraID","RSUDEmblem"])assert(names.includes(n),"missing "+n);
  const visited=new Set();function walk(i){assert(!visited.has(i)&&g.nodes[i],"scene tree");visited.add(i);for(const c of g.nodes[i].children??[])walk(c)}walk(g.scenes[g.scene].nodes[0]);assert(visited.size===names.length,"all nodes reachable");
  const count={SCALAR:1,VEC3:3,VEC4:4};
  function read(i){const a=g.accessors[i],v=g.bufferViews[a.bufferView],n=count[a.type],width=a.componentType===5126?4:2;assert(v.byteOffset%4===0&&v.byteOffset+v.byteLength<=g.buffers[0].byteLength&&a.count*n*width<=v.byteLength,"accessor bounds");return Array.from({length:a.count*n},(_,k)=>width===4?d.getFloat32(binStart+v.byteOffset+k*4,true):d.getUint16(binStart+v.byteOffset+k*2,true))}
  g.accessors.forEach((a,i)=>assert(read(i).every(Number.isFinite),"finite values"));
  for(const m of g.meshes){const p=m.primitives[0],pos=read(p.attributes.POSITION),n=read(p.attributes.NORMAL),ix=read(p.indices);assert(n.length===pos.length&&ix.length%3===0&&ix.every(x=>x<pos.length/3),"mesh indices");for(let i=0;i<n.length;i+=3)assert(Math.abs(Math.hypot(...n.slice(i,i+3))-1)<1e-5,"unit normal")}
  const expected={Idle_Breathing:3.2,Greet_Wave:1.6,Thinking_Analyze:2.4,Talking_Explain:1.2,Alert_Warning:1.4,Celebrate_Target:1.8};
  assert(g.animations.length===6&&new Set(g.animations.map(a=>a.name)).size===6,"six clips");
  for(const a of g.animations){assert(a.name in expected,"clip "+a.name);let duration=0;const targets=new Set();for(const c of a.channels){const s=a.samplers[c.sampler],t=read(s.input),v=read(s.output),p=c.target.path,k=c.target.node+":"+p;assert(!targets.has(k)&&g.nodes[c.target.node]&&["rotation","scale","translation"].includes(p),"target");targets.add(k);assert(s.interpolation==="LINEAR"&&t[0]===0&&t.every((x,i)=>i===0||x>t[i-1]),"sampler times");duration=Math.max(duration,t.at(-1));const stride=p==="rotation"?4:3;assert(v.length===t.length*stride,"sample count");if(stride===4)for(let i=0;i<v.length;i+=4)assert(Math.abs(Math.hypot(...v.slice(i,i+4))-1)<1e-5,"quaternion");const rest=g.nodes[c.target.node][p];for(let i=0;i<stride;i++)assert(Math.abs(v[i]-rest[i])<1e-5&&Math.abs(v[v.length-stride+i]-rest[i])<1e-5,"rest endpoint")}
    assert(Math.abs(duration-expected[a.name])<1e-5,"duration "+a.name)}
  return {bytes:bytes.length,nodes:names.length,meshes:g.meshes.length,animations:g.animations.length,triangles:g.nodes.filter(n=>n.mesh!==undefined).reduce((s,n)=>s+g.accessors[g.meshes[n.mesh].primitives[0].indices].count/3,0)};
}

const bytes = readFileSync(new URL('../public/models/nara-mascot.glb', import.meta.url));
test('NARA GLB: valid header, anatomy, meshes, animation tracks and budget', () => {
  validateNara(bytes, assert.ok);
});
test('NARA checked-in asset is deterministic and current', () => {
  assert.deepEqual(bytes, Buffer.from(buildNara()));
});
