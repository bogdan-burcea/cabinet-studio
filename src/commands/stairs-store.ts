import {evaluateStairAssembly} from '../rules/stair-assembly';
import {createStairs,validateStairs,type Stairs} from '../domain/stairs';

export class StairsStore {
 private past:Stairs[]=[];private future:Stairs[]=[];private listeners=new Set<()=>void>();
 private state:{stairs:Stairs;canUndo:boolean;canRedo:boolean;revision:number};
 constructor(stairs=createStairs()){validateStairs(stairs);this.state={stairs:structuredClone(stairs),canUndo:false,canRedo:false,revision:0};}
 subscribe=(fn:()=>void)=>{this.listeners.add(fn);return()=>this.listeners.delete(fn);};
 getSnapshot=()=>this.state;
 private emit(stairs:Stairs){this.state={stairs,canUndo:!!this.past.length,canRedo:!!this.future.length,revision:this.state.revision+1};this.listeners.forEach(fn=>fn());}
 commit(stairs:Stairs,allowMachiningIssues=false){validateStairs(stairs);if(!allowMachiningIssues){const issues=evaluateStairAssembly(stairs).issues;if(issues.length)throw Error(issues[0]);}if(JSON.stringify(stairs)===JSON.stringify(this.state.stairs))return;this.past.push(this.state.stairs);if(this.past.length>100)this.past.shift();this.future=[];this.emit(structuredClone(stairs));}
 undo=()=>{const previous=this.past.pop();if(previous){this.future.push(this.state.stairs);this.emit(previous);}};
 redo=()=>{const next=this.future.pop();if(next){this.past.push(this.state.stairs);this.emit(next);}};
}
