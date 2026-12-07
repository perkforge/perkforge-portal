export const workflows = ["Initial install","Upgrade","Long-term assessment","Rollback","Recovery","Dedicated tenant nodes","Dedicated tenant cluster"];
export const panes = ["plan","agents","environments","topology"];
export const demoEnvironments = [
 { id:"demo-vm-01",provider:"Docker Sandbox (reference)",task:"Compatibility render",state:"Running (fixture)",cpu:"2 vCPU",memory:"4 GiB",age:"08m",cost:"Not metered" },
 { id:"demo-vm-02",provider:"Docker Sandbox (reference)",task:"Independent verification",state:"Queued (fixture)",cpu:"2 vCPU",memory:"4 GiB",age:"—",cost:"Not metered" }
];
export function emptyPlan(){return {schema:1,revision:1,workflow:"Upgrade",title:"January platform rehearsal",tasks:[{title:"Review version compatibility",owner:"Engineer",state:"Planned"},{title:"Prepare isolated test artifacts",owner:"Implementation agent",state:"Planned"},{title:"Review independent evidence",owner:"Independent verifier",state:"Planned"}],order:[...panes]};}
export function normalize(value){
 const base=emptyPlan();
 if(!value||value.schema!==1||!workflows.includes(value.workflow)||typeof value.title!=="string"||!Number.isInteger(value.revision)||!Array.isArray(value.tasks)||!Array.isArray(value.order)||value.order.length!==panes.length||new Set(value.order).size!==panes.length||!value.order.every(p=>panes.includes(p)))return base;
 if(!value.tasks.every(t=>t&&typeof t.title==="string"&&["Engineer","Implementation agent","Independent verifier"].includes(t.owner)&&["Planned","Review requested","Evidence recorded (demo)"].includes(t.state)))return base;
 return value;
}
export function revise(plan,change){return {...plan,...change,revision:plan.revision+1};}
export function movePane(plan,id,direction){
 const order=[...plan.order],i=order.indexOf(id),j=i+direction;
 if(i<0||j<0||j>=order.length)return plan;
 [order[i],order[j]]=[order[j],order[i]];return revise(plan,{order});
}
export const defaultLayout = {canvas:3200,pane:480};
export function normalizeLayout(value){
 const clamp=(v,min,max)=>Number.isFinite(v)?Math.min(max,Math.max(min,Math.round(v))):null;
 return {canvas:clamp(value?.canvas,1280,4400)??defaultLayout.canvas,pane:clamp(value?.pane,360,960)??defaultLayout.pane};
}
