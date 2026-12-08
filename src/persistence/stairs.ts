import {evaluateStairAssembly} from '../rules/stair-assembly';
import {validateStairs,type Stairs,type StairPart} from '../domain/stairs';

export const STAIRS_AUTOSAVE_KEY='wemakebox.stairs.v1';
const hasGroovedSettings=(value:unknown)=>!!value&&typeof value==='object'&&['nutWidth','nutThickness','nutDepth','boltHeight','fixingInset','fixingEndInset'].some(k=>Object.hasOwn(value,k));
export function serializeStairs(stairs:Stairs){validateStairs(stairs);return JSON.stringify({format:'wemakebox-stairs',version:stairs.planning?6:hasGroovedSettings(stairs.assembly)?5:stairs.assembly?4:stairs.kind==='u-shaped'?3:stairs.kind==='l-shaped'?2:1,stairs},null,2);}
export function deserializeStairs(text:string):Stairs{
 if(text.length>100_000)throw Error('Choose a stairs file smaller than 100 KB.');
 const doc=JSON.parse(text);
 if(!doc||doc.format!=='wemakebox-stairs'||!(doc.version===1&&doc.stairs?.kind==='straight'||doc.version===2&&doc.stairs?.kind==='l-shaped'||doc.version===3&&doc.stairs?.kind==='u-shaped'||doc.version===4&&doc.stairs?.assembly||doc.version===5&&hasGroovedSettings(doc.stairs?.assembly)||doc.version===6&&doc.stairs?.planning)||Object.keys(doc).some(k=>!['format','version','stairs'].includes(k)))throw Error('Unsupported stairs format. Your current kit is unchanged.');
 if(doc.version!==4&&doc.version!==5&&doc.version!==6&&doc.stairs?.assembly)throw Error('Assembly settings require stairs format 4 or 5.');
 if(doc.version===4&&hasGroovedSettings(doc.stairs?.assembly))throw Error('Grooved fixing settings require stairs format 5.');
 if(doc.version!==6&&doc.stairs?.planning)throw Error('Opening settings require stairs format 6.');
 validateStairs(doc.stairs);return doc.stairs;
}
export function downloadStairFile(text:string,name:string,type:string){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function downloadStairs(stairs:Stairs){downloadStairFile(serializeStairs(stairs),'WeMakeBox.stairs.json','application/json');}
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
export function stairPartSvg(part:StairPart){const {length,width,thickness,outline}=part.cut;return `<svg xmlns="http://www.w3.org/2000/svg" width="${length}mm" height="${width}mm" viewBox="0 0 ${length} ${width}"><title>${escape(part.label)} · ${thickness} mm stock</title><desc>Full-size outline in millimetres. Outer silhouette only. Routed seats and drilling are in the Cut preview and STEP/STL exports; this outline template is not a machining file. No cutter compensation or tabs. Verify structure and end fixings before fabrication.</desc><g transform="translate(0 ${width}) scale(1 -1)"><polygon points="${outline.map(p=>p.join(',')).join(' ')}" fill="none" stroke="black" stroke-width="0.2"/></g></svg>`;}
export function stairCutListCsv(stairs:Stairs){const kit=evaluateStairAssembly(stairs);return ['Part,Quantity,Length mm,Width mm,Thickness mm,Identity',...kit.parts.map(p=>`${p.label},1,${p.cut.length},${p.cut.width},${p.cut.thickness},${p.id}`)].join('\n');}
