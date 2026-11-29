// Coordinates and all exported distances are millimetres. Z is the engraved face.
export const key2=p=>p.map(v=>v.toFixed(6)).join(',');
const mix=(a,b,t)=>a+(b-a)*t;
export function noise(x,y,z,seed=42){return (Math.sin(x*.073+y*.041+z*.19+seed)*.5+Math.sin(x*.183-y*.137+z*.33+seed*2)*.25+Math.sin(x*.419+y*.327-z*.27)*.125)/.875;}
function clip(poly,line,sign){let out=[];const d=p=>sign*((p[0]-line.a[0])*line.n[0]+(p[1]-line.a[1])*line.n[1]);for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length],da=d(a),db=d(b);if(da>=-1e-8)out.push(a);if((da>1e-8&&db< -1e-8)||(da< -1e-8&&db>1e-8)){let t=da/(da-db);out.push([mix(a[0],b[0],t),mix(a[1],b[1],t)]);}}return out.filter((p,i)=>!i||Math.hypot(p[0]-out[i-1][0],p[1]-out[i-1][1])>1e-6);}
function area(p){return Math.abs(p.reduce((s,a,i)=>{let b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0]},0))/2;}
function inside(p,poly){return poly.every((a,i)=>{let b=poly[(i+1)%poly.length];return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>=-1e-7});}
function distance(p,a,b){let dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);}
// Two monotone, boundary-preserving shears: a shared map keeps all adjoining
// fragments conjugate, including multi-fracture junctions. Linear noise gives
// angular changes of direction at several spatial scales instead of sine waves.
export function traceWarp(c){
 const W=c.width,H=c.height,L=Math.min(W,H),A=L*(c.irregular??3)/100;
 const hash=(i,s)=>{let n=Math.imul(i^Math.imul(s,374761393),668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295*2-1;};
 const jag=(v,scale,s)=>{let t=v/scale,k=Math.floor(t);return mix(hash(k,s),hash(k+1,s),t-k);};
 const shape=(v,s)=>.68*jag(v,L*.14,s)+.24*jag(v,L*.045,s+91)+.08*jag(v,L*.015,s+213);
 return p=>{let [x,y]=p;const tx=Math.sin(Math.PI*(x/W+.5)),ty=Math.sin(Math.PI*(y/H+.5));x+=A*tx*ty*shape(y,c.seed);y+=A*Math.sin(Math.PI*(x/W+.5))*ty*shape(x,c.seed+517);return[x,y];};
}
export function fractureTrace(c,cut){
 const a=[(cut[0][0]-.5)*c.width,(cut[0][1]-.5)*c.height],d=[(cut[1][0]-cut[0][0])*c.width,(cut[1][1]-cut[0][1])*c.height];let lo=-Infinity,hi=Infinity;
 for(let axis=0;axis<2;axis++){let h=[c.width,c.height][axis]/2;if(Math.abs(d[axis])<1e-10)continue;let t0=(-h-a[axis])/d[axis],t1=(h-a[axis])/d[axis];lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));}
 const warp=traceWarp(c);return Array.from({length:401},(_,i)=>warp([a[0]+d[0]*mix(lo,hi,i/400),a[1]+d[1]*mix(lo,hi,i/400)]));
}
export function generate(c,cuts,engrave,Delaunator){
 const W=c.width,H=c.height,T=c.thickness,step=Math.max(W,H)/c.resolution,warp=traceWarp(c);
 const lines=cuts.map((cut,id)=>{let a=[(cut[0][0]-.5)*W,(cut[0][1]-.5)*H],b=[(cut[1][0]-.5)*W,(cut[1][1]-.5)*H],len=Math.hypot(b[0]-a[0],b[1]-a[1]);return{a,b,n:[-(b[1]-a[1])/len,(b[0]-a[0])/len],id};});
 let polys=[[[-W/2,-H/2],[W/2,-H/2],[W/2,H/2],[-W/2,H/2]]];
 for(let line of lines)polys=polys.flatMap(p=>[clip(p,line,1),clip(p,line,-1)]).filter(p=>p.length>=3&&area(p)>.05);
 let fragments=[],registry=new Map();
 const errors={all:{count:0,sum:0},fractures:{count:0,sum:0}};
 for(let poly of polys){
  const id=fragments.length,center=poly.reduce((s,p)=>[s[0]+p[0]/poly.length,s[1]+p[1]/poly.length],[0,0]);
  let points=[],lookup=new Map(),boundary=[],edgeLines=[];
  const add=p=>{let k=key2(p);if(!lookup.has(k)){lookup.set(k,points.length);points.push(p)}return lookup.get(k)};
  for(let e=0;e<poly.length;e++){
   let a=poly[e],b=poly[(e+1)%poly.length],line=lines.find(l=>Math.abs((a[0]-l.a[0])*l.n[0]+(a[1]-l.a[1])*l.n[1])<1e-5&&Math.abs((b[0]-l.a[0])*l.n[0]+(b[1]-l.a[1])*l.n[1])<1e-5);
   let ts=[0];for(let axis=0;axis<2;axis++){let delta=b[axis]-a[axis];if(Math.abs(delta)>1e-8){let low=Math.ceil(Math.min(a[axis],b[axis])/step),high=Math.floor(Math.max(a[axis],b[axis])/step);for(let k=low;k<=high;k++){let t=(k*step-a[axis])/delta;if(t>1e-7&&t<1-1e-7)ts.push(t);}}}
   ts.sort((a,b)=>a-b);ts=ts.filter((t,i)=>!i||t-ts[i-1]>1e-7);
   for(let t of ts){boundary.push(add([mix(a[0],b[0],t),mix(a[1],b[1],t)]));edgeLines.push(line?.id??-1);}
  }
  for(let ix=Math.ceil(-W/2/step);ix<=Math.floor(W/2/step);ix++)for(let iy=Math.ceil(-H/2/step);iy<=Math.floor(H/2/step);iy++){
   let p=[ix*step,iy*step];if(inside(p,poly)&&poly.every((a,i)=>distance(p,a,poly[(i+1)%poly.length])>step*.10))add(p);
  }
  let positions=[],colors=[],tags=[],triangles=[],base=[],layers=Math.max(3,Math.ceil(T/step));
  function vertex(p,z,r,fractureIds=[]){
   const source=p;p=warp(p);
   // Sample engraving in physical coordinates: lettering is not bent by the crack.
   z=mix(-T/2,T/2+noise(p[0],p[1],0,c.seed)*.12-engrave(p[0],p[1]),r);
   // A shared spatial warp produces identical conjugate fracture walls before erosion.
   let taper=Math.max(0,1-Math.pow(Math.abs(r*2-1),2)),outer=Math.min(W/2-Math.abs(p[0]),H/2-Math.abs(p[1]));
   let amplitude=c.rough*taper*Math.min(1,Math.max(0,outer)/8),x=p[0]+amplitude*noise(p[0],p[1],z,c.seed),y=p[1]+amplitude*noise(p[0]+123,p[1]-74,z,c.seed);
   let d=Math.min(...poly.map((a,i)=>distance(source,a,poly[(i+1)%poly.length]))),wear=c.erosion*Math.exp(-d/Math.max(1,c.erosion*2))*(.65+.35*(noise(p[0],p[1],z,c.seed+id+9)+1)/2);
   let referenceX=x,referenceY=y;
   const uncutTop=(px,py)=>T/2+noise(px,py,0,c.seed)*.12;
   let referenceZ=mix(-T/2,uncutTop(x,y)-engrave(x,y),r);
   let dx=center[0]-p[0],dy=center[1]-p[1],len=Math.hypot(dx,dy)||1;
   x+=dx/len*wear;y+=dy/len*wear;
   // The inscription is a stationary height field, not attached to moving vertices.
   // Intersect it with the worn surface: remove the lip, then erase the groove
   // once the removed thickness reaches its depth. Never move the groove down.
   const removedDepth=wear*.65,engravingDepth=engrave(x,y);
   z=mix(-T/2+removedDepth,uncutTop(x,y)-Math.max(engravingDepth,removedDepth),r);
   // Z displacement belongs only to the interior of fracture walls.
   // Keep both face rings exactly fixed, including their engraving and erosion.
   const zAmplitude=c.irregularZ??0;
   if(zAmplitude>0&&fractureIds.length&&r>0&&r<1){
    const relief=noise(p[0]*1.7,p[1]*1.7,0,c.seed+701);
    const availableDepth=Math.max(.1,T-engrave(p[0],p[1])-1.3*c.erosion-.12);
    // Below depth / pi: depth layers remain ordered even at maximum amplitude.
    const amplitude=Math.min(zAmplitude,availableDepth*.30);
    z+=amplitude*relief*Math.sin(Math.PI*r);
    referenceZ+=Math.min(zAmplitude,Math.max(.1,T-engrave(p[0],p[1])-.12)*.30)*relief*Math.sin(Math.PI*r);
   }
   // Per-sample deterministic micro-displacement. Hash the shared source key,
   // never the fragment/index, so the two sides get exactly the same value.
   const microAmplitude=c.microZ??0;
   if(microAmplitude>0&&fractureIds.length&&r>0&&r<1){
    const sampleKey=key2(source)+':'+r.toFixed(7)+':'+c.seed;
    let hash=2166136261;
    for(let i=0;i<sampleKey.length;i++)hash=Math.imul(hash^sampleKey.charCodeAt(i),16777619);
    const random=(hash>>>0)/4294967295*2-1;
    const depth=Math.max(.1,T-engrave(p[0],p[1])-1.3*c.erosion-.12);
    const macro=Math.min(zAmplitude,depth*.30);
    const slopeBound=Math.PI*macro*Math.abs(noise(p[0]*1.7,p[1]*1.7,0,c.seed+701))/depth;
    const safeAmplitude=.4*depth/layers*Math.max(0,1-slopeBound);
    z+=Math.min(microAmplitude,safeAmplitude)*random*Math.sin(Math.PI*r);
    const referenceDepth=Math.max(.1,T-engrave(p[0],p[1])-.12),referenceMacro=Math.min(zAmplitude,referenceDepth*.30);
    const referenceSlope=Math.PI*referenceMacro*Math.abs(noise(p[0]*1.7,p[1]*1.7,0,c.seed+701))/referenceDepth;
    referenceZ+=Math.min(microAmplitude,.4*referenceDepth/layers*Math.max(0,1-referenceSlope))*random*Math.sin(Math.PI*r);
   }
   const error=(Math.fround(x)-Math.fround(referenceX))**2+(Math.fround(y)-Math.fround(referenceY))**2+(Math.fround(z)-Math.fround(referenceZ))**2;
   errors.all.count++;errors.all.sum+=error;if(fractureIds.length){errors.fractures.count++;errors.fractures.sum+=error;}
   const idx=positions.length/3;positions.push(x,y,z);base.push(p[0],p[1],r);tags.push(fractureIds.length?fractureIds[0]+1:0);
   const vein=Math.pow(.5+.5*Math.sin(p[0]*.028+p[1]*.041+noise(p[0]*.35,p[1]*.35,0,c.seed)*3.5),18),grain=noise(p[0]*5,p[1]*5,z,c.seed)*.025,dark=r===1?Math.max(0,engravingDepth-removedDepth)/Math.max(.1,c.depth)*.40:0;
   colors.push(.83-vein*.15+grain-dark,.815-vein*.17+grain-dark,.75-vein*.16+grain-dark);
   for(let f of fractureIds){let key=f+':'+key2(source)+':'+r.toFixed(7);if(!registry.has(key))registry.set(key,[]);registry.get(key).push({fragment:id,index:idx,fracture:f+1});}
   return idx;
  }
  const memberships=p=>lines.filter(l=>Math.abs((p[0]-l.a[0])*l.n[0]+(p[1]-l.a[1])*l.n[1])<1e-5).map(l=>l.id);
  for(let p of points){let relief=noise(p[0],p[1],0,c.seed)*.12;vertex(p,T/2+relief-engrave(p[0],p[1]),1,memberships(p));}
  for(let p of points)vertex(p,-T/2,0,memberships(p));
  let n=points.length,dt=Delaunator.from(points).triangles;
  // Delaunay can bypass collinear hull vertices. Insert them explicitly so the
  // engraved face and fracture wall share every boundary edge, without T-junctions.
  let bmap=new Map(boundary.map((v,i)=>[v,i])),queue=[];
  for(let i=0;i<dt.length;i+=3){let a=dt[i],b=dt[i+1],d=dt[i+2],p=points[a],q=points[b],s=points[d],cross=(q[0]-p[0])*(s[1]-p[1])-(q[1]-p[1])*(s[0]-p[0]);if(Math.abs(cross)<1e-8)continue;if(cross<0)[b,d]=[d,b];queue.push([a,b,d]);}
  while(queue.length){let t=queue.pop(),split=false;for(let e=0;e<3&&!split;e++){let a=t[e],b=t[(e+1)%3],c=t[(e+2)%3];if(!bmap.has(a)||!bmap.has(b))continue;for(let direction of [1,-1]){let chain=[a],k=bmap.get(a);for(let count=0;count<boundary.length;count++){k=(k+direction+boundary.length)%boundary.length;let v=boundary[k];chain.push(v);if(v===b)break;if(distance(points[v],points[a],points[b])>1e-6)break;}if(chain.at(-1)===b&&chain.length>2&&chain.length<boundary.length){for(let j=0;j<chain.length-1;j++)queue.push([chain[j],chain[j+1],c]);split=true;break;}}}if(!split)triangles.push(...t,t[0]+n,t[2]+n,t[1]+n);}
  let rings=[boundary.map(v=>v+n)];
  for(let l=1;l<layers;l++){let r=l/layers;rings.push(boundary.map(v=>{let p=points[v],top=T/2+noise(p[0],p[1],0,c.seed)*.12-engrave(p[0],p[1]);return vertex(p,mix(-T/2,top,r),r,memberships(p));}));}
  rings.push(boundary);
  for(let l=0;l<layers;l++)for(let j=0;j<boundary.length;j++){let k=(j+1)%boundary.length,a=rings[l][j],b=rings[l][k],d=rings[l+1][j],e=rings[l+1][k];triangles.push(a,b,d,b,e,d);}
  fragments.push({id,center:warp(center),positions:new Float32Array(positions),colors:new Float32Array(colors),indices:new Uint32Array(triangles),tags:new Uint8Array(tags),base:new Float32Array(base)});
 }
 let matches=[];for(let entries of registry.values())for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){let a=entries[i],b=entries[j];if(a.fragment===b.fragment)continue;let pa=fragments[a.fragment].positions.subarray(a.index*3,a.index*3+3),pb=fragments[b.fragment].positions.subarray(b.index*3,b.index*3+3);matches.push({fracture:a.fracture,a:a.fragment,ia:a.index,b:b.fragment,ib:b.index,distance:Math.hypot(...pa.map((v,k)=>v-pb[k]))});}
 const peakMm=Math.hypot(W,H,T);
 const metric=({count,sum})=>({pointCount:count,mseMm2:count?sum/count:null,rmseMm:count?Math.sqrt(sum/count):null,psnrDb:count?(sum===0?Infinity:10*Math.log10(peakMm**2/(sum/count))):null});
 const erosionQuality={peakMm,reference:"Same indexed geometry with erosion=0, same seed and engraving",definition:"MSE = mean squared Euclidean displacement per vertex; PSNR = 10 log10(diagonal_mm^2 / MSE). Duplicate vertices across fragments count separately. Presentation explosion excluded.",all:metric(errors.all),fractures:metric(errors.fractures)};
 return{fragments,matches,config:c,cuts,step,erosionQuality};
}
