import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {generate,noise} from '../src/geometry.js';
const sandbox={};vm.runInNewContext(fs.readFileSync(new URL('../vendor/delaunator.js',import.meta.url),'utf8'),sandbox);const D=sandbox.Delaunator;
let config={width:400,height:280,thickness:28,resolution:70,erosion:0,rough:1.2,seed:42,depth:1.8};
for(const cuts of [[],[[[.4,0],[.65,1]]],[[[.4,0],[.65,1]],[[0,.4],[1,.6]]],[[[0,0],[1,1]],[[0,1],[1,0]],[[.5,0],[.5,1]]]]){
let result=generate(config,cuts,()=>0,D);for(let f of result.fragments){let edges=new Map();for(let i=0;i<f.indices.length;i+=3){let t=f.indices.slice(i,i+3);for(let j=0;j<3;j++){let a=t[j],b=t[(j+1)%3],key=[Math.min(a,b),Math.max(a,b)].join(',');edges.set(key,(edges.get(key)||0)+1);assert(a<f.positions.length/3);}}let bad=[...edges.values()].filter(x=>x!==2);assert.equal(bad.length,0,'Mesh must be closed manifold');assert([...f.positions].every(Number.isFinite));}
assert(result.matches.every(m=>m.distance<.0001));if(cuts.length)assert(result.matches.length>10);console.log(`${cuts.length} cuts: ${result.fragments.length} closed fragments, ${result.matches.length} exact matches`);
let eroded=generate({...config,erosion:2},cuts,()=>0,D);assert.equal(eroded.matches.length,result.matches.length);if(cuts.length)assert(eroded.matches.some(m=>m.distance>.1));}
console.log('Geometry checks passed');
let rng=617;const r=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
for(let trial=0;trial<10;trial++){let cuts=Array.from({length:4},()=>[[r(),r()],[r(),r()]]);let result=generate({...config,resolution:45},cuts,()=>0,D);for(let f of result.fragments){let edges=new Map();for(let i=0;i<f.indices.length;i+=3)for(let j=0;j<3;j++){let a=f.indices[i+j],b=f.indices[i+(j+1)%3],k=[Math.min(a,b),Math.max(a,b)].join(',');edges.set(k,(edges.get(k)||0)+1);}assert([...edges.values()].every(x=>x===2),'random cuts must stay closed');}assert(result.matches.every(m=>m.distance<.0001));}
console.log('10 seeded randomized four-cut configurations passed');
// Trace irregularity must exist at the engraved face, independently of wall roughness.
const cut=[[[.5,0],[.5,1]]],baseConfig={...config,rough:0,erosion:0};
const straight=generate({...baseConfig,irregular:0},cut,()=>0,D),jagged=generate({...baseConfig,irregular:8},cut,()=>0,D);
assert.equal(straight.matches.length,jagged.matches.length);
const topMatches=jagged.matches.filter(m=>jagged.fragments[m.a].base[m.ia*3+2]===1);
const xs=topMatches.map(m=>jagged.fragments[m.a].positions[m.ia*3]);
assert(Math.max(...xs)-Math.min(...xs)>5,'Top-face crack must visibly deviate from a straight line');
assert(jagged.matches.every(m=>m.distance<.0001),'Irregular cracks must still fit exactly');
assert(straight.matches.every(m=>Math.abs(straight.fragments[m.a].positions[m.ia*3])<.0001),'Zero irregularity must restore straight trace');
const repeat=generate({...baseConfig,irregular:8},cut,()=>0,D);assert.deepEqual(repeat.fragments[0].positions,jagged.fragments[0].positions,'Seed must reproduce exact geometry');
for(const f of jagged.fragments)for(let i=0;i<f.positions.length;i+=3){assert(Math.abs(f.positions[i])<=config.width/2+.0001);assert(Math.abs(f.positions[i+1])<=config.height/2+.0001);}
console.log('Irregular top traces, straight fallback, reproducibility, bounds and conjugate matches passed');
const zOff=generate({...baseConfig,irregular:3,irregularZ:0},cut,()=>0,D);
const zOn=generate({...baseConfig,irregular:3,irregularZ:10},cut,()=>0,D);
let maxZChange=0;
for(let f=0;f<zOn.fragments.length;f++)for(let i=0;i<zOn.fragments[f].positions.length;i+=3){const a=zOff.fragments[f].positions,b=zOn.fragments[f].positions;assert.equal(a[i],b[i]);assert.equal(a[i+1],b[i+1]);maxZChange=Math.max(maxZChange,Math.abs(a[i+2]-b[i+2]));}
assert(maxZChange>2,'Z amplitude must deform actual mesh heights');
assert(zOn.matches.every(m=>m.distance<.0001),'Z relief must preserve conjugate points');
assert.equal(zOn.matches.length,zOff.matches.length);
const noCutsOff=generate({...baseConfig,irregularZ:0},[],()=>0,D),noCutsOn=generate({...baseConfig,irregularZ:10},[],()=>0,D);
assert.deepEqual(noCutsOff.fragments[0].positions,noCutsOn.fragments[0].positions,'Fracture relief must not affect an unbroken tablet');
console.log('Independent Z relief, conjugate pairs, unchanged XY and intact-tablet checks passed');
for(const erosion of [0,2]){
 const cfg={...baseConfig,rough:1.2,erosion};
 const off=generate({...cfg,irregularZ:0},cut,(x,y)=>Math.abs(x)<8?1.8:0,D);
 const on=generate({...cfg,irregularZ:10},cut,(x,y)=>Math.abs(x)<8?1.8:0,D);
 let moved=0;
 for(let f=0;f<on.fragments.length;f++){
  const a=off.fragments[f],b=on.fragments[f];
  for(let i=0;i<b.tags.length;i++){
   const depth=b.base[i*3+2];
   if(depth===0||depth===1||b.tags[i]===0){
    assert.deepEqual(b.positions.slice(i*3,i*3+3),a.positions.slice(i*3,i*3+3),'Z control must preserve both faces and exterior walls exactly');
   }else if(b.positions[i*3+2]!==a.positions[i*3+2])moved++;
  }
 }
 assert(moved>10,'Fracture interiors must still respond to Z control');
}
console.log('Regression passed: both faces, engraving and exterior walls unchanged with and without erosion');
for(const erosion of [0,2]){
 const cfg={...baseConfig,rough:1.2,erosion,irregularZ:4};
 const off=generate({...cfg,microZ:0},cut,()=>1,D),on=generate({...cfg,microZ:.5},cut,()=>1,D);
 let moved=0,up=0,down=0;
 for(let f=0;f<on.fragments.length;f++)for(let i=0;i<on.fragments[f].tags.length;i++){
  const a=off.fragments[f],b=on.fragments[f],r=b.base[i*3+2],delta=b.positions[i*3+2]-a.positions[i*3+2];
  assert.equal(a.positions[i*3],b.positions[i*3]);assert.equal(a.positions[i*3+1],b.positions[i*3+1]);
  if(r===0||r===1||b.tags[i]===0)assert.equal(delta,0,'Micro Z must leave both faces and exterior walls exactly intact');
  else {if(delta!==0)moved++;if(delta>0)up++;if(delta<0)down++;assert(Math.abs(delta)<=.50001);}
 }
 assert(moved>20&&up>0&&down>0,'Micro Z must independently perturb points in both directions');
 assert.equal(on.matches.length,off.matches.length);
 if(!erosion)assert(on.matches.every(m=>m.distance<.0001));
 const again=generate({...cfg,microZ:.5},cut,()=>1,D);assert.deepEqual(on.fragments[0].positions,again.fragments[0].positions);
}
console.log('Micro Z passed: per-point variation, exact face preservation, repeatability and matched pairs');

// Engraving stays in physical coordinates, and disappears where wear reaches its bottom.
const fixedEngraving=(x,y)=>Math.abs(x-2)<2&&Math.abs(y)<90?1:0;
const textConfig={...config,irregular:0,irregularZ:0,microZ:0,rough:0,depth:1};
const original=generate({...textConfig,erosion:0},cut,fixedEngraving,D);
let crossed=0,erased=0,survived=0;
for(const erosion of [.2,1,3]){
 const worn=generate({...textConfig,erosion},cut,fixedEngraving,D);
 worn.fragments.forEach((f,id)=>{const ref=original.fragments[id];for(let i=0;i<f.tags.length;i++){
  if(f.base[i*3+2]!==1)continue;
  const x=f.positions[i*3],y=f.positions[i*3+1],z=f.positions[i*3+2],px=ref.positions[i*3],py=ref.positions[i*3+1];
  const wear=Math.hypot(x-px,y-py),depth=fixedEngraving(x,y),surface=textConfig.thickness/2+noise(x,y,0,textConfig.seed)*.12;
  assert(Math.abs(z-(surface-Math.max(depth,wear*.65)))<3e-5,'Geometry must intersect stationary engraving with worn surface');
  if(depth!==fixedEngraving(px,py))crossed++;
  if(depth>0&&wear*.65>depth+1e-4)erased++;
  if(depth>wear*.65+1e-4){survived++;assert(Math.abs(z-(surface-depth))<3e-5,'Remaining groove bottom must not sink with erosion');}
  const vein=Math.pow(.5+.5*Math.sin(px*.028+py*.041+noise(px*.35,py*.35,0,textConfig.seed)*3.5),18),grain=noise(px*5,py*5,z,textConfig.seed)*.025;
  const dark=Math.max(0,depth-wear*.65)/Math.max(.1,textConfig.depth)*.4;
  assert(Math.abs(f.colors[i*3]-(.83-vein*.15+grain-dark))<3e-5,'Removed inscription must not leave a dark ghost');
 }});
}
assert(crossed>0,'Regression must include vertices entering or leaving a stationary letter');
assert(erased>0&&survived>0,'Exercise both erased strokes and surviving grooves');
console.log('Stationary engraving: edge truncation, gradual groove removal and disappearing color verified.');
