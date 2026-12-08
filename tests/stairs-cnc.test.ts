import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import init from 'replicad-opencascadejs';
import {setOC,measureVolume,importSTEP} from 'replicad';
import {createStairs,setStairKind,evaluateStairs} from '../src/domain/stairs';
import {stairFlatPart} from '../src/cnc/stairs';
import {flatPreview,groupPartsByStock} from '../src/cnc/parts';
import {planSheets} from '../src/cnc/layout';
import {sheetForExport,sheetsForExport} from '../src/cnc/sheet-export';
import {buildSheetSolid,exportSheetStep} from '../src/cnc/step';
import {exportSheetStl} from '../src/cnc/stl';

const require=createRequire(import.meta.url);setOC(await init({wasmBinary:new Uint8Array(readFileSync(require.resolve('replicad-opencascadejs/wasm'))),print:()=>{}}));
const area=(points:readonly [number,number][])=>Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0))/2;
test('all stair layouts nest by stock thickness, preserve IDs and keep overlong stringers unplaced',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const){
  const kit=evaluateStairs(setStairKind(createStairs(),kind)),parts=kit.parts.map(stairFlatPart),plan=planSheets(parts,{},.2);
  assert.deepEqual(parts.map(p=>p.id),kit.parts.map(p=>p.id));assert.equal(groupPartsByStock(parts).size,2);
  assert.equal(plan.unplaced.length,parts.filter(p=>p.width>2420).length);
  assert.equal(plan.sheets.flatMap(s=>s.sheet.placements).length+plan.unplaced.length,parts.length);
  assert.ok(parts.every(p=>p.grain==='u'));assert.ok(plan.sheets.every(s=>s.sheet.placements.every(p=>p.part.thickness===s.thickness)));
 }
});
test('stringer STEP solids use the actual notched silhouette rather than their rectangular nesting blank',()=>{
 const kit=evaluateStairs(createStairs()),source=kit.parts[0],part=stairFlatPart(source),stock={width:6000,height:1220,margin:10,gap:8,rotate:true},plan=planSheets([part],{[part.stockKey]:stock},.2);
 assert.equal(plan.unplaced.length,0);const sheet=sheetForExport(plan.sheets[0].sheet,stock),solid=buildSheetSolid(sheet.parts[0]);
 try{assert.equal(solid.solids.length,1);assert.ok(Math.abs(measureVolume(solid)-area(source.cut.outline)*source.cut.thickness)<.5);assert.ok(measureVolume(solid)<source.cut.length*source.cut.width*source.cut.thickness);}finally{solid.delete();}
 const preview=flatPreview(part,1);assert.equal(preview.profile.length,1);assert.ok(Math.abs(area(preview.profile[0][0])-area(source.cut.outline))<.01);
});
test('nested stair sheets export together to named STEP components and millimetre STL',async()=>{
 const kit=evaluateStairs(setStairKind(createStairs(),'u-shaped')),parts=kit.parts.filter(p=>p.kind!=='stringer').slice(0,3).map(stairFlatPart),plan=planSheets(parts,{},.2),model=sheetsForExport(plan.sheets);
 const text=await exportSheetStep(model);assert.match(text,/MANIFOLD_SOLID_BREP/);assert.match(text,/Tread|tread/);
 const solid=await importSTEP(new Blob([text]));try{assert.ok(measureVolume(solid)>0);}finally{solid.delete();}
 const bytes=await exportSheetStl(model),count=new DataView(bytes).getUint32(80,true);assert.ok(count>0);assert.equal(bytes.byteLength,84+50*count);assert.match(new TextDecoder().decode(bytes.slice(0,80)),/millimetres/);
});
