import clipping from 'polygon-clipping';
import {evaluateStairs,stairPartBounds,type Stairs,type StairPart,type StairKit,type StairPoint} from '../domain/stairs';
import type {Vec3} from '../domain/cabinet';
import type {CabineoBore} from './cabineo';
import type {BackPocket} from './back-panel';
import {pocketProfiles,circleProfile} from '../geometry/cut-profiles';

// Cleat/pilot/head fields are retained losslessly for older files, but are no
// longer construction inputs. The kit uses housed boards and stringer screw holes.
export const stairAssemblyDefaults={seatDepth:10,clearance:.2,cutterDiameter:6,cleatThickness:18,cleatHeight:64,cleatInset:35,screwDiameter:5.5,pilotDiameter:3.5,pilotDepth:25,headDiameter:10,headDepth:3,nutWidth:8.2,nutThickness:6.2,nutDepth:10,boltHeight:6,fixingInset:25,fixingEndInset:60};
type NutKey='nutWidth'|'nutThickness'|'nutDepth'|'boltHeight'|'fixingInset'|'fixingEndInset';
export type StairAssembly=Omit<typeof stairAssemblyDefaults,NutKey>&Partial<Pick<typeof stairAssemblyDefaults,NutKey>>;
export const stairAssemblyLimits:Record<keyof StairAssembly,{min:number;max:number}>={seatDepth:{min:1,max:10},clearance:{min:0,max:1},cutterDiameter:{min:2,max:12},cleatThickness:{min:12,max:40},cleatHeight:{min:40,max:120},cleatInset:{min:15,max:100},screwDiameter:{min:3,max:10},pilotDiameter:{min:2,max:8},pilotDepth:{min:10,max:60},headDiameter:{min:6,max:20},headDepth:{min:1,max:8},nutWidth:{min:6,max:20},nutThickness:{min:3,max:20},nutDepth:{min:6,max:25},boltHeight:{min:3,max:15},fixingInset:{min:15,max:60},fixingEndInset:{min:20,max:150}};
export interface PreparedStairPart extends StairPart {machining:{holes:CabineoBore[];cuts:BackPocket[]};cutFrame?:{cos:number;sin:number;min:StairPoint}}
export interface StairAssemblyKit extends Omit<StairKit,'parts'> {parts:PreparedStairPart[];issues:string[]}
export function assemblySettings(s:Stairs):typeof stairAssemblyDefaults{return {...stairAssemblyDefaults,...s.assembly};}
/** Local flight coordinates to the real, grain-aligned manufacturing blank. */
export function stairCutPoint(p:StairPart,point:Vec3):Vec3{
 const [x,y,z]=point,o=p.origin;
 if(p.kind==='stringer'){
  const f=(p as PreparedStairPart).cutFrame;
  if(f)return [z*f.cos+y*f.sin-f.min[0],-z*f.sin+y*f.cos-f.min[1],x-o[0]];
  const dy=p.profile![1][1]-p.profile![0][1],c=(p.cut.outline[1][1]-p.cut.outline[0][1])/dy,s=(p.cut.outline[1][0]-p.cut.outline[0][0])/dy;
  return [z*c+y*s+p.cut.outline[0][0],-z*s+y*c+p.cut.outline[0][1],x-o[0]];
 }
 if(p.kind==='riser')return [x-o[0],y-o[1],z-o[2]];
 return [x-o[0],z-o[2],y-o[1]];
}
export function stairFromCutPoint(p:StairPart,point:Vec3):Vec3{
 const origin=stairCutPoint(p,[0,0,0]),basis=([0,1,2] as const).map(a=>{const v:Vec3=[0,0,0];v[a]=1;return stairCutPoint(p,v).map((n,i)=>n-origin[i]);});
 return basis.map(b=>b.reduce((sum,n,i)=>sum+n*(point[i]-origin[i]),0)) as Vec3;
}
const area=(points:readonly number[][])=>Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0))/2;
function clipHeight(profile:StairPoint[],height:number,above:boolean){const result:StairPoint[]=[];for(let i=0;i<profile.length;i++){const p=profile[i],q=profile[(i+1)%profile.length],a=above?p[1]>=height:p[1]<=height,b=above?q[1]>=height:q[1]<=height;if(a)result.push(p);if(a!==b){const t=(height-p[1])/(q[1]-p[1]);result.push([p[0]+t*(q[0]-p[0]),height]);}}return result;}
function edgeDistance(p:StairPoint,ring:StairPoint[]){return Math.min(...ring.map((a,i)=>{const b=ring[(i+1)%ring.length],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);}));}
const ring=(points:StairPoint[])=>[[...points,points[0]]];
export function evaluateStairAssembly(s:Stairs):StairAssemblyKit{
 const base=evaluateStairs(s),a=assemblySettings(s),issues:string[]=[],parts:PreparedStairPart[]=base.parts.map(p=>({...structuredClone(p),machining:{holes:[],cuts:[]}}));
 const issue=(text:string)=>{if(!issues.includes(text))issues.push(text);};
 const rounded=(n:number)=>Math.round(n*1e6)/1e6;
 const margin=12,c=Math.cos(base.pitch*Math.PI/180),sn=Math.sin(base.pitch*Math.PI/180),slope=base.stepRise/s.going;
 if(a.seatDepth>s.stringerThickness-6)issue('Reduce groove depth or increase stringer thickness to leave at least 6 mm behind the housings.');
 if(a.boltHeight<a.screwDiameter/2+3||a.boltHeight>s.treadThickness-a.screwDiameter/2-3)issue('Adjust screw axis height or clearance diameter to leave at least 3 mm to the tread faces.');
 if(s.going+s.nosing-2*a.fixingEndInset<a.screwDiameter+6)issue('Reduce fixing end inset or increase going to separate the two screw holes.');
 // Close the former sawtooth tops. Every tread is housed in the inner broad
 // face; floor/landing datums, flight turns and part identities stay intact.
 for(const p of parts.filter(p=>p.kind==='stringer')){
  const profile=p.profile??base.profile,run=Math.max(...profile.map(p=>p[0])),cap=Math.max(...profile.map(p=>p[1]))+base.stepRise;
  const z0=-s.nosing-margin,z1=run+margin,intercept=base.stepRise+(s.nosing+margin)*slope+margin,top=(z:number)=>z*slope+intercept;
  const closed=clipHeight(clipHeight([[z0,top(z0)],[z1,top(z1)],[z1,top(z1)-s.stringerDepth/c],[z0,top(z0)-s.stringerDepth/c]],0,true),cap,false);
  const uv=closed.map(([z,y])=>[z*c+y*sn,-z*sn+y*c] as StairPoint),min:StairPoint=[Math.min(...uv.map(p=>p[0])),Math.min(...uv.map(p=>p[1]))],max:StairPoint=[Math.max(...uv.map(p=>p[0])),Math.max(...uv.map(p=>p[1]))];
  p.profile=closed;p.origin=[p.origin[0],0,z0];p.size=[s.stringerThickness,cap,z1-z0];p.cutFrame={cos:c,sin:sn,min};
  p.cut={length:rounded(max[0]-min[0]),width:rounded(max[1]-min[1]),thickness:s.stringerThickness,outline:uv.map(([u,v])=>[rounded(u-min[0]),rounded(v-min[1])])};
 }
 const boardWidth=s.width-2*s.stringerThickness+2*a.seatDepth-a.clearance;
 for(const p of parts.filter(p=>p.kind==='tread'||p.kind==='riser')){
  p.origin[0]=s.stringerThickness-a.seatDepth+a.clearance/2;p.size[0]=boardWidth;p.cut.length=boardWidth;
  p.cut.outline=[[0,0],[p.cut.length,0],[p.cut.length,p.cut.width],[0,p.cut.width]];
 }
 const faceCut=(p:PreparedStairPart,id:string,u:number,v:number,w:number,h:number,depth:number,relieve=false)=>{
  const r=a.cutterDiameter/2,q=r/Math.SQRT2;
  if(Math.min(w,h)<a.cutterDiameter-1e-6)issue(`${p.label}: cutter diameter exceeds the routed groove width. Reduce the cutter or increase the receiving part thickness; keep fit clearance unchanged.`);
  const cut:BackPocket={id,panelId:p.id,axis:2,face:-1,origin:[u,v,0],size:[w,h,depth],...relieve?{reliefs:[[u+q,v+q],[u+w-q,v+q],[u+w-q,v+h-q],[u+q,v+h-q]].map(([x,y])=>({center:[x,y,0] as Vec3,radius:r}))}:{}};
  p.machining.cuts.push(cut);return cut;
 };
 const housing=(stringer:PreparedStairPart,board:PreparedStairPart)=>{
  const clr=a.clearance/2,z=board.origin[2]-clr,y=Math.max(0,board.origin[1]-clr),w=board.size[2]+a.clearance,h=board.origin[1]+board.size[1]+clr-y;
  const points=[[z,y],[z+w,y],[z+w,y+h],[z,y+h]] as StairPoint[],at=points.map(([z,y])=>stairCutPoint(stringer,[stringer.origin[0],y,z])),face:1|-1=stringer.id.endsWith('/left')?1:-1;
  const u=Math.min(...at.map(p=>p[0])),v=Math.min(...at.map(p=>p[1])),r=a.cutterDiameter/2,q=r/Math.SQRT2;
  if(Math.min(w,h)<a.cutterDiameter)issue(`${board.label}: reduce cutter diameter to fit its stringer groove.`);
  const reliefs=points.map(([z,y],i)=>{const dz=i===0||i===3?q:-q,dy=i<2?q:-q;return {center:stairCutPoint(stringer,[stringer.origin[0],y+dy,z+dz]),radius:r};});
  const cut:BackPocket={id:`${stringer.id}/seat/${board.id}`,panelId:stringer.id,axis:2,face,origin:[u,v,face===1?s.stringerThickness-a.seatDepth:0],size:[Math.max(...at.map(p=>p[0]))-u,Math.max(...at.map(p=>p[1]))-v,a.seatDepth],outline:at,reliefs};
  stringer.machining.cuts.push(cut);
  // Check real material around the housing, including dogbones, rather than
  // the rectangular nesting envelope. Floor-opening riser grooves are allowed.
  const outside=clipping.difference(pocketProfiles(cut,0,1),ring(stringer.cut.outline));
  const opensFloor=board.kind==='riser'&&board.origin[1]===0;
  if(!opensFloor&&outside.some(poly=>area(poly[0])>1e-4))issue(`${stringer.label}: groove breaks out of the stock. Increase stringer depth or reduce nosing/tread thickness.`);
  if(board.kind==='tread'&&at.some(p=>edgeDistance([p[0],p[1]],stringer.cut.outline)<3))issue(`${stringer.label}: tread groove needs at least 3 mm to the stock edge. Increase stringer depth.`);
 };
 // Risers locate in the underside of the tread above, or in the intermediate
 // landing. The final upper-floor riser is supplied without a fictitious floor.
 if(s.withRisers)for(const riser of parts.filter(p=>p.kind==='riser')){
  const top=riser.origin[1]+riser.size[1];
  const receiver=parts.find(p=>(p.kind==='tread'||p.kind==='landing')&&JSON.stringify(p.transform)===JSON.stringify(riser.transform)&&Math.abs(p.origin[1]-top)<.001&&riser.origin[2]>=p.origin[2]&&riser.origin[2]+riser.size[2]<=p.origin[2]+p.size[2]);
  if(!receiver)continue;
  if(a.seatDepth>receiver.size[1]-6)issue(`${receiver.label}: reduce groove depth or increase thickness to leave at least 6 mm.`);
  riser.size[1]+=a.seatDepth;riser.cut.width+=a.seatDepth;riser.cut.outline=[[0,0],[boardWidth,0],[boardWidth,riser.cut.width],[0,riser.cut.width]];
  const x=Math.max(0,riser.origin[0]-receiver.origin[0]-a.clearance/2),right=Math.min(receiver.cut.length,riser.origin[0]+riser.size[0]-receiver.origin[0]+a.clearance/2);
  faceCut(receiver,`${riser.id}/seat`,x,riser.origin[2]-receiver.origin[2]-a.clearance/2,right-x,s.riserThickness+a.clearance,a.seatDepth,true);
 }
 for(const board of parts.filter(p=>p.kind==='tread'||p.kind==='riser')){
  const token=board.kind==='tread'?'/tread/':'/riser/',prefix=board.id.slice(0,board.id.lastIndexOf(token));
  for(const stringer of parts.filter(p=>p.kind==='stringer'&&p.id.startsWith(`${prefix}/stringer/`))){
   // The final riser is beyond the stringer end at the excluded finished floor.
   if(board.kind==='riser'&&board.origin[2]>=Math.max(...stringer.profile!.map(p=>p[0]))-margin)continue;
   housing(stringer,board);
  }
  if(board.kind!=='tread')continue;
  for(const side of ['left','right'] as const)for(const [i,z] of [a.fixingEndInset,board.cut.width-a.fixingEndInset].entries()){
   const id=`${board.id}/fixing/${side}/${i}`,left=side==='left';
   const prefix=board.id.slice(0,board.id.lastIndexOf('/tread/')),stringer=parts.find(p=>p.kind==='stringer'&&p.id===`${prefix}/stringer/${side}`)!,x=left?s.stringerThickness:s.width-s.stringerThickness;
   stringer.machining.holes.push({id:`${id}/screw`,group:id,panelId:stringer.id,kind:'pilot',axis:2,sign:left?-1:1,point:stairCutPoint(stringer,[x,board.origin[1]+a.boltHeight,board.origin[2]+z]),diameter:a.screwDiameter,depth:s.stringerThickness,through:true});
  }
 }
 for(const landing of parts.filter(p=>p.kind==='landing'))for(const [i,x] of [60,landing.cut.length-60].entries())for(const [j,z] of [s.nosing+s.riserThickness+60,landing.cut.width-60].entries())landing.machining.holes.push({id:`${landing.id}/site-support/${i}/${j}`,group:`${landing.id}/site-support/${i}/${j}`,panelId:landing.id,kind:'pilot',point:[x,z,0],axis:2,sign:1,diameter:a.screwDiameter,depth:landing.cut.thickness,through:true});
 // Relieve only enclosed, still-convex groove corners. An open end is
 // reachable by running the cutter off the board; a joined groove may already
 // clear the corner. Neither needs an extra ear cut into the remaining wall.
 for(const p of parts)for(const cut of p.machining.cuts){
  if(!cut.reliefs?.length)continue;
  const corners=cut.outline??[[cut.origin[0],cut.origin[1],0],[cut.origin[0]+cut.size[0],cut.origin[1],0],[cut.origin[0]+cut.size[0],cut.origin[1]+cut.size[1],0],[cut.origin[0],cut.origin[1]+cut.size[1],0]];
  const basic=p.machining.cuts.filter(c=>c.face===cut.face&&Math.abs(c.origin[2]-cut.origin[2])<.001&&Math.abs(c.size[2]-cut.size[2])<.001).flatMap(c=>pocketProfiles({...c,reliefs:[]},0,1));
  const union=clipping.union(basic[0],...basic.slice(1));
  cut.reliefs=cut.reliefs.filter(relief=>{
   const corner=corners.reduce((best,p)=>Math.hypot(p[0]-relief.center[0],p[1]-relief.center[1])<Math.hypot(best[0]-relief.center[0],best[1]-relief.center[1])?p:best,corners[0]);
   if(edgeDistance([corner[0],corner[1]],p.cut.outline)<.01)return false;
   const sample=circleProfile(corner[0],corner[1],.05),inside=clipping.intersection(sample,union),coverage=inside.reduce((sum,poly)=>sum+area(poly[0])-poly.slice(1).reduce((s,h)=>s+area(h),0),0)/area(sample[0]);
   return coverage<.4;
  });
 }
 for(const p of parts){
  for(const cut of p.machining.cuts){
   if(cut.size[2]>p.cut.thickness-6)issue(`${p.label}: increase thickness or reduce routed depth to leave at least 6 mm.`);
   if(p.kind!=='stringer'&&!cut.id.endsWith('/channel')){const [u,v]=cut.origin,[w,h]=cut.size;
    if(v<0||v+h>p.cut.width||u<-.001||u+w>p.cut.length+.001)issue(`${p.label}: groove/fixing recess extends past an unintended edge. Adjust fixing inset or slot size.`);
   }
  }
  for(let i=0;i<p.machining.cuts.length;i++)for(let j=i+1;j<p.machining.cuts.length;j++){
   const a=p.machining.cuts[i],b=p.machining.cuts[j],group=(id:string)=>id.slice(0,id.lastIndexOf('/'));
   if(a.id.includes('/fixing/')&&b.id.includes('/fixing/')&&group(a.id)===group(b.id)||p.kind==='stringer'&&(a.id.includes('/riser/')||b.id.includes('/riser/')))continue;
   const intersection=clipping.intersection(pocketProfiles(a,0,1),pocketProfiles(b,0,1));
   if(intersection.some(poly=>area(poly[0])>1e-4))issue(`${p.label}: unrelated grooves/fixing slots intersect. Increase fixing end inset, going or tread thickness.`);
  }
  for(const b of p.machining.holes){const point:StairPoint=[b.point[0],b.point[1]];
   if(edgeDistance(point,p.cut.outline)<b.diameter/2+3)issue(`${p.label}: bolt hole needs at least 3 mm to the outer edge. Adjust bolt height or increase stock depth.`);
  }
 }
 const bounds=parts.map(stairPartBounds),landing=base.landing?{...base.landing,footprint:[0,2].map(axis=>Math.max(...bounds.map(b=>b.max[axis]))-Math.min(...bounds.map(b=>b.min[axis]))) as [number,number]}:undefined;
 return {...base,parts,issues,...landing?{landing}:{}};
}
