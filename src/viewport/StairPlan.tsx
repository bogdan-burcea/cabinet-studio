import {useId,useRef} from 'react';
import {stairPartBounds,stairPartPoint,type Stairs,type StairKit,type StairPart} from '../domain/stairs';
import {reviewStairOpening} from '../rules/stair-planning';
import {downloadStairFile} from '../persistence/stairs';
import {Button} from '../ui/components';
const n=(x:number)=>Math.round(x*10)/10;
export function StairPlan(p:{stairs:Stairs;kit:StairKit;selected:string;onSelect(id:string):void}){
 const svg=useRef<SVGSVGElement>(null),arrow=useId().replaceAll(':',''),bounds=p.kit.parts.map(stairPartBounds),minX=Math.min(...bounds.map(b=>b.min[0])),maxX=Math.max(...bounds.map(b=>b.max[0])),minZ=Math.min(...bounds.map(b=>b.min[2])),maxZ=Math.max(...bounds.map(b=>b.max[2])),review=p.stairs.planning?reviewStairOpening(p.stairs):null,opening=review?.opening;
 const extent=Math.max(maxX-minX,maxZ-minZ,opening?opening.maxX-opening.minX:0,opening?opening.maxZ-opening.minZ:0),font=extent/44,pad=font*5,x0=Math.min(minX,opening?.minX??minX)-pad,z0=Math.min(minZ,opening?.minZ??minZ)-pad,x1=Math.max(maxX,opening?.maxX??maxX)+pad,z1=Math.max(maxZ,opening?.maxZ??maxZ)+pad;
 const point=([x,,z]:number[])=>`${x},${-z}`,boardPoints=(part:StairPart)=>[[part.origin[0],0,part.origin[2]],[part.origin[0]+part.size[0],0,part.origin[2]],[part.origin[0]+part.size[0],0,part.origin[2]+part.size[2]],[part.origin[0],0,part.origin[2]+part.size[2]]].map(v=>point(stairPartPoint(part,v as [number,number,number]))).join(' ');
 const treads=p.kit.parts.filter(p=>p.kind==='tread'||p.kind==='landing').sort((a,b)=>stairPartBounds(a).max[1]-stairPartBounds(b).max[1]),route=treads.map(part=>{const b=stairPartBounds(part);return [(b.min[0]+b.max[0])/2,0,(b.min[2]+b.max[2])/2];});
 const dimension=(a:[number,number],b:[number,number],label:string,vertical=false)=><g className="stairs-plan-dimension" fill="currentColor" stroke="currentColor" strokeWidth={extent/1600}><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}/>{[a,b].map(([x,y],i)=><line key={i} x1={x-(vertical?font/3:0)} x2={x+(vertical?font/3:0)} y1={y-(vertical?0:font/3)} y2={y+(vertical?0:font/3)}/>)}<text stroke="none" x={(a[0]+b[0])/2+(vertical?-font*.6:0)} y={(a[1]+b[1])/2+(vertical?0:-font*.5)} textAnchor="middle" transform={vertical?`rotate(-90 ${(a[0]+b[0])/2-font*.6} ${(a[1]+b[1])/2})`:undefined}>{label}</text></g>;
 function download(){if(svg.current)downloadStairFile(new XMLSerializer().serializeToString(svg.current),'WeMakeBox.stairs-plan.svg','image/svg+xml');}
 return <div className="stairs-plan-stage"><svg ref={svg} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Dimensioned stair plan" viewBox={`${x0} ${-z1} ${x1-x0} ${z1-z0}`} fontFamily="Market Sans,Arial,sans-serif" fontSize={font} style={{color:'#444',background:'#fff'}}>
  <title>Stair plan · dimensions in millimetres</title><desc>Floor-to-floor {p.stairs.rise} mm. {p.stairs.risers} equal risers, going {p.stairs.going} mm. Rectangular opening is a geometric headroom estimate, not a compliance certificate.</desc>
  <defs><marker id={arrow} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill="#555"/></marker></defs>
  {opening&&<g><rect x={opening.minX} y={-opening.maxZ} width={opening.maxX-opening.minX} height={opening.maxZ-opening.minZ} fill="#f1f3f5" fillOpacity=".7" stroke="#69757b" strokeWidth={extent/1200} strokeDasharray={`${font/2} ${font/3}`}/><text x={opening.minX} y={-opening.maxZ-font*.7}>Opening {p.stairs.planning!.openingWidth} × {p.stairs.planning!.openingLength}</text></g>}
  {p.kit.parts.filter(p=>p.kind==='stringer').map(part=><polygon key={part.id} points={boardPoints(part)} fill="#d5d9dc" stroke="#606a70" strokeWidth={extent/1500} onClick={()=>p.onSelect(part.id)}/>)}
  {treads.map((part,i)=>{const b=stairPartBounds(part);return <g key={part.id} role="button" tabIndex={0} aria-label={`Select ${part.label} in plan`} onClick={()=>p.onSelect(part.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();p.onSelect(part.id);}}}><polygon points={boardPoints(part)} fill={p.selected===part.id?'#dce4e9':'#fff'} fillOpacity=".94" stroke={p.selected===part.id?'#111':'#69757b'} strokeWidth={extent/(p.selected===part.id?550:1500)}/><text x={(b.min[0]+b.max[0])/2-font*1.1} y={-(b.min[2]+b.max[2])/2+font/3} textAnchor="middle">{i+1}</text></g>;})}
  <polyline points={route.map(point).join(' ')} fill="none" stroke="#555" strokeWidth={extent/1200} strokeDasharray={`${font/3} ${font/4}`} markerEnd={`url(#${arrow})`} pointerEvents="none"/>
  {dimension([minX,-minZ+font*2.5],[maxX,-minZ+font*2.5],`${n(maxX-minX)} overall`)}
  {dimension([minX-font*2.5,-minZ],[minX-font*2.5,-maxZ],`${n(maxZ-minZ)} overall`,true)}
  <text x={maxX} y={-minZ+font*4} textAnchor="end">{p.stairs.width} stair width · {p.stairs.going} going · {n(p.kit.stepRise)} rise · UP →</text>
 </svg><div className="stairs-plan-download"><Button onClick={download}>Download 2D plan</Button></div></div>;
}
