import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createStairs,setStairKind} from '../src/domain/stairs';
import {evaluateStairAssembly,stairCutPoint} from '../src/rules/stair-assembly';
import {stairFlatPart} from '../src/cnc/stairs';
import {stairFlatGeometry} from '../src/viewport/stair-mesh';
import {panelDisplayGeometry} from '../src/viewport/part-mesh';
import {createCabinet} from '../src/domain/cabinet';
import {evaluate} from '../src/geometry/evaluate';
import {flattenParts} from '../src/cnc/parts';
function surfaceDepths(mesh:THREE.Mesh,p:{width:number;height:number;thickness:number},x:number,y:number){return new THREE.Raycaster(new THREE.Vector3(x-p.width/2,y-p.height/2,p.thickness/2+1),new THREE.Vector3(0,0,-1)).intersectObject(mesh).map(h=>h.distance);}
test('stair screw openings remain empty instead of displaying capped cylinders on either stringer',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const)for(const withRisers of [true,false]){
  const s={...setStairKind(createStairs(),kind),withRisers},kit=evaluateStairAssembly(s);
  for(const source of kit.parts.filter(p=>p.kind==='stringer')){
   const part=stairFlatPart(source),g=stairFlatGeometry(part),material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mesh=new THREE.Mesh(g,material);mesh.updateMatrixWorld();
   try{for(const bore of part.holes){assert.deepEqual(surfaceDepths(mesh,part,bore.point[0],bore.point[1]),[],source.label);const hits=surfaceDepths(mesh,part,bore.point[0]+bore.diameter,bore.point[1]);assert.ok(hits.length>=2,'The neighboring stringer material must still exist.');}}
   finally{g.dispose();material.dispose();}
  }
 }
});
test('long L-shaped tread/riser grooves retain their floor and side walls',()=>{
 const s={...createStairs(),withRisers:true},kit=evaluateStairAssembly(s);
 for(const source of kit.parts.filter(p=>p.kind==='stringer')){
  const part=stairFlatPart(source),g=stairFlatGeometry(part),m=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),mesh=new THREE.Mesh(g,m);mesh.updateMatrixWorld();
  try{for(const tread of kit.parts.filter(p=>p.kind==='tread')){
   const p=stairCutPoint(source,[source.origin[0],tread.origin[1]+tread.size[1]/2,tread.origin[2]+tread.size[2]/2]),hits=surfaceDepths(mesh,part,p[0],p[1]);
   const expected=source.id.endsWith('/left')?[11,41]:[1,31];assert.ok(expected.every(d=>hits.some(h=>Math.abs(h-d)<.002)),`${source.label}: missing groove floor or back face: ${hits}`);
  }}finally{g.dispose();m.dispose();}
 }
});
test('existing cabinet renderer keeps its original default mesh',()=>{
 for(const p of flattenParts(evaluate(createCabinet()))){const a=panelDisplayGeometry(p.panel,p.cuts,p.holes),b=panelDisplayGeometry(p.panel,p.cuts,p.holes,false);try{assert.deepEqual(a.getAttribute('position').array,b.getAttribute('position').array);}finally{a.dispose();b.dispose();}}
});
