import test from 'node:test';
import assert from 'node:assert/strict';
import {createStairs,setStairKind,stairPartBounds} from '../src/domain/stairs';
import {evaluateStairAssembly} from '../src/rules/stair-assembly';
import {stairDimensionGuides} from '../src/viewport/stair-dimensions';
import {StairsStore} from '../src/commands/stairs-store';
test('essential dimensions measure flight width, finished floor height and actual run/depth',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const)for(const turn of ['left','right'] as const){
  let s=setStairKind(createStairs(),kind);if(s.landing)s={...s,landing:{...s.landing,turn}};
  const kit=evaluateStairAssembly(s),guides=stairDimensionGuides(s,kit);assert.equal(guides.length,3);
  for(const g of guides){assert.ok(g.a.concat(g.b).every(Number.isFinite));assert.ok(Math.abs(Math.hypot(...g.b.map((n,i)=>n-g.a[i]))-g.value)<1e-6);}
  assert.equal(guides[0].value,s.width);assert.equal(guides[1].value,s.rise);assert.equal(guides[2].editable,kind==='straight');
  if(kind==='straight')assert.equal(guides[2].value,s.going*(s.risers-1));else{const bs=kit.parts.map(stairPartBounds);assert.equal(guides[2].value,Math.max(...bs.map(b=>b.max[2]))-Math.min(...bs.map(b=>b.min[2])));}
 }
});
test('inline-equivalent dimension transactions keep IDs and reject invalid changes without losing history',()=>{
 const s=createStairs(),store=new StairsStore(s),ids=evaluateStairAssembly(s).parts.map(p=>p.id);store.commit({...s,width:1000,rise:2900});assert.deepEqual(evaluateStairAssembly(store.getSnapshot().stairs).parts.map(p=>p.id),ids);const revision=store.getSnapshot().revision;
 assert.throws(()=>store.commit({...store.getSnapshot().stairs,rise:100}));assert.equal(store.getSnapshot().revision,revision);store.undo();assert.deepEqual(store.getSnapshot().stairs,s);store.redo();assert.equal(store.getSnapshot().stairs.width,1000);
});
