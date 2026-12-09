import {decisionCard} from "./fixture.mjs";
import {versions,gates,installGates,workflowStages,actions,initial,transition,toolCatalog,filterTools,healthChecks,exportSimulation,rollbackPaths,canProposeRollback,rollbackTransition,dataRecovery} from "./model.mjs";
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const by=id=>document.getElementById(id);
let state=initial(), selected=0;
const sessions={upgrade:state,install:initial("install")};

function render(){
  const stages=workflowStages(state.mode), installing=state.mode==="install";
  by("upgrade-mode").setAttribute("aria-pressed",String(!installing));by("install-mode").setAttribute("aria-pressed",String(installing));
  by("install-context").hidden=!installing;by("target-path").textContent=installing?"Candidate initial install":"Three proposed hops";
  by("context-title").textContent=installing?"New cluster · planning only":"Existing cluster · planning only";
  by("matrix-heading").textContent=installing?"Candidate installation versions":"Version matrix";
  const table=by("versions");table.replaceChildren();versions.forEach(row=>{const tr=el("tr");row.map((v,i)=>installing&&i===1?"New target":installing&&i===3&&row[0]==="Big Bang"?"Exact initial-install pin":v).forEach(v=>tr.append(el("td",v)));table.append(tr);});
  const gateList=by("gates");gateList.replaceChildren();(installing?installGates:gates).forEach(g=>{const li=el("li",g);li.append(el("span","UNKNOWN"));gateList.append(li);});
  by("progress").textContent=`${state.stage}/${stages.length} SIMULATED STAGES`;
  const list=by("stages");list.replaceChildren();
  stages.forEach(([id,title],i)=>{
    const b=el("button",undefined,"stage");b.type="button";b.setAttribute("aria-pressed",String(i===selected));
    b.append(el("small",id),el("strong",title),el("small",i<state.stage?"Demo accepted":i===state.stage?"Demo current":"Queued"));
    b.onclick=()=>{selected=i;render();list.children[i]?.focus();};list.append(b);
  });
  const [id,title,detail]=stages[selected];
  by("stage-detail").replaceChildren(el("strong",`${id} / ${title}`),el("p",detail));
  const controls=by("actions");controls.replaceChildren();
  actions.forEach(([action,label,role],i)=>{
    const b=el("button","Simulate · "+label);b.type="button";b.append(el("span",role));
    b.disabled=!!state.rollback||state.stage===stages.length||state.step!==i||selected!==state.stage;
    b.onclick=()=>{state=transition(state,action);sessions[state.mode]=state;selected=Math.min(state.stage,stages.length-1);render();controls.querySelector("button:not(:disabled)")?.focus();};
    controls.append(b);
  });
  const audit=by("audit");audit.replaceChildren();
  if(!state.history.length)audit.append(el("li","No simulated events yet."));
  else state.history.slice().reverse().forEach(item=>audit.append(el("li",item)));
  const card=decisionCard(state.mode,id);
  by("decision-card").textContent=[card.disposition, "Context: "+card.context, card.roles,...card.criteria,...card.risks.map(r=>Object.values(r).join(" · ")),"Recovery obligations: matching checkpoint, restore test and independent verification UNKNOWN. Advisory HOLD; no genuine approval record."].join("\n\n");
  renderRollback();
}
by("reset").onclick=()=>{state=initial(state.mode);sessions[state.mode]=state;selected=0;render();};
function switchMode(mode){state=sessions[mode];selected=Math.min(state.stage,workflowStages(mode).length-1);render();}
by("upgrade-mode").onclick=()=>switchMode("upgrade");by("install-mode").onclick=()=>switchMode("install");
function targetSummary(){by("target-summary").textContent=`Planning selection: ${by("target-name").value || "(unnamed)"} · ${by("environment").value} · ${by("provider").value} · ${by("profile").value}. Not validated or provisioned.`;}
for(const id of ["target-name","environment","provider","profile"])by(id).addEventListener("input",targetSummary);
targetSummary();
render();

let category="All",selectedTool="terminal";
const categories=["All",...new Set(toolCatalog.map(t=>t[2]))];
function renderTools(){
  const filters=by("tool-filters");filters.replaceChildren();
  categories.forEach(c=>{const b=el("button",c);b.type="button";b.setAttribute("aria-pressed",String(c===category));b.onclick=()=>{category=c;selectedTool=filterTools(c)[0]?.[0];renderTools();filters.querySelector('[aria-pressed="true"]')?.focus();};filters.append(b);});
  const list=by("tools");list.replaceChildren();
  filterTools(category).forEach(([id,name,group])=>{const b=el("button",undefined,"tool-card");b.type="button";b.setAttribute("aria-pressed",String(id===selectedTool));b.append(el("small",group),el("strong",name),el("span","Not connected"));b.onclick=()=>{selectedTool=id;renderTools();list.querySelector('[aria-pressed="true"]')?.focus();};list.append(b);});
  const tool=toolCatalog.find(t=>t[0]===selectedTool), detail=by("tool-detail");detail.replaceChildren();
  if(tool){const [,name,,description,url]=tool;const link=el("p","Documentation reference (inert): "+url);detail.append(el("strong",name),el("p",description),el("p","Live launch requires an authenticated target and reviewed authorization. No shared privileged session."),link);}
}
healthChecks.forEach(name=>{const card=el("article",undefined,"health-card");card.append(el("strong",name),el("span","UNKNOWN · no evidence"));by("health").append(card);});
by("export-demo").onclick=()=>{const data=JSON.stringify(exportSimulation(state),null,2);const url=URL.createObjectURL(new Blob([data],{type:"application/json"}));const a=el("a");a.href=url;a.download="perkforge-fixture-simulated-audit.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
renderTools();

function renderRollback(){
 const controls=by("rollback-actions"), r=state.rollback, stages=workflowStages(state.mode);
 controls.replaceChildren();
 by("rollback-point").textContent=state.stage>0?stages[state.stage-1][0]+" · demo accepted":"Not verified";
 by("rollback-state").textContent=r?rollbackPaths.find(p=>p[0]===r.kind)[1]:"None";
 by("rollback-message").textContent=r?"Promotion paused for simulated rollback. No live action occurs.":canProposeRollback(state)?"A simulated stage is eligible for a rollback proposal.":"First simulate a triggered or accepted stage to explore rollback.";
 const add=(label,action,kind,disabled=false)=>{const b=el("button","Simulate · "+label);b.type="button";b.disabled=disabled;b.onclick=()=>{state=rollbackTransition(state,action,kind);sessions[state.mode]=state;selected=Math.min(state.stage,stages.length-1);render();};controls.append(b);};
 if(!r){rollbackPaths.forEach(([kind,label,desc])=>{const p=el("p",desc,"fine");controls.append(p);add("Simulate "+label+" proposal","propose",kind,!canProposeRollback(state));});}
 else {const path=rollbackPaths.find(p=>p[0]===r.kind);controls.append(el("p",path[2],"fine"));add("Simulate human confirmation","confirm",undefined,r.step!==0);add("Simulate rollback workflow","run",undefined,r.step!==1);add("Simulate independent verification","verify",undefined,r.step!==2);add("Cancel proposal","cancel",undefined,r.step!==0);}
}
dataRecovery.forEach(row=>{const tr=el("tr");row.forEach(v=>tr.append(el("td",v)));by("data-recovery").append(tr);});
