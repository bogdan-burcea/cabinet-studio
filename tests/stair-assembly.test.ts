import {panelDisplayEdges} from '../src/viewport/part-mesh';
import {exportSheetStl} from '../src/cnc/stl';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import init from 'replicad-opencascadejs';
import {setOC,measureVolume,importSTEP} from 'replicad';
import * as THREE from 'three';
import {createStairs,setStairKind,evaluateStairs,stairPartPoint,type Stairs} from '../src/domain/stairs';
import {assemblySettings,evaluateStairAssembly,stairCutPoint,stairFromCutPoint,type PreparedStairPart} from '../src/rules/stair-assembly';
import {flattenStairParts,stairFlatPart} from '../src/cnc/stairs';
import {stairFlatGeometry} from '../src/viewport/stair-mesh';
import {planSheets} from '../src/cnc/layout';
import {sheetsForExport} from '../src/cnc/sheet-export';
import {buildSheetSolid,exportSheetStep} from '../src/cnc/step';
import {StairsStore} from '../src/commands/stairs-store';
import {serializeStairs,deserializeStairs,stairCutListCsv} from '../src/persistence/stairs';
import type {Vec3} from '../src/domain/cabinet';
const require=createRequire(import.meta.url);setOC(await init({wasmBinary:new Uint8Array(readFileSync(require.resolve('replicad-opencascadejs/wasm'))),print:()=>{}}));
const near=(a:number,b:number,tolerance=.0001)=>assert.ok(Math.abs(a-b)<tolerance,`${a} differs from ${b}`);
const patch=(s:Stairs,p:Partial<ReturnType<typeof assemblySettings>>):Stairs=>({...s,assembly:{...assemblySettings(s),...p}});
function meshVolume(g:THREE.BufferGeometry){const raw=g.index?g.toNonIndexed():g,at=raw.getAttribute('position');let sum=0;for(let i=0;i<at.count;i+=3){const p=new THREE.Vector3().fromBufferAttribute(at,i),q=new THREE.Vector3().fromBufferAttribute(at,i+1),r=new THREE.Vector3().fromBufferAttribute(at,i+2);sum+=p.dot(q.cross(r))/6;}if(raw!==g)raw.dispose();return Math.abs(sum);}
test('all layouts use housed stringers without cleats and one broad machining face per part',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const)for(const turn of ['left','right'] as const)for(const withRisers of [true,false]){
  let s=setStairKind(createStairs(),kind);s={...s,withRisers,...s.landing?{landing:{...s.landing,turn,afterRiser:7}}:{}};
  const base=evaluateStairs(s),kit=evaluateStairAssembly(s);assert.deepEqual(kit.issues,[]);assert.deepEqual(kit.parts.map(p=>p.id),base.parts.map(p=>p.id));assert.ok(!kit.parts.some(p=>p.kind==='cleat'));
  for(const p of kit.parts){const f=stairFlatPart(p);assert.equal(f.twoSided,false,p.label);assert.equal(f.edgeOperations,0,p.label);assert.ok(f.holes.every(b=>b.axis===f.normal&&b.sign===-f.face));assert.ok(f.cuts.filter(c=>c.size[2]<f.thickness).every(c=>c.face===f.face));
   const check:Vec3=[p.cut.length*.4,p.cut.width*.3,p.cut.thickness*.5],round=stairCutPoint(p,stairFromCutPoint(p,check));round.forEach((n,i)=>near(n,check[i]));
  }
  for(const stringer of kit.parts.filter(p=>p.kind==='stringer'))for(const bore of stringer.machining.holes){
   const board=kit.parts.find(p=>p.id===bore.group.split('/fixing/')[0])!,a=assemblySettings(s),rear=bore.group.endsWith('/1');
   const point=stairPartPoint(stringer,stairFromCutPoint(stringer,bore.point)),receivingPoint=stairPartPoint(board,[board.origin[0],board.origin[1]+a.boltHeight,board.origin[2]+(rear?board.cut.width-a.fixingEndInset:a.fixingEndInset)]);
   const next=[...bore.point] as Vec3;next[2]+=bore.sign;const axis=new THREE.Vector3(...stairPartPoint(stringer,stairFromCutPoint(stringer,next))).sub(new THREE.Vector3(...point)).normalize();
   near(new THREE.Vector3(...receivingPoint).sub(new THREE.Vector3(...point)).cross(axis).length(),0,.001);
   assert.ok(!board.machining.cuts.some(c=>c.id.includes('/fixing/')));
  }
 }
});
test('tread ends enter actual stringer grooves with unchanged fit clearance and cutter reliefs',()=>{
 const s={...createStairs(),withRisers:true},a=assemblySettings(s),kit=evaluateStairAssembly(s),tread=kit.parts.find(p=>p.kind==='tread')!,stringer=kit.parts.find(p=>p.kind==='stringer')!,seat=stringer.machining.cuts.find(c=>c.id.endsWith(tread.id))!;
 near(tread.origin[0],s.stringerThickness-a.seatDepth+a.clearance/2);near(tread.cut.length,s.width-2*s.stringerThickness+2*a.seatDepth-a.clearance);near(seat.size[2],a.seatDepth);
 const points=seat.outline!.map(p=>stairFromCutPoint(stringer,p));near(Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1]))-tread.size[1],a.clearance);near(Math.max(...points.map(p=>p[2]))-Math.min(...points.map(p=>p[2]))-tread.size[2],a.clearance);
 assert.ok(seat.reliefs!.length>0&&seat.reliefs!.length<=4);assert.ok(seat.reliefs!.every(r=>r.radius===a.cutterDiameter/2));
 assert.ok(stairCutListCsv(s).includes(tread.id));assert.ok(!stairCutListCsv(s).includes('cleat'));
});
test('unsafe groove/fixing edits cannot export or corrupt Undo/Redo; legacy data stays intact',()=>{
 const s=createStairs(),store=new StairsStore(s),valid=patch(s,{fixingInset:30});store.commit(valid);const revision=store.getSnapshot().revision;
 for(const invalid of [patch(valid,{fixingEndInset:140}),patch(valid,{boltHeight:3}),patch(valid,{screwDiameter:10}),{...valid,withRisers:true,treadThickness:12}]){
  assert.ok(evaluateStairAssembly(invalid).issues.length,JSON.stringify(invalid.assembly));assert.equal(flattenStairParts(invalid).length,0);assert.throws(()=>store.commit(invalid));assert.equal(store.getSnapshot().revision,revision);
 }
 store.undo();assert.deepEqual(store.getSnapshot().stairs,s);store.redo();assert.deepEqual(store.getSnapshot().stairs,valid);
 const {nutWidth,nutThickness,nutDepth,boltHeight,fixingInset,fixingEndInset,...legacy}=assemblySettings(s),old={...s,assembly:legacy};assert.deepEqual(deserializeStairs(serializeStairs(old)),old);assert.equal(JSON.parse(serializeStairs(old)).version,4);
 const legacyBad={...s,treadThickness:12,withRisers:true};assert.deepEqual(new StairsStore(legacyBad).getSnapshot().stairs,legacyBad);assert.ok(evaluateStairAssembly(legacyBad).issues.length);
});
test('grooved settings round-trip as version 5, with stable feature IDs and strict older-file support',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const){const s=patch(setStairKind(createStairs(),kind),{fixingInset:30,clearance:.3}),text=serializeStairs(s);assert.equal(JSON.parse(text).version,5);assert.deepEqual(deserializeStairs(text),s);
  const features=(s:Stairs)=>evaluateStairAssembly(s).parts.flatMap(p=>[p.id,...p.machining.holes.map(b=>b.id),...p.machining.cuts.map(c=>c.id)]);assert.deepEqual(features(deserializeStairs(text)),features(s));
  const doc=JSON.parse(text);assert.throws(()=>deserializeStairs(JSON.stringify({...doc,version:4})));assert.throws(()=>deserializeStairs(JSON.stringify({...doc,stairs:{...s,assembly:{...s.assembly,future:1}}})));
 }
});
test('preview mesh and CAD share actual grooves and stringer screw holes',()=>{
 const s={...createStairs(),risers:2,rise:350,withRisers:true},kit=evaluateStairAssembly(s);assert.deepEqual(kit.issues,[]);
 for(const kind of ['stringer','tread','riser'] as const){
  const source=kit.parts.find(p=>p.kind===kind)!,part=stairFlatPart(source),plan=planSheets([part],{},.2),model=sheetsForExport(plan.sheets),solid=buildSheetSolid(model.parts[0]),g=stairFlatGeometry(part);
  try{const volume=measureVolume(solid),preview=meshVolume(g);assert.ok(volume>0);near(preview/volume,1,.002);assert.ok(g.getAttribute('position').count>0);if(kind!=='riser')assert.ok(volume<part.width*part.height*part.thickness);}
  finally{solid.delete();g.dispose();}
 }
});

test('machined stair kits export named STEP and STL solids with the same removed volume',async()=>{
 const kit=evaluateStairAssembly({...createStairs(),risers:2,rise:350}),parts=kit.parts.map(stairFlatPart),plan=planSheets(parts,{},.2);assert.equal(plan.unplaced.length,0);
 const model=sheetsForExport(plan.sheets),expected=model.parts.reduce((sum,p)=>{const s=buildSheetSolid(p);try{return sum+measureVolume(s);}finally{s.delete();}},0);
 const text=await exportSheetStep(model);assert.match(text,/Tread/);const solid=await importSTEP(new Blob([text]));try{near(measureVolume(solid),expected,.01);}finally{solid.delete();}
 const bytes=await exportSheetStl(model),view=new DataView(bytes),n=view.getUint32(80,true);assert.equal(bytes.byteLength,84+n*50);let volume=0;
 for(let i=0;i<n;i++){const points=[0,1,2].map(j=>new THREE.Vector3(...[0,1,2].map(k=>view.getFloat32(84+i*50+12+j*12+k*4,true)) as Vec3));volume+=points[0].dot(points[1].cross(points[2]))/6;}
 near(Math.abs(volume)/expected,1,.002);
});

test('riser-groove cutter feasibility is checked separately from fit clearance',()=>{
 const s=patch({...createStairs(),withRisers:true,riserThickness:10},{cutterDiameter:12}),before=JSON.stringify(s),kit=evaluateStairAssembly(s);
 assert.ok(kit.issues.some(i=>i.includes('cutter diameter exceeds the routed groove width')));assert.equal(flattenStairParts(s).length,0);assert.equal(JSON.stringify(s),before);
 const fixed=patch(s,{cutterDiameter:6});assert.deepEqual(evaluateStairAssembly(fixed).issues,[]);assert.equal(assemblySettings(fixed).clearance,.2);
});

test('stair wire edges omit machining tessellation and cap diagonals like the box viewport',()=>{
 const kit=evaluateStairAssembly({...createStairs(),risers:2,rise:350}),part=stairFlatPart(kit.parts[0]),mesh=stairFlatGeometry(part),raw=new THREE.EdgesGeometry(mesh),edges=panelDisplayEdges(part.panel,mesh,part.cuts,part.holes);
 try{assert.ok(edges.getAttribute('position').count>0);assert.ok(edges.getAttribute('position').count<raw.getAttribute('position').count*.75);assert.ok(Array.from(edges.getAttribute('position').array).every(Number.isFinite));}finally{mesh.dispose();raw.dispose();edges.dispose();}
});

test('partial grooved overrides receive the new file version without losing retained legacy settings',()=>{
 const s=createStairs(),{nutWidth,nutThickness,nutDepth,boltHeight,fixingInset,fixingEndInset,...old}=assemblySettings(s),partial={...s,assembly:{...old,nutDepth:12}};
 const text=serializeStairs(partial);assert.equal(JSON.parse(text).version,5);assert.deepEqual(deserializeStairs(text),partial);assert.equal(assemblySettings(deserializeStairs(text)).nutWidth,nutWidth);
});
