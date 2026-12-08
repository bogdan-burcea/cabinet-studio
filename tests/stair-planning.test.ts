import test from 'node:test';
import assert from 'node:assert/strict';
import {createStairs,setStairKind,validateStairs} from '../src/domain/stairs';
import {defaultStairPlanning,reviewStairOpening,fitStairOpening} from '../src/rules/stair-planning';
import {evaluateStairAssembly} from '../src/rules/stair-assembly';
import {StairsStore} from '../src/commands/stairs-store';
import {serializeStairs,deserializeStairs} from '../src/persistence/stairs';
test('opening fit produces valid single-face kits for straight, L and U in either direction',()=>{
 for(const kind of ['straight','l-shaped','u-shaped'] as const)for(const turn of ['left','right'] as const){
  let s=setStairKind(createStairs(),kind);if(s.landing)s={...s,landing:{...s.landing,turn}};
  const saved=JSON.stringify(s),planning=defaultStairPlanning(s),results=fitStairOpening(s,planning);assert.equal(results.length,3);assert.equal(JSON.stringify(s),saved);
  assert.equal(results[0].stairs.risers,s.risers);assert.equal(results[0].going,s.going);
  for(const result of results){assert.equal(result.stairs.id,s.id);assert.equal(result.stairs.kind,s.kind);assert.equal(result.stairs.landing?.turn,s.landing?.turn);validateStairs(result.stairs);assert.deepEqual(evaluateStairAssembly(result.stairs).issues,[]);const review=reviewStairOpening(result.stairs);assert.ok(review.fits);assert.ok(review.headroom===null||review.headroom>=planning.headroom-.01);}
 }
});
test('narrow openings fail honestly, and reduced space changes the recommended going/count',()=>{
 const s=createStairs(),p=defaultStairPlanning(s);assert.deepEqual(fitStairOpening(s,{...p,openingWidth:500}),[]);
 const smaller={...p,openingLength:2800},results=fitStairOpening(s,smaller);assert.ok(results.length>0);assert.ok(!reviewStairOpening(s,smaller).fits);assert.ok(results.every(r=>reviewStairOpening(r.stairs,smaller).fits));assert.ok(results.some(r=>r.going<s.going||r.stairs.risers!==s.risers));
});
test('upper floor thickness and target headroom alter the required opening; lower steps can remain outside',()=>{
 const s=createStairs(),p=defaultStairPlanning(s),a=reviewStairOpening(s,p),b=reviewStairOpening(s,{...p,floorThickness:500}),c=reviewStairOpening(s,{...p,headroom:2400});assert.ok(b.length>a.length);assert.ok(c.length>a.length);assert.ok(a.headroom!==null&&a.headroom>=p.headroom);assert.equal(a.width,s.width);
});
test('applying a fitted layout is one transaction and opening inputs survive independent save/load',()=>{
 const s=setStairKind(createStairs(),'u-shaped'),store=new StairsStore(s),p={...defaultStairPlanning(s),openingLength:2300},options=fitStairOpening(s,p);assert.ok(options.length);
 store.commit(options[0].stairs);const next=store.getSnapshot().stairs,text=serializeStairs(next);assert.equal(JSON.parse(text).version,6);assert.deepEqual(deserializeStairs(text),next);store.undo();assert.deepEqual(store.getSnapshot().stairs,s);store.redo();assert.deepEqual(store.getSnapshot().stairs,next);
 const doc=JSON.parse(text);assert.throws(()=>deserializeStairs(JSON.stringify({...doc,version:5})));assert.throws(()=>deserializeStairs(JSON.stringify({...doc,stairs:{...next,planning:{...p,future:1}}})));
 for(const old of [s,createStairs()])assert.deepEqual(deserializeStairs(serializeStairs(old)),old);
});
test('invalid opening measurements never mutate a kit and fractional preferences remain supported',()=>{
 const s=createStairs(),p=defaultStairPlanning(s);for(const patch of [{openingWidth:NaN},{floorThickness:0},{headroom:Infinity},{preferredRise:70},{openingLength:10.01}])assert.throws(()=>fitStairOpening(s,{...p,...patch}));
 const results=fitStairOpening(s,{...p,preferredGoing:260.1});assert.equal(results[0].going,260.1);
});
