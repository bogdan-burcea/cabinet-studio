import {evaluateStairs,validateStairs,stairPartBounds,type Stairs,type StairPlanning} from '../domain/stairs';
import {evaluateStairAssembly} from './stair-assembly';
export interface PlanBounds {minX:number;maxX:number;minZ:number;maxZ:number}
export function stairPlanBounds(stairs:Stairs):PlanBounds{const parts=evaluateStairs(stairs).parts.map(stairPartBounds);return {minX:Math.min(...parts.map(p=>p.min[0])),maxX:Math.max(...parts.map(p=>p.max[0])),minZ:Math.min(...parts.map(p=>p.min[2])),maxZ:Math.max(...parts.map(p=>p.max[2]))};}
function requiredOpening(s:Stairs,p:Pick<StairPlanning,'floorThickness'|'headroom'>){
 const boards=evaluateStairs(s).parts.filter(b=>b.kind==='tread'||b.kind==='landing').map(stairPartBounds),critical=boards.filter(b=>s.rise-p.floorThickness-b.max[1]<p.headroom),parts=critical.length?critical:boards.slice(-1);
 return {boards,required:{minX:Math.min(...parts.map(p=>p.min[0])),maxX:Math.max(...parts.map(p=>p.max[0])),minZ:Math.min(...parts.map(p=>p.min[2])),maxZ:Math.max(...parts.map(p=>p.max[2]))}};
}
export function defaultStairPlanning(s:Stairs):StairPlanning{
 const floorThickness=240,headroom=2000,{required:r}=requiredOpening(s,{floorThickness,headroom});
 return {openingWidth:Math.ceil(r.maxX-r.minX+100),openingLength:Math.ceil(r.maxZ-r.minZ+100),floorThickness,headroom,preferredRise:Math.max(80,Math.min(300,Math.round(s.rise/s.risers*10)/10)),preferredGoing:s.going};
}
/** Rectangular opening centred over the treads which need clearance. Ceiling
 * underside is a flat plane; no regional compliance or structural rating. */
export function reviewStairOpening(s:Stairs,p:StairPlanning=s.planning??defaultStairPlanning(s)){
 const {boards,required:r}=requiredOpening(s,p),width=r.maxX-r.minX,length=r.maxZ-r.minZ,cx=(r.minX+r.maxX)/2,cz=(r.minZ+r.maxZ)/2;
 const opening:PlanBounds={minX:cx-p.openingWidth/2,maxX:cx+p.openingWidth/2,minZ:cz-p.openingLength/2,maxZ:cz+p.openingLength/2};
 const outside=boards.filter(b=>b.min[0]<opening.minX-.001||b.max[0]>opening.maxX+.001||b.min[2]<opening.minZ-.001||b.max[2]>opening.maxZ+.001),minimum=outside.length?Math.min(...outside.map(b=>s.rise-p.floorThickness-b.max[1])):null;
 return {opening,required:r,width,length,fits:width<=p.openingWidth+.001&&length<=p.openingLength+.001,headroom:minimum};
}
export interface StairSuggestion {stairs:Stairs;rise:number;going:number;pitch:number;openingWidth:number;openingLength:number;score:number}
export function fitStairOpening(source:Stairs,p:StairPlanning):StairSuggestion[]{
 validateStairs({...source,planning:p});
 const possible:StairSuggestion[]=[];
 for(let risers=source.kind==='straight'?2:4;risers<=40;risers++){
  const h=source.rise/risers;if(h<=source.treadThickness)continue;
  let best:StairSuggestion|undefined;
  for(let split=source.kind==='straight'?0:2;split<=(source.kind==='straight'?0:risers-2);split++){
   const candidate=(going:number):Stairs=>({...source,risers,going,planning:{...p},...source.landing?{landing:{...source.landing,afterRiser:split}}:{}});
   const fits=(going:number)=>{try{return reviewStairOpening(candidate(going),p).fits;}catch{return false;}};
   if(!fits(100))continue;
   let lo=1000,hi=5000;while(lo<hi){const middle=Math.ceil((lo+hi)/2);if(fits(middle/10))lo=middle;else hi=middle-1;}
   const going=Math.min(Math.max(100,p.preferredGoing),lo/10),stairs=candidate(going),review=reviewStairOpening(stairs,p),score=Math.abs(h-p.preferredRise)/10+Math.abs(going-p.preferredGoing)/20+Math.abs(split-risers/2)*.001;
   if(!best||score<best.score)best={stairs,rise:h,going,pitch:Math.atan2(h,going)*180/Math.PI,openingWidth:review.width,openingLength:review.length,score};
  }
  if(best)possible.push(best);
 }
 return possible.sort((a,b)=>a.score-b.score||a.stairs.risers-b.stairs.risers).filter(s=>!evaluateStairAssembly(s.stairs).issues.length).slice(0,3);
}
