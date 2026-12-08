import {stairPartBounds,type Stairs,type StairKit} from '../domain/stairs';
import type {Vec3} from '../domain/cabinet';
export type StairDimensionKey='width'|'rise'|'depth';
export interface StairDimensionGuide {key:StairDimensionKey;label:string;suffix:string;value:number;editable:boolean;a:Vec3;b:Vec3;min:number;max:number}
/** Dimension actual flight width, finished floor height and overall footprint.
 * Only a straight flight's depth has an unambiguous mapping back to going. */
export function stairDimensionGuides(s:Stairs,kit:StairKit):StairDimensionGuide[]{
 const bounds=kit.parts.map(stairPartBounds),minX=Math.min(...bounds.map(b=>b.min[0])),maxX=Math.max(...bounds.map(b=>b.max[0])),minZ=Math.min(...bounds.map(b=>b.min[2])),maxZ=Math.max(...bounds.map(b=>b.max[2])),offset=100;
 return [
  {key:'width',label:'Stair width',suffix:'W',value:s.width,editable:true,a:[0,-offset,-s.nosing-offset],b:[s.width,-offset,-s.nosing-offset],min:300,max:2000},
  {key:'rise',label:'Floor-to-floor height',suffix:'H',value:s.rise,editable:true,a:[minX-offset,0,minZ-offset],b:[minX-offset,s.rise,minZ-offset],min:200,max:6000},
  {key:'depth',label:s.kind==='straight'?'Total run':'Overall depth',suffix:s.kind==='straight'?'R':'D',value:s.kind==='straight'?kit.run:maxZ-minZ,editable:s.kind==='straight',a:[maxX+offset,-offset,s.kind==='straight'?0:minZ],b:[maxX+offset,-offset,s.kind==='straight'?kit.run:maxZ],min:100*(s.risers-1),max:500*(s.risers-1)},
 ];
}
