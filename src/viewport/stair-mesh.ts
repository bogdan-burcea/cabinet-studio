import {circleProfile} from '../geometry/cut-profiles';
import type {FlatPart} from '../cnc/parts';
import {panelDisplayGeometry} from './part-mesh';
/** All stair machining is normal to one broad face. Normalize boolean rings
 * before triangulation; CSG on the layered mesh created false cylinder caps. */
export function stairFlatGeometry(part:FlatPart){
 if(part.holes.some(b=>b.axis!==part.normal))throw Error('Stair drilling needs a broad-face setup.');
 const cuts=part.cuts.flatMap(cut=>[cut,...cut.outline?(cut.reliefs??[]).map((r,i)=>({...cut,id:`${cut.id}/relief/${i}`,reliefs:[],origin:[r.center[0]-r.radius,r.center[1]-r.radius,cut.origin[2]] as [number,number,number],size:[2*r.radius,2*r.radius,cut.size[2]] as [number,number,number],outline:circleProfile(r.center[0],r.center[1],r.radius)[0].map(([x,y])=>[x,y,cut.origin[2]] as [number,number,number])})):[]]);
 return panelDisplayGeometry(part.panel,cuts,part.holes,true);
}
