import {evaluateStairAssembly,type PreparedStairPart} from '../rules/stair-assembly';
import clipping from 'polygon-clipping';
import {type Stairs,type StairPart} from '../domain/stairs';
import type {Panel} from '../geometry/evaluate';
import {rectProfile} from '../geometry/cut-profiles';
import type {BackPocket} from '../rules/back-panel';
import type {FlatPart} from './parts';

/** Use the existing exact rectangular-blank-minus-cuts pipeline. The nesting
 * envelope follows the real grain-aligned blank; a long stringer is never split. */
export function stairFlatPart(part:StairPart):FlatPart{
 const {length,width,thickness,outline}=part.cut,size:[number,number,number]=[length,width,thickness],center:[number,number,number]=[length/2,width/2,thickness/2];
 const panel:Panel={id:part.id,label:part.label,role:part.kind==='stringer'?(part.id.endsWith('/right')?'right':'left'):part.kind==='riser'?'back':'shelf',orientation:'xy',materialRole:'carcass',provenance:part.id,size,center,coreSize:size,coreCenter:center,edges:[],materialId:`generic-panel-${thickness}`,materialRevision:'1',finish:{id:'unspecified',revision:'1'},grain:'u'};
 const ring=[...outline,outline[0]],outside=clipping.difference(rectProfile(0,0,length,width),[ring]);
 const cuts:BackPocket[]=outside.map((polygon,i)=>{
  if(polygon.length!==1)throw Error(`${part.label}: the outer profile needs review before machining.`);
  const points=polygon[0],x=Math.min(...points.map(p=>p[0])),y=Math.min(...points.map(p=>p[1]));
  return {id:`${part.id}/outline/${i}`,panelId:part.id,axis:2,face:1,kind:'front-profile',origin:[x,y,0],size:[Math.max(...points.map(p=>p[0]))-x,Math.max(...points.map(p=>p[1]))-y,thickness],outline:points.map(p=>[p[0],p[1],0])};
 });
 const machining=(part as PreparedStairPart).machining,holes=machining?.holes??[];
 cuts.push(...machining?.cuts??[]);
 const faces=new Set<1|-1>([...holes.filter(b=>b.axis===2&&b.depth<thickness-1e-6).map(b=>b.sign===-1?1 as const:-1 as const),...cuts.filter(c=>c.size[2]<thickness-1e-6).map(c=>c.face)]);
 const face:1|-1=faces.size===1?[...faces][0]:holes.find(b=>b.axis===2)?.sign===1?-1:1;
 return {id:part.id,label:part.label,panel,width:length,height:width,thickness,material:`Generic stair stock · ${thickness} mm`,stockKey:JSON.stringify(['stairs','generic-stock',thickness]),grain:'u',u:0,v:1,normal:2,face,twoSided:faces.size>1,edgeOperations:holes.filter(b=>b.axis!==2).length,holes,cuts};
}
export function flattenStairParts(stairs:Stairs):FlatPart[]{const kit=evaluateStairAssembly(stairs);return kit.issues.length?[]:kit.parts.map(stairFlatPart);}
