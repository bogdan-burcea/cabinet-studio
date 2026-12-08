import type {Vec3} from './cabinet';

export type StairPoint=[number,number];
export interface StairPlanning {openingWidth:number;openingLength:number;floorThickness:number;headroom:number;preferredRise:number;preferredGoing:number}
export const stairPlanningLimits={openingWidth:{min:300,max:10000},openingLength:{min:300,max:15000},floorThickness:{min:50,max:1000},headroom:{min:500,max:3000},preferredRise:{min:80,max:300},preferredGoing:{min:100,max:500}} as const;
export interface Stairs {
 id:string;kind:'straight'|'l-shaped'|'u-shaped';rise:number;going:number;width:number;risers:number;
 treadThickness:number;stringerThickness:number;stringerDepth:number;
 nosing:number;withRisers:boolean;riserThickness:number;
 planning?:StairPlanning;
 assembly?:import('../rules/stair-assembly').StairAssembly;
 landing?:{afterRiser:number;depth:number;turn:'left'|'right';gap?:number};
}
export const stairLimits={rise:{min:200,max:6000},going:{min:100,max:500},width:{min:300,max:2000},risers:{min:2,max:40},treadThickness:{min:12,max:80},stringerThickness:{min:18,max:100},stringerDepth:{min:100,max:600},nosing:{min:0,max:50},riserThickness:{min:6,max:40}} as const;
export type StairDimension=keyof typeof stairLimits;
export interface StairPart {
 id:string;kind:'stringer'|'tread'|'riser'|'landing'|'cleat';label:string;origin:Vec3;size:Vec3;
 cut:{length:number;width:number;thickness:number;outline:StairPoint[]};
 profile?:StairPoint[];
 transform?:{origin:Vec3;rotation:90|-90|180};
}
export interface StairKit {
 parts:StairPart[];profile:StairPoint[];stepRise:number;run:number;pitch:number;remainingWeb:number;
 landing?:{height:number;lowerRun:number;upperRun:number;footprint:[number,number]};
}
export function createStairs():Stairs{return {id:crypto.randomUUID(),kind:'straight',rise:2800,going:260,width:900,risers:16,treadThickness:32,stringerThickness:40,stringerDepth:300,nosing:20,withRisers:false,riserThickness:18};}
const rounded=(n:number)=>Math.round(n*1e6)/1e6;
function exactKeys(value:object,keys:string[]){if(Object.keys(value).some(key=>!keys.includes(key))||keys.some(key=>!Object.hasOwn(value,key)))throw Error('Unsupported stairs data. The current kit is unchanged.');}
export function validateStairs(value:unknown):asserts value is Stairs {
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid stairs document.');
 exactKeys(value,['id','kind','withRisers',...Object.keys(stairLimits),...('planning' in value?['planning']:[]),...('assembly' in value?['assembly']:[]),...('kind' in value&&(value.kind==='l-shaped'||value.kind==='u-shaped')?['landing']:[])]);
 const s=value as Stairs;
 if(s.planning!==undefined){if(!s.planning||typeof s.planning!=='object'||Array.isArray(s.planning))throw Error('Invalid stair opening data.');exactKeys(s.planning,Object.keys(stairPlanningLimits));for(const [key,limit] of Object.entries(stairPlanningLimits)){const n=s.planning[key as keyof StairPlanning];if(typeof n!=='number'||!Number.isFinite(n)||n<limit.min||n>limit.max||Math.abs(n*10-Math.round(n*10))>1e-6)throw Error(`${key}: enter ${limit.min}–${limit.max} mm, in 0.1 mm steps.`);}}
 if(s.assembly!==undefined){
  const required={seatDepth:[1,10],clearance:[0,1],cutterDiameter:[2,12],cleatThickness:[12,40],cleatHeight:[40,120],cleatInset:[15,100],screwDiameter:[3,10],pilotDiameter:[2,8],pilotDepth:[10,60],headDiameter:[6,20],headDepth:[1,8]},optional={nutWidth:[6,20],nutThickness:[3,20],nutDepth:[6,25],boltHeight:[3,15],fixingInset:[15,60],fixingEndInset:[20,150]};
  if(!s.assembly||typeof s.assembly!=='object'||Array.isArray(s.assembly))throw Error('Invalid stair assembly settings.');
  exactKeys(s.assembly,[...Object.keys(required),...Object.keys(optional).filter(k=>Object.hasOwn(s.assembly!,k))]);
  for(const [key,[min,max]] of Object.entries({...required,...optional})){if(key in optional&&!Object.hasOwn(s.assembly,key))continue;const n=s.assembly[key as keyof typeof s.assembly];if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max||Math.abs(n*10-Math.round(n*10))>1e-6)throw Error(`${key}: enter ${min}–${max} mm in 0.1 mm steps.`);}
 }
 if(typeof s.id!=='string'||!s.id.trim()||s.id.length>128||!['straight','l-shaped','u-shaped'].includes(s.kind)||typeof s.withRisers!=='boolean')throw Error('Unsupported stairs identity or construction.');
 for(const [key,limit] of Object.entries(stairLimits)){
  const n=s[key as StairDimension];
  if(typeof n!=='number'||!Number.isFinite(n)||n<limit.min||n>limit.max||Math.abs(n*10-Math.round(n*10))>1e-6)throw Error(`${key}: enter ${limit.min}–${limit.max} mm, in 0.1 mm steps. Previous kit kept.`);
 }
 if(!Number.isInteger(s.risers))throw Error('Riser count must be a whole number.');
 if(s.kind!=='straight'){
  if(s.risers<4)throw Error(`${s.kind==='u-shaped'?'U':'L'}-shaped stairs need at least four risers so each flight has a tread. Increase the riser count first.`);
  if(!s.landing||typeof s.landing!=='object'||Array.isArray(s.landing))throw Error('Choose a supported turning landing.');
  exactKeys(s.landing,['afterRiser','depth','turn',...s.kind==='u-shaped'?['gap']:[]]);
  const {afterRiser,depth,turn}=s.landing;
  if(!Number.isInteger(afterRiser)||afterRiser<2||afterRiser>s.risers-2)throw Error(`Landing after riser: choose a whole number from 2 to ${s.risers-2}. Each flight needs at least two risers.`);
  if(!Number.isFinite(depth)||depth<s.width||depth>3000||Math.abs(depth*10-Math.round(depth*10))>1e-6)throw Error(`Landing depth must be ${s.width}–3000 mm, at least the stair width. Increase the landing depth or reduce the stair width.`);
  if(turn!=='left'&&turn!=='right')throw Error('Choose a left or right turn.');
  if(s.kind==='u-shaped'&&(typeof s.landing.gap!=='number'||!Number.isFinite(s.landing.gap)||s.landing.gap<0||s.landing.gap>2000||Math.abs(s.landing.gap*10-Math.round(s.landing.gap*10))>1e-6))throw Error('Flight gap must be 0–2000 mm, in 0.1 mm steps. The flights must not overlap.');
 }
 if(s.width<=2*s.stringerThickness+100)throw Error('Increase the stair width or reduce stringer thickness to leave at least 100 mm between stringers.');
 const h=s.rise/s.risers;
 if(h<=s.treadThickness)throw Error('The step rise must exceed tread thickness. Reduce the riser count or tread thickness.');
 if(s.withRisers&&s.riserThickness>=s.going)throw Error('Riser thickness must be smaller than the going.');
 const pitch=Math.atan2(h,s.going),web=s.stringerDepth-h*Math.cos(pitch);
 // Geometric feasibility only; this does not establish a structural rating.
 if(web<20)throw Error(`Notches leave less than 20 mm of stringer. Increase stringer depth to at least ${Math.ceil(h*Math.cos(pitch)+20)} mm or reduce the step rise.`);
}
function straightKit(s:Stairs):StairKit {
 const h=s.rise/s.risers,count=s.risers-1,run=count*s.going,angle=Math.atan2(h,s.going),cos=Math.cos(angle),sin=Math.sin(angle);
 const verticalDepth=s.stringerDepth/cos,seat=h-s.treadThickness;
 const profile:StairPoint[]=[[0,0],[0,seat]];
 for(let i=0;i<count;i++){
  if(i)profile.push([i*s.going,(i+1)*h-s.treadThickness]);
  profile.push([(i+1)*s.going,(i+1)*h-s.treadThickness]);
 }
 const lowerEnd=run*h/s.going+seat-verticalDepth;
 if(lowerEnd>0){profile.push([run,lowerEnd]);profile.push([(verticalDepth-seat)*s.going/h,0]);}
 else profile.push([run,0]);
 const stockProfile=profile.map(([z,y])=>[z*cos+y*sin,-z*sin+y*cos] as StairPoint);
 const minimum=[0,1].map(axis=>Math.min(...stockProfile.map(p=>p[axis]))),maximum=[0,1].map(axis=>Math.max(...stockProfile.map(p=>p[axis])));
 const outline=stockProfile.map(p=>p.map((n,i)=>rounded(n-minimum[i])) as StairPoint),parts:StairPart[]=[];
 for(const side of ['left','right'] as const)parts.push({id:`${s.id}/stringer/${side}`,kind:'stringer',label:`${side==='left'?'Left':'Right'} stringer`,origin:[side==='left'?0:s.width-s.stringerThickness,0,0],size:[s.stringerThickness,(s.risers-1)*h-s.treadThickness,run],cut:{length:rounded(maximum[0]-minimum[0]),width:rounded(maximum[1]-minimum[1]),thickness:s.stringerThickness,outline}});
 const board=(kind:'tread'|'riser',i:number,origin:Vec3,size:Vec3,length:number,width:number,thickness:number)=>parts.push({id:`${s.id}/${kind}/${i+1}`,kind,label:`${kind==='tread'?'Tread':'Riser'} ${i+1}`,origin,size,cut:{length:rounded(length),width:rounded(width),thickness,outline:[[0,0],[rounded(length),0],[rounded(length),rounded(width)],[0,rounded(width)]]}});
 for(let i=0;i<count;i++)board('tread',i,[0,(i+1)*h-s.treadThickness,i*s.going-s.nosing],[s.width,s.treadThickness,s.going+s.nosing],s.width,s.going+s.nosing,s.treadThickness);
 if(s.withRisers)for(let i=0;i<s.risers;i++){
  // The final riser reaches the upper finished floor; the landing itself is excluded.
  const height=i===s.risers-1?h:h-s.treadThickness;
  board('riser',i,[s.stringerThickness,i*h,i*s.going],[s.width-2*s.stringerThickness,height,s.riserThickness],s.width-2*s.stringerThickness,height,s.riserThickness);
 }
 return {parts,profile,stepRise:h,run,pitch:angle*180/Math.PI,remainingWeb:s.stringerDepth-h*cos};
}
/** Local flight coordinates are shared by 3D and geometric bounds. Only proper
 * turn rotations are used, so handedness and cut outlines are preserved. */
export function stairPartPoint(part:StairPart,point:Vec3):Vec3{
 const t=part.transform;if(!t)return [...point];
 const [x,y,z]=point;
 if(t.rotation===180)return [t.origin[0]-x,t.origin[1]+y,t.origin[2]-z];
 return t.rotation===90?[t.origin[0]+z,t.origin[1]+y,t.origin[2]-x]:[t.origin[0]-z,t.origin[1]+y,t.origin[2]+x];
}
export function stairPartBounds(part:StairPart){
 const points:Vec3[]=[];for(const x of [0,part.size[0]])for(const y of [0,part.size[1]])for(const z of [0,part.size[2]])points.push(stairPartPoint(part,[part.origin[0]+x,part.origin[1]+y,part.origin[2]+z]));
 return {min:[0,1,2].map(a=>Math.min(...points.map(p=>p[a]))) as Vec3,max:[0,1,2].map(a=>Math.max(...points.map(p=>p[a]))) as Vec3};
}
export function evaluateStairs(s:Stairs):StairKit{
 validateStairs(s);if(s.kind==='straight')return straightKit(s);
 const {afterRiser:k,depth,turn}=s.landing!,h=s.rise/s.risers,lower=straightKit({...s,rise:k*h,risers:k}),upper=straightKit({...s,rise:(s.risers-k)*h,risers:s.risers-k});
 const height=k*h,u=s.kind==='u-shaped',gap=u?s.landing!.gap!:0,rotation=u?180:turn==='right'?90:-90;
 const transform={origin:u?[turn==='right'?2*s.width+gap:-gap,height,lower.run] as Vec3:[turn==='right'?s.width:0,height,turn==='right'?lower.run+depth:lower.run+depth-s.width] as Vec3,rotation} as const;
 const parts:StairPart[]=[];
 for(const [flight,kit] of [['lower',lower],['upper',upper]] as const)for(const original of kit.parts){
  let part={...original,id:original.id.replace(`${s.id}/`,`${s.id}/${flight}/`),label:`${flight==='lower'?'Lower':'Upper'} ${original.label.toLowerCase()}`};
  // The intermediate landing supplies a tread-thickness top, unlike the
  // excluded upper finished floor. Stop its closing riser at the underside.
  if(flight==='lower'&&part.kind==='riser'&&part.id.endsWith(`/riser/${k}`)){
   const panelHeight=h-s.treadThickness;
   part={...part,size:[part.size[0],panelHeight,part.size[2]],cut:{...part.cut,width:rounded(panelHeight),outline:[[0,0],[part.cut.length,0],[part.cut.length,rounded(panelHeight)],[0,rounded(panelHeight)]]}};
  }
  parts.push({...part,...part.kind==='stringer'?{profile:kit.profile}:{},...flight==='upper'?{transform}:{}});
 }
 const length=u?2*s.width+gap:s.width,width=depth+s.nosing;
 parts.push({id:`${s.id}/landing`,kind:'landing',label:u?'Half-turn landing':'Quarter-turn landing',origin:[u&&turn==='left'?-s.width-gap:0,height-s.treadThickness,lower.run-s.nosing],size:[length,s.treadThickness,width],cut:{length,width,thickness:s.treadThickness,outline:[[0,0],[length,0],[length,width],[0,width]]}});
 const bounds=parts.map(stairPartBounds),footprint=[0,2].map(axis=>rounded(Math.max(...bounds.map(b=>b.max[axis]))-Math.min(...bounds.map(b=>b.min[axis])))) as [number,number];
 return {parts,profile:lower.profile,stepRise:h,run:lower.run+upper.run,pitch:lower.pitch,remainingWeb:lower.remainingWeb,landing:{height,lowerRun:lower.run,upperRun:upper.run,footprint}};
}
export function editStairs(s:Stairs,patch:Partial<Omit<Stairs,'id'|'kind'>>):Stairs{const next={...s,...patch};validateStairs(next);return next;}
export function setStairKind(s:Stairs,kind:Stairs['kind']):Stairs{
 if(kind===s.kind)return s;
 const {landing,...base}=s;
 const next:Stairs=kind==='straight'?{...base,kind}:{...base,kind,landing:{afterRiser:landing?.afterRiser??Math.max(2,Math.floor(s.risers/2)),depth:landing?.depth??s.width,turn:landing?.turn??'right',...kind==='u-shaped'?{gap:100}:{}}};
 validateStairs(next);return next;
}
