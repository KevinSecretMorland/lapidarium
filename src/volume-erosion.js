import {Vector3,Triangle} from '../vendor/three.module.js';

// Exact separable squared Euclidean distance transform on a regular grid.
function distances(seeds,nx,ny,nz){
 const d=new Float32Array(seeds.length);for(let i=0;i<d.length;i++)d[i]=seeds[i]?0:1e12;
 const n=Math.max(nx,ny,nz),f=new Float64Array(n),v=new Int32Array(n),z=new Float64Array(n+1),out=new Float64Array(n);
 function line(start,stride,length){
  for(let i=0;i<length;i++)f[i]=d[start+i*stride];
  let k=0;v[0]=0;z[0]=-Infinity;z[1]=Infinity;
  for(let q=1;q<length;q++){let s;do{s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*(q-v[k]));if(s<=z[k])k--;else break;}while(k>=0);if(k<0){k=0;v[0]=q;z[0]=-Infinity;z[1]=Infinity;}else{k++;v[k]=q;z[k]=s;z[k+1]=Infinity;}}
  k=0;for(let q=0;q<length;q++){while(z[k+1]<q)k++;out[q]=(q-v[k])**2+f[v[k]];}
  for(let q=0;q<length;q++)d[start+q*stride]=out[q];
 }
 for(let k=0;k<nz;k++)for(let j=0;j<ny;j++)line((k*ny+j)*nx,1,nx);
 for(let k=0;k<nz;k++)for(let i=0;i<nx;i++)line(k*nx*ny+i,nx,ny);
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)line(j*nx+i,nx*ny,nz);
 return d;
}

// Rasterize vertical intersections of the actual engraved, irregular mesh.
function voxelize(fragment,h){
 const p=fragment.positions,ind=fragment.indices,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<p.length;i++) {const a=i%3;min[a]=Math.min(min[a],p[i]);max[a]=Math.max(max[a],p[i]);}
 const origin=min.map(x=>Math.floor(x/h)*h-2.137*h),dims=max.map((x,a)=>Math.ceil((x-origin[a])/h)+4),[nx,ny,nz]=dims;
 if(nx*ny*nz>14000000)throw Error('Grille volumique trop grande : réduisez sa résolution.');
 const columns=Array.from({length:nx*ny},()=>[]);
 for(let t=0;t<ind.length;t+=3){const a=ind[t]*3,b=ind[t+1]*3,c=ind[t+2]*3,ax=p[a],ay=p[a+1],bx=p[b],by=p[b+1],cx=p[c],cy=p[c+1],den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(den)<1e-12)continue;
  const x0=Math.max(0,Math.ceil((Math.min(ax,bx,cx)-origin[0])/h)),x1=Math.min(nx-1,Math.floor((Math.max(ax,bx,cx)-origin[0])/h));
  const y0=Math.max(0,Math.ceil((Math.min(ay,by,cy)-origin[1])/h)),y1=Math.min(ny-1,Math.floor((Math.max(ay,by,cy)-origin[1])/h));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=origin[0]+x*h,py=origin[1]+y*h,u=((by-cy)*(px-cx)+(cx-bx)*(py-cy))/den,w=((cy-ay)*(px-cx)+(ax-cx)*(py-cy))/den;
   if(u>=-1e-9&&w>=-1e-9&&u+w<=1+1e-9)columns[y*nx+x].push(u*p[a+2]+w*p[b+2]+(1-u-w)*p[c+2]);
  }
 }
 const occupied=new Uint8Array(nx*ny*nz);
 for(let i=0;i<columns.length;i++){const hits=columns[i].sort((a,b)=>a-b).filter((x,j,a)=>!j||x-a[j-1]>h*1e-6);
  for(let j=0;j+1<hits.length;j+=2){const lo=Math.max(0,Math.ceil((hits[j]-origin[2])/h)),hi=Math.min(nz-1,Math.floor((hits[j+1]-origin[2])/h));for(let k=lo;k<=hi;k++)occupied[k*nx*ny+i]=1;}
 }
 return{occupied,origin,dims};
}

// Six consistent tetrahedra per grid cell: shared edge vertices, no open voxel faces.
function surface(field,origin,dims,h,fragment){
 const [nx,ny,nz]=dims,xy=nx*ny,positions=[],indices=[],cache=new Map();
 const offsets=[0,1,1+nx,nx,xy,xy+1,xy+nx+1,xy+nx],corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]],tets=[[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]];
 function edge(a,b,ids,pts){const ia=ids[a],ib=ids[b],key=Math.min(ia,ib)+':'+Math.max(ia,ib);if(cache.has(key))return cache.get(key);const u=field[ia]/(field[ia]-field[ib]),i=positions.length/3;for(let k=0;k<3;k++)positions.push(pts[a][k]+u*(pts[b][k]-pts[a][k]));cache.set(key,i);return i;}
 function triangle(a,b,c,direction){const ia=a*3,ib=b*3,ic=c*3,ux=positions[ib]-positions[ia],uy=positions[ib+1]-positions[ia+1],uz=positions[ib+2]-positions[ia+2],vx=positions[ic]-positions[ia],vy=positions[ic+1]-positions[ia+1],vz=positions[ic+2]-positions[ia+2];if((uy*vz-uz*vy)*direction[0]+(uz*vx-ux*vz)*direction[1]+(ux*vy-uy*vx)*direction[2]<0)[b,c]=[c,b];indices.push(a,b,c);}
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){
  const base=(z*ny+y)*nx+x,ids=offsets.map(o=>base+o);if(ids.every(i=>field[i]>0)||ids.every(i=>field[i]<=0))continue;
  const pts=corners.map(c=>[origin[0]+(x+c[0])*h,origin[1]+(y+c[1])*h,origin[2]+(z+c[2])*h]);
  for(const tet of tets){const ins=tet.filter(i=>field[ids[i]]>0),outs=tet.filter(i=>field[ids[i]]<=0);if(!ins.length||!outs.length)continue;const dir=[0,1,2].map(k=>outs.reduce((s,i)=>s+pts[i][k]/outs.length,0)-ins.reduce((s,i)=>s+pts[i][k]/ins.length,0));
   if(ins.length===1||outs.length===1){const one=ins.length===1?ins[0]:outs[0],other=ins.length===1?outs:ins;triangle(...other.map(i=>edge(one,i,ids,pts)),dir);}
   else {const a=edge(ins[0],outs[0],ids,pts),b=edge(ins[0],outs[1],ids,pts),c=edge(ins[1],outs[0],ids,pts),d=edge(ins[1],outs[1],ids,pts);triangle(a,b,c,dir);triangle(b,d,c,dir);}
  }
 }
 const coords=new Float32Array(positions),colors=new Float32Array(coords.length),tags=new Uint8Array(coords.length/3);
 for(let i=0;i<coords.length;i+=3){const grain=.015*Math.sin(coords[i]*3+coords[i+1]*7+coords[i+2]);colors.set([.83+grain,.815+grain,.75+grain],i);}
 return{id:fragment.id,center:fragment.center,positions:coords,colors,indices:new Uint32Array(indices),tags,base:coords.slice()};
}

// BVH for closest POINT ON TRIANGLE, not an arbitrary nearest mesh vertex.
export function surfaceIndex(fragment){
 const p=fragment.positions,ind=fragment.indices,tri=new Triangle(),query=new Vector3(),closest=new Vector3(),bary=new Vector3();
 const boxes=Array.from({length:ind.length/3},(_,t)=>{const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let j=0;j<3;j++)for(let k=0;k<3;k++){const v=p[ind[t*3+j]*3+k];min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v);}return{t,min,max};});
 function build(items){if(!items.length)return null;const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const b of items)for(let k=0;k<3;k++){min[k]=Math.min(min[k],b.min[k]);max[k]=Math.max(max[k],b.max[k]);}if(items.length<=12)return{min,max,items};const axis=max.map((v,k)=>v-min[k]).indexOf(Math.max(...max.map((v,k)=>v-min[k])));items.sort((a,b)=>a.min[axis]+a.max[axis]-b.min[axis]-b.max[axis]);const mid=items.length>>1;return{min,max,left:build(items.slice(0,mid)),right:build(items.slice(mid))};}
 const root=build(boxes),boxDistance=(node,q)=>node?node.min.reduce((s,v,k)=>s+Math.max(v-q[k],0,q[k]-node.max[k])**2,0):Infinity;
 return(q,maxDistance=Infinity)=>{let best=maxDistance**2,result=null;query.fromArray(q);
  function visit(node){if(!node||boxDistance(node,q)>best)return;if(node.items){for(const item of node.items){if(boxDistance(item,q)>best)continue;tri.a.fromArray(p,ind[item.t*3]*3);tri.b.fromArray(p,ind[item.t*3+1]*3);tri.c.fromArray(p,ind[item.t*3+2]*3);tri.closestPointToPoint(query,closest);const d=closest.distanceToSquared(query);if(d<best){best=d;tri.getBarycoord(closest,bary);result={position:closest.toArray(),triangle:item.t,barycentric:bary.toArray(),distance:Math.sqrt(d)};}}}else{const first=boxDistance(node.left,q)<=boxDistance(node.right,q)?node.left:node.right;visit(first);visit(first===node.left?node.right:node.left);}}
  visit(root);return result;
 };
}
function randomSource(seed){let s=seed>>>0;return()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);}
function erodeFragment(f,c,h){
 const {occupied,origin,dims}=voxelize(f,h),[nx,ny,nz]=dims,outside=occupied.map(v=>1-v),insideDistance=distances(outside,...dims),round=c.erosion*(c.roundness??.5),field=new Float32Array(occupied.length);
 let coreCount=0;const core=new Uint8Array(occupied.length);
 for(let i=0;i<core.length;i++){if(occupied[i]&&Math.sqrt(insideDistance[i])*h-h/2>c.erosion+round){core[i]=1;coreCount++;}}
 if(!coreCount)return surface(new Float32Array(occupied.length).fill(-1),origin,dims,h,f);
 const distanceCore=distances(core,...dims),distanceInside=distances(occupied,...dims);
 for(let i=0;i<field.length;i++){const signed=occupied[i]?Math.sqrt(insideDistance[i])*h-h/2:h/2-Math.sqrt(distanceInside[i])*h;
  field[i]=Math.min(signed-c.erosion,round+h/2-Math.sqrt(distanceCore[i])*h);
 }
 const random=randomSource(c.seed+f.id*7919),a=new Vector3(),b=new Vector3(),d=new Vector3(),normal=new Vector3();
 // Subtract spherical volumes near deterministic surface samples.
 for(let pit=0;pit<(c.pitCount??24);pit++){const t=Math.floor(random()*f.indices.length/3)*3;a.fromArray(f.positions,f.indices[t]*3);b.fromArray(f.positions,f.indices[t+1]*3);d.fromArray(f.positions,f.indices[t+2]*3);normal.subVectors(b,a).cross(d.clone().sub(a)).normalize();const radius=(c.pitSize??4)*(.65+random()*.7),depth=Math.min(radius*1.8,c.erosion*(c.pitStrength??1));if(depth<=0)continue;const center=a.add(b).add(d).multiplyScalar(1/3).addScaledVector(normal,radius-depth);
  const lo=[center.x,center.y,center.z].map((v,k)=>Math.max(0,Math.floor((v-radius-origin[k])/h))),hi=[center.x,center.y,center.z].map((v,k)=>Math.min(dims[k]-1,Math.ceil((v+radius-origin[k])/h)));
  for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++){const i=(z*ny+y)*nx+x;field[i]=Math.min(field[i],Math.hypot(origin[0]+x*h-center.x,origin[1]+y*h-center.y,origin[2]+z*h-center.z)-radius);}
 }
 // Avoid exact-zero lattice vertices shared by multiple tetrahedron edges.
 for(let i=0;i<field.length;i++)if(Math.abs(field[i])<h*1e-7)field[i]=-h*1e-7;
 return surface(field,origin,dims,h,f);
}
export async function erodeVolume(reference,c,onProgress=()=>{}){
 const h=Math.max(c.width,c.height,c.thickness)/(c.voxelResolution??160),fragments=[],tracking=[],counts={retained:0,projected:0,virtual:0},peakMm=Math.hypot(c.width,c.height,c.thickness);
 const limit=c.projectionLimit??Math.max(c.erosion*4,h*3),stats={count:0,sum:0,virtual:0},fractureStats={count:0,sum:0,virtual:0};
 for(const f of reference.fragments){onProgress(`Érosion volumique · fragment ${f.id+1}/${reference.fragments.length}`);await new Promise(r=>setTimeout(r,0));const target=c.erosion===0?f:erodeFragment(f,c,h);fragments.push(target);const nearest=c.erosion===0?null:surfaceIndex(target),map=new Map();tracking.push(map);
  for(let i=0;i<f.positions.length/3;i++){const origin=Array.from(f.positions.subarray(i*3,i*3+3)),hit=c.erosion===0?{position:origin,vertex:i,triangle:null,barycentric:null,distance:0}:nearest(origin,limit);
   const status=!hit?'virtual':hit.distance<1e-6?'retained':'projected';for(const s of f.tags[i]?[stats,fractureStats]:[stats]){if(hit){s.count++;s.sum+=hit.distance**2;}else s.virtual++;}
   if(f.tags[i]){counts[status]++;map.set(i,{origin,status,position:hit?.position??origin,vertex:hit?.vertex??null,triangle:hit?.triangle??null,barycentric:hit?.barycentric??null,distance:hit?.distance??null,method:status==='virtual'?'reference_only':status==='retained'?'identity':'nearest_surface_triangle'});}
  }
 }
 const metric=s=>({pointCount:s.count,virtualCount:s.virtual,mseMm2:s.count?s.sum/s.count:null,rmseMm:s.count?Math.sqrt(s.sum/s.count):null,psnrDb:s.count?(s.sum===0?Infinity:10*Math.log10(peakMm**2/(s.sum/s.count))):null});
 const matches=reference.matches.map(m=>{const a=tracking[m.a].get(m.ia),b=tracking[m.b].get(m.ib);return{...m,trackingA:a,trackingB:b,distance:a.status==='virtual'||b.status==='virtual'?null:Math.hypot(...a.position.map((v,k)=>v-b.position[k]))};});
 return{...reference,config:c,fragments,matches,referenceFragments:reference.fragments,tracking,volume:{voxelSizeMm:h,projectionLimitMm:limit,counts,referenceVertexCount:stats.count+stats.virtual,projectedCoverage:stats.count/(stats.count+stats.virtual),method:'voxel Euclidean erosion + morphological opening + sphere subtraction + marching tetrahedra',note:'Nearest-surface projection is an estimate, not recovered material identity. Virtual means no surface within the chosen search radius. Voxel discretization contributes to the measured error.'},erosionQuality:{peakMm,reference:'Un-eroded source mesh, same seed and cuts',definition:'One-way nearest surface MSE within projection limit; virtual points excluded. PSNR = 10 log10(diagonal^2/MSE). Report coverage alongside PSNR; not directly comparable to indexed deformation PSNR.',all:metric(stats),fractures:metric(fractureStats)}};
}
