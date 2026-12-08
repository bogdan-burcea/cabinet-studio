import {useEffect,useRef,useState} from 'react';
import {type Stairs,type StairPlanning,stairPlanningLimits} from '../domain/stairs';
import {defaultStairPlanning,fitStairOpening,reviewStairOpening,type StairSuggestion} from '../rules/stair-planning';
import {Button,Checkbox,FieldPair,Section} from './components';
import {DimensionField} from './DimensionField';
const n=(v:number)=>Math.round(v*10)/10;
export function StairSizing(p:{stairs:Stairs;commit(s:Stairs):boolean;onPlan():void}){
 const s=p.stairs,planning=s.planning??defaultStairPlanning(s),[suggestions,setSuggestions]=useState<StairSuggestion[]>([]),[busy,setBusy]=useState(false),[calculated,setCalculated]=useState(false),latest=useRef(s);latest.current=s;
 useEffect(()=>{setSuggestions([]);setCalculated(false);},[s]);
 const field=(key:keyof StairPlanning,label:string)=><DimensionField plain label={label} accessibleLabel={`Stairs ${label.toLowerCase()}`} value={planning[key]} cancelValue={planning[key]} limits={stairPlanningLimits[key]} step={.1} onPreview={()=>{}} onCancel={()=>{}} onCommit={value=>p.commit({...s,planning:{...planning,[key]:value}})}/>;
 const review=s.planning?reviewStairOpening(s):null;
 async function calculate(){setBusy(true);await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));try{const results=fitStairOpening(s,planning);if(latest.current===s){setSuggestions(results);setCalculated(true);p.onPlan();}}finally{setBusy(false);}}
 return <Section title="Fit to opening"><Checkbox checked={!!s.planning} onChange={e=>{if(e.target.checked)p.commit({...s,planning});else{const {planning,...manual}=s;p.commit(manual);}}}>Use a stairwell opening</Checkbox>{s.planning&&<>
  <FieldPair>{field('openingWidth','Opening width')}{field('openingLength','Opening length')}</FieldPair><FieldPair>{field('floorThickness','Upper floor thickness')}{field('headroom','Target headroom')}</FieldPair><FieldPair>{field('preferredRise','Preferred rise')}{field('preferredGoing','Preferred going')}</FieldPair>
  <p className="field-note">Opening is rectangular and centred over the steps that need overhead clearance. Lower steps can extend below the floor where headroom allows. The target is your planning input, not a building-code check.</p>
  {review&&<p className="stairs-opening-status" role="status">{review.fits?'Current layout fits the opening.':`Current layout needs ${n(review.width)} × ${n(review.length)} mm clear.`}</p>}
  <Button className="full-width-button primary-button" disabled={busy} onClick={()=>void calculate()}>{busy?'Calculating…':'Suggest layouts'}</Button>
  {calculated&&!suggestions.length&&<p className="field-note" role="status">No machinable layout fits. Increase the opening, reduce stair width, or change the stair shape.</p>}
  <div className="stairs-suggestions">{suggestions.map((option,i)=><button type="button" className="stairs-suggestion" key={option.stairs.risers} onClick={()=>{if(p.commit(option.stairs))p.onPlan();}}><strong>{i===0?'Closest match · ':''}{option.stairs.risers} risers</strong><span>{n(option.rise)} rise · {option.going} going · {n(option.pitch)}°</span><small>{n(option.openingWidth)} × {n(option.openingLength)} opening required</small><span className="stairs-suggestion-action">Apply layout</span></button>)}</div>
 </>}</Section>;
}
