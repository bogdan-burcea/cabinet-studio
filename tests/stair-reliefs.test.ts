import test from 'node:test';
import assert from 'node:assert/strict';
import {createStairs,setStairKind} from '../src/domain/stairs';
import {evaluateStairAssembly,assemblySettings} from '../src/rules/stair-assembly';
import {serializeStairs} from '../src/persistence/stairs';
test('open-ended underside tread grooves have no unnecessary corner ears in any layout',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const){const s={...setStairKind(createStairs(),kind),withRisers:true},before=serializeStairs(s),kit=evaluateStairAssembly(s);assert.deepEqual(kit.issues,[]);
  const open=kit.parts.filter(p=>p.kind==='tread').flatMap(p=>p.machining.cuts);assert.ok(open.length);assert.ok(open.every(c=>!c.reliefs?.length));const enclosedLanding=kit.parts.filter(p=>p.kind==='landing').flatMap(p=>p.machining.cuts);assert.ok(enclosedLanding.every(c=>c.reliefs?.length===4));assert.equal(serializeStairs(s),before);
 }
});
test('enclosed tread housings keep all four useful reliefs, with cutter radius and nominal clearance unchanged',()=>{
 const s=createStairs(),a=assemblySettings(s),kit=evaluateStairAssembly(s);for(const p of kit.parts.filter(p=>p.kind==='stringer'))for(const cut of p.machining.cuts){assert.equal(cut.reliefs?.length,4);assert.ok(cut.reliefs!.every(r=>r.radius===a.cutterDiameter/2));assert.equal(cut.size[2],a.seatDepth);}assert.equal(a.clearance,.2);
});
test('intersecting tread/riser grooves remove redundant reliefs without changing housing outlines or part blanks',()=>{
 const open=createStairs(),closed={...open,withRisers:true},a=evaluateStairAssembly(open),b=evaluateStairAssembly(closed);
 for(const stringer of a.parts.filter(p=>p.kind==='stringer')){const next=b.parts.find(p=>p.id===stringer.id)!;assert.deepEqual(next.cut,stringer.cut);const reduced=next.machining.cuts.filter(c=>c.id.includes('/tread/')&&c.reliefs!.length<4);assert.ok(reduced.length);for(const c of stringer.machining.cuts){const same=next.machining.cuts.find(n=>n.id===c.id)!;assert.deepEqual(same.outline,c.outline);assert.deepEqual(same.size,c.size);}}
});
