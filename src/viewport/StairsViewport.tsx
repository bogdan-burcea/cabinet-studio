import {stairDimensionGuides,type StairDimensionKey} from './stair-dimensions';
import {panelDisplayEdges} from './part-mesh';
import {stairFlatGeometry} from './stair-mesh';
import {stairFlatPart} from '../cnc/stairs';
import {stairFromCutPoint} from '../rules/stair-assembly';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {stairPartPoint,type StairKit,type Stairs} from '../domain/stairs';
import type {ThemeName} from '../design-system/themes';
import {evoViewportTheme} from '../design-system/evo-viewport';
import {fitCamera,updateProjection} from './camera-fit';
import {viewDirection,type ViewName} from './camera-presets';
import {IconButton} from '../ui/components';

export function StairsViewport(p:{stairs:Stairs;kit:StairKit;selected:string;active:boolean;theme:ThemeName;onSelect(id:string):void;onResize(key:StairDimensionKey,value:number):boolean}){
 const host=useRef<HTMLDivElement>(null),toolbar=useRef<HTMLDivElement>(null),latest=useRef(p);latest.current=p;
 const [view,setView]=useState<ViewName>('perspective'),[mode,setMode]=useState<'solid'|'transparent'|'wireframe'>('solid'),[exploded,setExploded]=useState(false),[error,setError]=useState('');
 const labels=useRef<Partial<Record<StairDimensionKey,HTMLSpanElement|null>>>({}),dimensionLines=useRef<SVGPathElement>(null);
 const [editing,setEditing]=useState<StairDimensionKey|null>(null),[draft,setDraft]=useState(''),canceled=useRef(false);
 useEffect(()=>{canceled.current=true;setEditing(null);},[p.stairs.id]);
 const presentation=useRef({view,mode,exploded});presentation.current={view,mode,exploded};
 const api=useRef<{refresh():void;fit(name?:ViewName):void}|null>(null);
 const savedCamera=useRef<{position:number[];target:number[];zoom:number;top:number}|null>(null);
 useLayoutEffect(()=>{
  if(!p.active)return;
  let cleanup=()=>{};
  try{
   const element=host.current!,scene=new THREE.Scene(),group=new THREE.Group(),renderer=new THREE.WebGLRenderer({antialias:true}),perspective=new THREE.PerspectiveCamera(36,1,1,100000),ortho=new THREE.OrthographicCamera(-500,500,500,-500,1,100000);
   let currentView=presentation.current.view,camera:THREE.PerspectiveCamera|THREE.OrthographicCamera=currentView==='perspective'?perspective:ortho;
   const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
   renderer.domElement.setAttribute('role','img');renderer.domElement.setAttribute('aria-label','3D stair kit. Drag to orbit; click a part to select.');element.prepend(renderer.domElement);
   scene.add(group,new THREE.HemisphereLight('#ffffff','#53616c',2));const light=new THREE.DirectionalLight('#ffffff',2);light.position.set(-2000,5000,-1500);scene.add(light);
   const grid=new THREE.GridHelper(20000,200,'#a7b0b8','#cdd3d7');(grid.material as THREE.Material).transparent=true;(grid.material as THREE.Material).opacity=.2;scene.add(grid);
   const area=()=>({width:Math.max(1,element.clientWidth),height:Math.max(1,element.clientHeight),usableHeight:Math.max(80,element.clientHeight-(toolbar.current?.clientHeight??64)-32)});
   const clear=()=>{group.traverse(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.LineSegments){o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose();}});group.clear();};
   const fit=(name=currentView)=>{currentView=name;presentation.current.view=name;setView(name);camera=name==='perspective'?perspective:ortho;controls.object=camera;camera.up.set(0,name==='top'?0:1,name==='top'?-1:0);const bounds=new THREE.Box3().setFromObject(group);for(const d of stairDimensionGuides(latest.current.stairs,latest.current.kit)){bounds.expandByPoint(new THREE.Vector3(...d.a));bounds.expandByPoint(new THREE.Vector3(...d.b));}controls.target.copy(bounds.getCenter(new THREE.Vector3()));fitCamera(camera,bounds,new THREE.Vector3(...viewDirection(name)),area());controls.update();};
   const refresh=()=>{
    clear();const {stairs:s,kit,selected,theme:themeName}=latest.current,{mode,exploded}=presentation.current,theme=evoViewportTheme(themeName);scene.background=new THREE.Color(theme.background);
    for(const part of kit.parts){
     const flat=stairFlatPart(part),geometry=stairFlatGeometry(flat),edges=panelDisplayEdges(flat.panel,geometry,flat.cuts,flat.holes);
     // Translate the flat stock centre back through the same manufacturing
     // frame used by the joint evaluator; flight turns are applied afterwards.
     const origin=stairFromCutPoint(part,flat.panel.coreCenter),zero=stairFromCutPoint(part,[0,0,0]);
     const basis=([0,1,2] as const).map(i=>{const p:[number,number,number]=[0,0,0];p[i]=1;return new THREE.Vector3(...stairFromCutPoint(part,p)).sub(new THREE.Vector3(...zero));});
     const matrix=new THREE.Matrix4().makeBasis(...basis as [THREE.Vector3,THREE.Vector3,THREE.Vector3]);
     geometry.applyMatrix4(matrix);edges.applyMatrix4(matrix);if(matrix.determinant()<0){const raw=geometry.index?geometry.toNonIndexed():geometry;const pos=raw.getAttribute('position');for(let i=0;i<pos.count;i+=3){const p=new THREE.Vector3().fromBufferAttribute(pos,i+1);pos.setXYZ(i+1,pos.getX(i+2),pos.getY(i+2),pos.getZ(i+2));pos.setXYZ(i+2,p.x,p.y,p.z);}if(raw!==geometry){geometry.setIndex(null);geometry.setAttribute('position',pos);}geometry.deleteAttribute('normal');geometry.computeVertexNormals();}
     geometry.translate(...origin);edges.translate(...origin);
     if(part.transform){geometry.rotateY(part.transform.rotation*Math.PI/180);geometry.translate(...part.transform.origin);edges.rotateY(part.transform.rotation*Math.PI/180);edges.translate(...part.transform.origin);}
     const active=selected===part.id,mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:active?theme.selected:theme.panel,roughness:.82,transparent:mode!=='solid',opacity:mode==='wireframe'?0:mode==='transparent'?.23:1,depthWrite:mode==='solid'}));mesh.userData.partId=part.id;
     mesh.add(new THREE.LineSegments(edges,new THREE.LineBasicMaterial({color:active?(theme.selectedEdge??theme.edge):theme.edge})));
     if(exploded){const local:[number,number,number]=part.kind==='stringer'?[part.origin[0]===0?-180:180,0,0]:part.kind==='tread'?[0,180,0]:part.kind==='landing'?[0,320,0]:[0,0,-100];const end=stairPartPoint(part,local),start=stairPartPoint(part,[0,0,0]);mesh.position.set(...end.map((n,i)=>n-start[i]) as [number,number,number]);}
     group.add(mesh);
    }
   };
   const annotate=()=>{
    const {stairs,kit}=latest.current,rect=area(),bottom=(toolbar.current?.offsetTop??rect.height)-32;
    const project=(point:[number,number,number])=>{const v=new THREE.Vector3(...point).project(camera);return {x:(v.x+1)*rect.width/2,y:(1-v.y)*rect.height/2,visible:v.z>-1&&v.z<1};};
    let path='';for(const guide of stairDimensionGuides(stairs,kit)){
     const a=project(guide.a),b=project(guide.b),length=Math.hypot(b.x-a.x,b.y-a.y),visible=!presentation.current.exploded&&a.visible&&b.visible&&length>18,label=labels.current[guide.key];
     if(label){label.style.left=`${Math.max(52,Math.min(rect.width-52,(a.x+b.x)/2))}px`;label.style.top=`${Math.max(32,Math.min(bottom,(a.y+b.y)/2))}px`;label.style.visibility=visible?'visible':'hidden';}
     if(visible){const dx=(b.y-a.y)/length*5,dy=-(b.x-a.x)/length*5;path+=`M${a.x},${a.y}L${b.x},${b.y}M${a.x-dx},${a.y-dy}L${a.x+dx},${a.y+dy}M${b.x-dx},${b.y-dy}L${b.x+dx},${b.y+dy}`;}
    }dimensionLines.current?.setAttribute('d',path);
   };
   const resize=()=>{const a=area();renderer.setSize(a.width,a.height);updateProjection(camera,a);};
   refresh();resize();fit();
   if(savedCamera.current){const c=savedCamera.current;camera.position.fromArray(c.position);controls.target.fromArray(c.target);camera.zoom=c.zoom;if(camera===ortho){ortho.top=c.top;ortho.bottom=-c.top;}updateProjection(camera,area());controls.update();}
   const ray=new THREE.Raycaster(),point=new THREE.Vector2();let down:{x:number;y:number}|null=null;
   const onDown=(e:PointerEvent)=>{if(e.button===0)down={x:e.clientX,y:e.clientY};};
   const onMove=(e:PointerEvent)=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>4&&camera===ortho){perspective.position.copy(camera.position);perspective.zoom=1;perspective.up.set(0,1,0);camera=perspective;controls.object=camera;currentView='perspective';setView(currentView);updateProjection(camera,area());controls.update();}};
   const onUp=(e:PointerEvent)=>{if(!down)return;const start=down;down=null;if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>4)return;const r=renderer.domElement.getBoundingClientRect();point.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(point,camera);const hit=ray.intersectObjects(group.children,false)[0];latest.current.onSelect(hit?.object.userData.partId??'');};
   const observer=new ResizeObserver(resize);observer.observe(element);renderer.domElement.addEventListener('pointerdown',onDown);renderer.domElement.addEventListener('pointermove',onMove);renderer.domElement.addEventListener('pointerup',onUp);api.current={refresh,fit};renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);annotate();});setError('');
   cleanup=()=>{savedCamera.current={position:camera.position.toArray(),target:controls.target.toArray(),zoom:camera.zoom,top:ortho.top};observer.disconnect();renderer.setAnimationLoop(null);controls.dispose();clear();grid.geometry.dispose();(grid.material as THREE.Material).dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();api.current=null;};
  }catch{setError('3D could not start. Stair dimensions, part templates and downloads remain available.');}
  return()=>cleanup();
 },[p.active]);
 useEffect(()=>{if(p.active)api.current?.refresh();},[p.stairs,p.selected,p.theme,p.active,mode,exploded]);
 return <div className="viewport stairs-viewport" ref={host}>
  {error&&<div className="viewport-error" role="alert">{error}</div>}
  {!error&&!exploded&&<><svg className="assembly-dimension-lines stairs-dimension-lines" aria-hidden="true"><path ref={dimensionLines}/></svg>{stairDimensionGuides(p.stairs,p.kit).map(guide=><span key={guide.key} ref={el=>{labels.current[guide.key]=el;}} className="viewport-pill dimension-label stairs-dimension-label">
   {editing===guide.key?<input className="assembly-dimension-input" aria-label={`Edit ${guide.label.toLowerCase()}`} autoFocus type="number" min={guide.min} max={guide.max} step="0.1" value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(!canceled.current)p.onResize(guide.key,Number(draft));canceled.current=false;setEditing(null);}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();if(e.key==='Escape'){canceled.current=true;e.currentTarget.blur();}}}/>:guide.editable?<button type="button" className="assembly-dimension-value" aria-label={`Edit ${guide.label.toLowerCase()}, ${Math.round(guide.value*10)/10} millimetres`} onClick={()=>{canceled.current=false;setDraft(String(Math.round(guide.value*10)/10));setEditing(guide.key);}}>{Math.round(guide.value*10)/10}</button>:<span title={guide.label}>{Math.round(guide.value*10)/10}</span>}<small>{guide.suffix}</small>
  </span>)}</>}

  <div className="camera-toolbar" ref={toolbar} role="toolbar" aria-label="Stairs camera"><div className="segmented-buttons camera-presets"><ul>{(['perspective','front','left','right','top','rear'] as const).map(name=><li key={name}><button type="button" className="segmented-buttons__button" aria-pressed={view===name} aria-current={view===name?'true':undefined} onClick={()=>api.current?.fit(name)}>{name==='perspective'?'3D':name[0].toUpperCase()+name.slice(1)}</button></li>)}</ul></div><div className="camera-actions"><span className="toolbar-divider"/><IconButton icon="cube" label="Fit stairs" onClick={()=>api.current?.fit()}/><span className="toolbar-divider"/>{(['transparent','wireframe'] as const).map(m=><IconButton key={m} icon={m} label={`${m==='transparent'?'Transparent':'Wireframe'} view`} className={mode===m?'active':''} aria-pressed={mode===m} onClick={()=>setMode(mode===m?'solid':m)}/>)}<IconButton icon="exploded" label="Exploded view" className={exploded?'active':''} aria-pressed={exploded} onClick={()=>setExploded(!exploded)}/></div></div>
 </div>;
}
