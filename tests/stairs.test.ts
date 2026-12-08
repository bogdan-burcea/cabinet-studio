import {evaluateStairAssembly} from '../src/rules/stair-assembly';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createStairs,editStairs,evaluateStairs,validateStairs,setStairKind,stairPartBounds,stairPartPoint} from '../src/domain/stairs';
import {StairsStore} from '../src/commands/stairs-store';
import {serializeStairs,deserializeStairs,stairCutListCsv,stairPartSvg,STAIRS_AUTOSAVE_KEY} from '../src/persistence/stairs';
import {createCabinet} from '../src/domain/cabinet';
import {serialize,deserialize} from '../src/persistence/files';

const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,`${a} differs from ${b}`);
test('straight kit reaches finished floor with equal rises and one fewer tread',()=>{
 const s=createStairs(),kit=evaluateStairs(s),treads=kit.parts.filter(p=>p.kind==='tread'),stringers=kit.parts.filter(p=>p.kind==='stringer');
 assert.equal(kit.stepRise,175);assert.equal(kit.run,3900);assert.equal(treads.length,15);assert.equal(stringers.length,2);assert.equal(kit.parts.length,17);
 treads.forEach((p,i)=>{near(p.origin[1]+p.size[1],(i+1)*kit.stepRise);near(p.origin[2],i*s.going-s.nosing);assert.deepEqual(p.size,[900,32,280]);});
 near(treads.at(-1)!.origin[1]+s.treadThickness+kit.stepRise,s.rise);
 assert.deepEqual(stringers.map(p=>p.origin[0]),[0,860]);assert.deepEqual(stringers[0].cut,stringers[1].cut);
});
test('stringer template is a rigid rotation of the notched side profile and retains its exact seats',()=>{
 for(const risers of [2,8,16,24]){
  const s=editStairs(createStairs(),{rise:risers*175,risers}),kit=evaluateStairs(s),part=kit.parts[0],outline=part.cut.outline;
  assert.equal(kit.profile.length,outline.length);
  for(let i=0;i<outline.length;i++){
   const next=(i+1)%outline.length;
   near(Math.hypot(outline[next][0]-outline[i][0],outline[next][1]-outline[i][1]),Math.hypot(kit.profile[next][0]-kit.profile[i][0],kit.profile[next][1]-kit.profile[i][1]));
   assert.ok(outline[i].every(Number.isFinite));assert.ok(outline[i][0]>=0&&outline[i][0]<=part.cut.length+1e-6);assert.ok(outline[i][1]>=0&&outline[i][1]<=part.cut.width+1e-6);
  }
  for(let i=0;i<risers-1;i++){
   const y=(i+1)*kit.stepRise-s.treadThickness;
   assert.ok(kit.profile.some((p,k)=>p[0]===i*s.going&&Math.abs(p[1]-y)<1e-6&&Math.abs(kit.profile[(k+1)%kit.profile.length][1]-y)<1e-6),'Every tread has a matching horizontal stringer seat');
  }
  assert.ok(part.cut.width<=s.stringerDepth+1e-6);assert.ok(kit.remainingWeb>=20);
 }
});
test('optional risers fit between stringers and meet adjacent treads without solid overlap',()=>{
 const s=editStairs(createStairs(),{withRisers:true}),kit=evaluateStairs(s),risers=kit.parts.filter(p=>p.kind==='riser'),treads=kit.parts.filter(p=>p.kind==='tread');
 assert.equal(risers.length,s.risers);assert.equal(kit.parts.length,33);
 for(const [i,p] of risers.entries()){
  assert.equal(p.origin[0],s.stringerThickness);assert.equal(p.size[0],s.width-2*s.stringerThickness);
  near(p.origin[1],i*kit.stepRise);near(p.origin[1]+p.size[1],i===s.risers-1?s.rise:treads[i].origin[1]);
  for(const tread of treads)assert.equal([0,1,2].every(axis=>Math.min(p.origin[axis]+p.size[axis],tread.origin[axis]+tread.size[axis])-Math.max(p.origin[axis],tread.origin[axis])>1e-6),false,'Risers must not intersect tread solids');
 }
});
test('dimension edits and toggling risers preserve existing part identities and the source kit',()=>{
 const s=createStairs(),saved=serializeStairs(s),before=evaluateStairs(s),next=editStairs(s,{going:280,width:1000,withRisers:true}),after=evaluateStairs(next);
 assert.deepEqual(after.parts.filter(p=>p.kind!=='riser').map(p=>p.id),before.parts.map(p=>p.id));assert.equal(serializeStairs(s),saved);
 const smaller=evaluateStairs(editStairs(next,{risers:15}));assert.deepEqual(smaller.parts.filter(p=>p.kind==='tread').map(p=>p.id),before.parts.filter(p=>p.kind==='tread').slice(0,14).map(p=>p.id));
});
test('invalid dimensions, unsupported fields and infeasible stringer notches are rejected',()=>{
 const s=createStairs();
 for(const patch of [{risers:16.5},{rise:NaN},{width:Infinity},{going:0},{stringerDepth:100},{width:300,stringerThickness:100},{risers:40,rise:200},{treadThickness:0},{withRisers:'yes'},{nosing:10.01}])assert.throws(()=>validateStairs({...s,...patch}));
 assert.throws(()=>editStairs(s,{stringerDepth:100}),/Increase stringer depth/);
 assert.throws(()=>validateStairs({...s,futureJoinery:'data'}),/Unsupported/);
});
test('stair transactions retain history on rejected edits and correctly branch Undo/Redo',()=>{
 const s=createStairs(),store=new StairsStore(s),next=editStairs(s,{width:1000,withRisers:true});store.commit(next);const revision=store.getSnapshot().revision;
 assert.throws(()=>store.commit({...next,risers:1}));assert.equal(store.getSnapshot().revision,revision);assert.deepEqual(store.getSnapshot().stairs,next);
 store.undo();assert.deepEqual(store.getSnapshot().stairs,s);store.redo();assert.deepEqual(store.getSnapshot().stairs,next);
 store.undo();store.commit(editStairs(s,{going:280}));assert.equal(store.getSnapshot().canRedo,false);
 const imported=deserializeStairs(serializeStairs(next));store.commit(imported);store.undo();assert.equal(store.getSnapshot().stairs.going,280);store.redo();assert.deepEqual(store.getSnapshot().stairs,next);
});
test('stairs files round-trip independently and reject future or cabinet formats without stripping data',()=>{
 const s=editStairs(createStairs(),{withRisers:true}),text=serializeStairs(s);assert.deepEqual(deserializeStairs(text),s);
 assert.equal(STAIRS_AUTOSAVE_KEY,'wemakebox.stairs.v1');
 for(const patch of [{version:2},{format:'wemakebox-assembly'},{future:'retained'}])assert.throws(()=>deserializeStairs(JSON.stringify({...JSON.parse(text),...patch})),/Unsupported/);
 assert.throws(()=>deserializeStairs(JSON.stringify({...JSON.parse(text),stairs:{...s,extra:true}})),/Unsupported/);
 const cabinet=createCabinet(),cabinetText=serialize(cabinet);assert.throws(()=>deserializeStairs(cabinetText));assert.throws(()=>deserialize(text));assert.deepEqual(deserialize(cabinetText),cabinet);
});
test('cut list and 1:1 millimetre templates use actual part profiles, stock thickness and stable IDs',()=>{
 const s=editStairs(createStairs(),{withRisers:true}),kit=evaluateStairAssembly(s),csv=stairCutListCsv(s);
 assert.equal(csv.split('\n').length,kit.parts.length+1);
 for(const part of kit.parts){
  assert.ok(csv.includes(`${part.cut.length},${part.cut.width},${part.cut.thickness},${part.id}`));
  const svg=stairPartSvg(part);assert.ok(svg.includes(`width="${part.cut.length}mm" height="${part.cut.width}mm"`));assert.ok(svg.includes(part.cut.outline.map(p=>p.join(',')).join(' ')));assert.ok(!/NaN|Infinity/.test(svg));
 }
});

test('L-shaped flights share equal rises with a level landing and four notched stringers',()=>{
 const s=setStairKind(createStairs(),'l-shaped'),kit=evaluateStairs(s);
 assert.deepEqual(s.landing,{afterRiser:8,depth:900,turn:'right'});assert.equal(kit.parts.filter(p=>p.kind==='stringer').length,4);
 assert.equal(kit.parts.filter(p=>p.kind==='tread').length,14);assert.equal(kit.parts.filter(p=>p.kind==='landing').length,1);assert.equal(kit.parts.length,19);
 assert.equal(kit.landing!.height,1400);assert.equal(kit.landing!.lowerRun,1820);assert.equal(kit.landing!.upperRun,1820);
 const landing=kit.parts.find(p=>p.kind==='landing')!;near(landing.origin[1]+landing.size[1],kit.landing!.height);
 const treads=kit.parts.filter(p=>p.kind==='tread'),levels=[...treads.map(p=>stairPartBounds(p).max[1]),stairPartBounds(landing).max[1]].sort((a,b)=>a-b);
 assert.deepEqual(levels,Array.from({length:15},(_,i)=>(i+1)*175));near(levels.at(-1)!+kit.stepRise,s.rise);
 for(const part of kit.parts.filter(p=>p.kind==='stringer'))assert.ok(part.profile?.length);
});

test('left and right turns mirror placement while preserving every cut, identity and upper-flight height',()=>{
 const right=setStairKind(createStairs(),'l-shaped'),left=editStairs(right,{landing:{...right.landing!,turn:'left'}}),a=evaluateStairs(right),b=evaluateStairs(left);
 assert.deepEqual(a.parts.map(p=>p.id),b.parts.map(p=>p.id));assert.deepEqual(a.parts.map(p=>p.cut),b.parts.map(p=>p.cut));assert.deepEqual(a.landing!.footprint,b.landing!.footprint);
 for(const p of a.parts.filter(p=>p.transform)){
  const q=b.parts.find(q=>q.id===p.id)!,pa=stairPartBounds(p),pb=stairPartBounds(q);
  // Side labels are relative to each flight: the pair swaps under reflection.
  if(p.kind==='stringer')continue;
  near(pa.min[0],right.width-pb.max[0]);near(pa.max[0],right.width-pb.min[0]);near(pa.min[2],pb.min[2]);near(pa.max[2],pb.max[2]);near(pa.max[1],pb.max[1]);
  const origin=stairPartPoint(p,[0,0,0]),x=stairPartPoint(p,[1,0,0]),z=stairPartPoint(p,[0,0,1]);
  near((x[0]-origin[0])*(z[2]-origin[2])-(x[2]-origin[2])*(z[0]-origin[0]),1);
 }
});

test('corner boards stay clear with closed risers, both turn directions, unequal flights and deeper landings',()=>{
 for(const turn of ['left','right'] as const)for(const afterRiser of [2,7,14])for(const extraDepth of [0,400]){
  const s=setStairKind(createStairs(),'l-shaped'),next=editStairs(s,{withRisers:true,landing:{afterRiser,depth:s.width+extraDepth,turn}}),kit=evaluateStairs(next),boards=kit.parts.filter(p=>p.kind!=='stringer');
  assert.equal(kit.parts.filter(p=>p.kind==='riser').length,next.risers);
  for(let i=0;i<boards.length;i++)for(let j=i+1;j<boards.length;j++){
   const a=stairPartBounds(boards[i]),b=stairPartBounds(boards[j]);
   assert.equal([0,1,2].every(axis=>Math.min(a.max[axis],b.max[axis])-Math.max(a.min[axis],b.min[axis])>1e-6),false,`${turn} split ${afterRiser}: ${boards[i].label} intersects ${boards[j].label}`);
  }
  const closing=kit.parts.find(p=>p.id.endsWith(`/lower/riser/${afterRiser}`))!;near(stairPartBounds(closing).max[1],kit.landing!.height-next.treadThickness);
 }
});

test('fractional derived landing heights retain equal steps and exact per-flight templates',()=>{
 const s=setStairKind(editStairs(createStairs(),{risers:17}),'l-shaped'),kit=evaluateStairs(s),upper=kit.parts.filter(p=>p.transform&&p.kind==='tread');
 near(kit.landing!.height,s.landing!.afterRiser*s.rise/s.risers);
 upper.forEach((p,i)=>near(stairPartBounds(p).max[1],(s.landing!.afterRiser+i+1)*s.rise/s.risers));
 const last=upper.at(-1)!;near(stairPartBounds(last).max[1]+kit.stepRise,s.rise);
 for(const p of kit.parts){assert.ok(stairPartSvg(p).includes(p.cut.outline.map(p=>p.join(',')).join(' ')));assert.ok(!/NaN|Infinity/.test(stairPartSvg(p)));}
});

test('turn, split and landing edits keep identities and support one-step undo and file round trips',()=>{
 const straight=createStairs(),store=new StairsStore(straight),l=setStairKind(straight,'l-shaped');store.commit(l);
 const next=editStairs(l,{landing:{afterRiser:6,depth:1100,turn:'left'}});store.commit(next);store.undo();assert.deepEqual(store.getSnapshot().stairs,l);store.undo();assert.deepEqual(store.getSnapshot().stairs,straight);store.redo();store.redo();assert.deepEqual(store.getSnapshot().stairs,next);
 const doc=JSON.parse(serializeStairs(next));assert.equal(doc.version,2);assert.deepEqual(deserializeStairs(JSON.stringify(doc)),next);
 assert.throws(()=>deserializeStairs(JSON.stringify({...doc,version:1})),/Unsupported/);assert.throws(()=>deserializeStairs(JSON.stringify({...doc,version:3})),/Unsupported/);
 assert.equal(JSON.parse(serializeStairs(straight)).version,1);assert.deepEqual(deserializeStairs(serializeStairs(straight)),straight);
 assert.deepEqual(evaluateStairs(setStairKind(l,'straight')),evaluateStairs(straight));
 const csv=stairCutListCsv(next);assert.ok(csv.includes('Quarter-turn landing'));assert.ok(csv.includes('/lower/stringer/left'));assert.ok(csv.includes('/upper/stringer/left'));
});

test('invalid landing layouts are rejected atomically with actionable correction messages',()=>{
 const straight=createStairs(),l=setStairKind(straight,'l-shaped'),store=new StairsStore(l),before=serializeStairs(l);
 for(const landing of [{...l.landing!,afterRiser:1},{...l.landing!,afterRiser:15},{...l.landing!,afterRiser:4.5},{...l.landing!,depth:899},{...l.landing!,depth:NaN},{...l.landing!,turn:'around'},{...l.landing!,extra:1}])assert.throws(()=>store.commit({...l,landing} as typeof l));
 assert.equal(serializeStairs(store.getSnapshot().stairs),before);assert.equal(store.getSnapshot().canUndo,false);
 assert.throws(()=>setStairKind(editStairs(straight,{risers:2}),'l-shaped'),/at least four/);
 assert.throws(()=>editStairs(l,{risers:8}),/Landing after riser/);
 assert.throws(()=>editStairs(l,{width:1000}),/Increase the landing depth/);
});

test('pre-U straight and L-shaped geometry retain their frozen complete output',()=>{
 const base={...createStairs(),id:'stairs-preserved'},l=setStairKind(editStairs(base,{rise:2810,risers:17,withRisers:true}),'l-shaped');
 // Captured before adding U-shaped construction; never regenerate to mask a regression.
 const cases=[
  [base,'a6384ae17080c86913d3ce6d5e1491f9455109151f9b8fde375c1bb01fd0be42'],
  [editStairs(l,{landing:{afterRiser:7,depth:1100,turn:'right'}}),'fd0b4f58578023bcbca43035b7897fecd6707edcdaf654cb5fe0f7fb4ba2d353'],
  [editStairs(l,{landing:{afterRiser:7,depth:1100,turn:'left'}}),'74db2dcdf613c086a8280228f0184314dfb3b9d4471b592b82230ec94222af20'],
 ] as const;
 for(const [stairs,expected] of cases)assert.equal(createHash('sha256').update(JSON.stringify(evaluateStairs(stairs))).digest('hex'),expected);
});

test('U-shaped stairs return parallel over a half-turn landing with equal finished rises',()=>{
 const s=setStairKind(createStairs(),'u-shaped'),kit=evaluateStairs(s),landing=kit.parts.find(p=>p.kind==='landing')!;
 assert.deepEqual(s.landing,{afterRiser:8,depth:900,turn:'right',gap:100});
 assert.equal(kit.parts.filter(p=>p.kind==='stringer').length,4);assert.equal(kit.parts.filter(p=>p.kind==='tread').length,14);assert.equal(kit.parts.length,19);
 assert.deepEqual(landing.cut,{length:1900,width:920,thickness:32,outline:[[0,0],[1900,0],[1900,920],[0,920]]});assert.equal(landing.label,'Half-turn landing');
 assert.deepEqual(kit.landing!.footprint,[1900,2740]);
 const upper=kit.parts.filter(p=>p.transform),boards=upper.filter(p=>p.kind==='tread');
 assert.ok(upper.every(p=>p.transform!.rotation===180));
 const levels=[...kit.parts.filter(p=>p.kind==='tread').map(p=>stairPartBounds(p).max[1]),stairPartBounds(landing).max[1]].sort((a,b)=>a-b);
 assert.deepEqual(levels,Array.from({length:15},(_,i)=>(i+1)*175));near(levels.at(-1)!+kit.stepRise,s.rise);
 assert.ok(stairPartBounds(boards[1]).max[2]<stairPartBounds(boards[0]).max[2],'The return flight must ascend in the opposite direction');
 const origin=stairPartPoint(boards[0],[0,0,0]),x=stairPartPoint(boards[0],[1,0,0]),z=stairPartPoint(boards[0],[0,0,1]);near((x[0]-origin[0])*(z[2]-origin[2])-(x[2]-origin[2])*(z[0]-origin[0]),1);
});

test('U-shaped boards remain clear at zero and larger gaps, both returns and unequal flight splits',()=>{
 for(const turn of ['left','right'] as const)for(const afterRiser of [2,7,14])for(const gap of [0,100,650]){
  const u=setStairKind(createStairs(),'u-shaped'),s=editStairs(u,{withRisers:true,landing:{afterRiser,depth:1100,turn,gap}}),kit=evaluateStairs(s),boards=kit.parts.filter(p=>p.kind!=='stringer');
  for(let i=0;i<boards.length;i++)for(let j=i+1;j<boards.length;j++){
   const a=stairPartBounds(boards[i]),b=stairPartBounds(boards[j]);assert.equal([0,1,2].every(axis=>Math.min(a.max[axis],b.max[axis])-Math.max(a.min[axis],b.min[axis])>1e-6),false,`${turn} split ${afterRiser}, gap ${gap}: ${boards[i].label} intersects ${boards[j].label}`);
  }
  const lower=kit.parts.find(p=>p.id.endsWith('/lower/tread/1'))!,upper=kit.parts.find(p=>p.id.endsWith('/upper/tread/1'))!,a=stairPartBounds(lower),b=stairPartBounds(upper);
  near(turn==='right'?b.min[0]-a.max[0]:a.min[0]-b.max[0],gap);near(kit.landing!.height,afterRiser*kit.stepRise);
  assert.equal(kit.parts.filter(p=>p.kind==='riser').length,s.risers);assert.equal(kit.parts.length,35);
 }
});

test('U return direction preserves cuts and IDs while the gap changes only the landing blank',()=>{
 const u=setStairKind(createStairs(),'u-shaped'),a=evaluateStairs(u),left=evaluateStairs(editStairs(u,{landing:{...u.landing!,turn:'left'}}));
 assert.deepEqual(a.parts.map(p=>[p.id,p.cut]),left.parts.map(p=>[p.id,p.cut]));assert.deepEqual(a.landing!.footprint,left.landing!.footprint);
 for(const p of a.parts.filter(p=>p.kind!=='stringer')){
  const q=left.parts.find(q=>q.id===p.id)!,b=stairPartBounds(p),c=stairPartBounds(q);near(b.min[0],u.width-c.max[0]);near(b.max[0],u.width-c.min[0]);near(b.min[2],c.min[2]);near(b.max[1],c.max[1]);
 }
 const wider=evaluateStairs(editStairs(u,{landing:{...u.landing!,gap:350}}));
 for(const p of a.parts.filter(p=>p.kind!=='landing'))assert.deepEqual(wider.parts.find(q=>q.id===p.id)!.cut,p.cut);
 assert.equal(wider.parts.find(p=>p.kind==='landing')!.cut.length,2150);
});

test('U-shaped kits keep history, versioned files and full-size templates independent of older layouts',()=>{
 const s=createStairs(),l=setStairKind(s,'l-shaped'),u=setStairKind(l,'u-shaped'),store=new StairsStore(l);store.commit(u);
 const changed=editStairs(u,{landing:{afterRiser:6,depth:1000,turn:'left',gap:250}});store.commit(changed);store.undo();assert.deepEqual(store.getSnapshot().stairs,u);store.undo();assert.deepEqual(store.getSnapshot().stairs,l);store.redo();store.redo();assert.deepEqual(store.getSnapshot().stairs,changed);
 assert.equal(JSON.parse(serializeStairs(changed)).version,3);assert.deepEqual(deserializeStairs(serializeStairs(changed)),changed);
 for(const old of [s,l])assert.deepEqual(deserializeStairs(serializeStairs(old)),old);
 assert.deepEqual(setStairKind(u,'l-shaped'),l);assert.deepEqual(setStairKind(u,'straight'),s);
 const kit=evaluateStairAssembly(changed),csv=stairCutListCsv(changed);assert.equal(csv.split('\n').length,kit.parts.length+1);assert.ok(csv.includes('Half-turn landing'));
 for(const p of kit.parts){const svg=stairPartSvg(p);assert.ok(svg.includes(`width="${p.cut.length}mm" height="${p.cut.width}mm"`));assert.ok(svg.includes(p.cut.outline.map(p=>p.join(',')).join(' ')));}
});

test('invalid U flight gaps and incompatible file versions preserve the valid kit',()=>{
 const u=setStairKind(createStairs(),'u-shaped'),store=new StairsStore(u),before=serializeStairs(u);
 for(const gap of [-1,2000.1,NaN,Infinity,'100',undefined,10.01])assert.throws(()=>store.commit({...u,landing:{...u.landing!,gap}} as typeof u),/Flight gap/);
 assert.equal(serializeStairs(store.getSnapshot().stairs),before);assert.equal(store.getSnapshot().canUndo,false);
 const doc=JSON.parse(before);for(const version of [1,2,4])assert.throws(()=>deserializeStairs(JSON.stringify({...doc,version})),/Unsupported/);
 assert.throws(()=>validateStairs({...u,landing:{...u.landing!,extra:1}}),/Unsupported/);
});
