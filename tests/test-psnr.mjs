import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {generate} from '../src/geometry.js';
const sandbox={};vm.runInNewContext(fs.readFileSync(new URL('../vendor/delaunator.js',import.meta.url),'utf8'),sandbox);
const config={width:400,height:280,thickness:28,resolution:30,erosion:0,rough:1.2,seed:42,depth:1.8,irregular:3,irregularZ:20,microZ:4};
for(const cuts of [[],[[[.4,0],[.65,1]]]]){
 const reference=generate(config,cuts,()=>1,sandbox.Delaunator);
 assert.equal(reference.erosionQuality.all.psnrDb,Infinity);
 for(const erosion of [0.1,2,5]){
  const actual=generate({...config,erosion},cuts,()=>1,sandbox.Delaunator);let sum=0,count=0,fractureSum=0,fractureCount=0;
  actual.fragments.forEach((f,j)=>{const r=reference.fragments[j];assert.equal(f.positions.length,r.positions.length);for(let i=0;i<f.positions.length;i+=3){let error=0;for(let k=0;k<3;k++)error+=(f.positions[i+k]-r.positions[i+k])**2;sum+=error;count++;if(f.tags[i/3]){fractureSum+=error;fractureCount++;}}});
  assert(Math.abs(actual.erosionQuality.all.mseMm2-sum/count)<1e-12);
  assert.equal(actual.erosionQuality.fractures.pointCount,fractureCount);
  if(fractureCount)assert(Math.abs(actual.erosionQuality.fractures.mseMm2-fractureSum/fractureCount)<1e-12);
  else assert.equal(actual.erosionQuality.fractures.psnrDb,null);
  assert(Math.abs(actual.erosionQuality.all.psnrDb-10*Math.log10((400**2+280**2+28**2)/(sum/count)))<1e-10);
 }
}
console.log('PSNR verified against separately generated un-eroded geometry, including Z safety clamps, zero erosion and no fractures.');
