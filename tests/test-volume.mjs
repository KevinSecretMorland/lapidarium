import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {generate} from '../src/geometry.js';import {erodeVolume,surfaceIndex} from '../src/volume-erosion.js';
const sandbox={};vm.runInNewContext(fs.readFileSync(new URL('../vendor/delaunator.js',import.meta.url),'utf8'),sandbox);
const c={width:80,height:60,thickness:14,resolution:24,erosion:1.5,rough:.3,seed:42,depth:1,irregular:3,irregularZ:.5,microZ:.1,voxelResolution:48,roundness:.5,pitCount:8,pitSize:4,pitStrength:1.5,projectionLimit:8};
const reference=generate({...c,erosion:0},[[[.5,0],[.5,1]]],()=>0,sandbox.Delaunator);
const zero=await erodeVolume(reference,{...c,erosion:0});assert.equal(zero.erosionQuality.all.psnrDb,Infinity);assert.equal(zero.volume.counts.projected,0);assert.equal(zero.volume.counts.virtual,0);assert.deepEqual(zero.fragments[0].positions,reference.fragments[0].positions);
const result=await erodeVolume(reference,c);
function volume(f){let sum=0;const p=f.positions;for(let i=0;i<f.indices.length;i+=3){const a=f.indices[i]*3,b=f.indices[i+1]*3,d=f.indices[i+2]*3;sum+=p[a]*(p[b+1]*p[d+2]-p[b+2]*p[d+1])+p[a+1]*(p[b+2]*p[d]-p[b]*p[d+2])+p[a+2]*(p[b]*p[d+1]-p[b+1]*p[d]);}return Math.abs(sum/6);}
for(const f of result.fragments){assert(f.indices.length>0);assert(volume(f)<volume(reference.fragments[f.id]));const edges=new Map();for(let i=0;i<f.indices.length;i+=3)for(let j=0;j<3;j++){const a=f.indices[i+j],b=f.indices[i+(j+1)%3];assert(a<f.positions.length/3);const key=[Math.min(a,b),Math.max(a,b)].join(':');edges.set(key,(edges.get(key)||0)+1);}assert([...edges.values()].every(n=>n===2),'Reconstructed mesh must be watertight');assert([...f.positions].every(Number.isFinite));}
assert(result.volume.counts.projected>0);assert.equal(result.matches.length,reference.matches.length);
for(const m of result.matches)for(const [f,t]of [[result.fragments[m.a],m.trackingA],[result.fragments[m.b],m.trackingB]]){if(t.status==='virtual')continue;assert(t.triangle!==null);assert(Math.abs(t.barycentric.reduce((a,b)=>a+b,0)-1)<1e-6);for(let k=0;k<3;k++){const p=t.barycentric.reduce((sum,w,j)=>sum+w*f.positions[f.indices[t.triangle*3+j]*3+k],0);assert(Math.abs(p-t.position[k])<1e-5);}assert(t.distance<=c.projectionLimit);}
const lost=await erodeVolume(reference,{...c,erosion:40});assert(lost.fragments.every(f=>f.positions.length===0));assert(lost.volume.counts.virtual>0);assert(lost.matches.every(m=>m.distance===null));assert.equal(lost.erosionQuality.all.psnrDb,null);
const repeat=await erodeVolume(reference,c);assert.deepEqual(repeat.fragments[0].positions,result.fragments[0].positions);
const noPits=await erodeVolume(reference,{...c,pitCount:0});assert(volume(result.fragments[0])<volume(noPits.fragments[0]));
console.log('Volume loss, watertight surfaces, exact zero erosion, barycentric projections, lost fragments, determinism and pit subtraction passed.');
console.log(result.volume);
