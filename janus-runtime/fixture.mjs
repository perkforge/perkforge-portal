import { emptyPlan, workflows, panes, normalizeLayout } from './workspace-model.mjs';
export const planKey='perkforge.portal.janus.fixture.v1.plan', layoutKey='perkforge.portal.janus.fixture.v1.layout';
export function fixturePlan(value) {
 if (!value || JSON.stringify(value).length>4096 || value.schema!==1 || !workflows.includes(value.workflow) || !Array.isArray(value.order) || value.order.length!==4 || new Set(value.order).size!==4 || !value.order.every(p=>panes.includes(p))) throw Error('Invalid fixture');
 return {...emptyPlan(),workflow:value.workflow,order:[...value.order]};
}
export function storedPlan(plan) { const p=fixturePlan({schema:plan?.schema,workflow:plan?.workflow,order:plan?.order}); return {schema:1,workflow:p.workflow,order:p.order}; }
export function readPreference(storage,key,layout=false) {
 try {const raw=storage.getItem(key);if(raw===null)return {value:layout?normalizeLayout(null):emptyPlan()};if(raw.length>4096)throw Error();const v=JSON.parse(raw);if(layout && (!v || Object.keys(v).sort().join(',')!=='canvas,pane'||!Number.isFinite(v.canvas)||!Number.isFinite(v.pane)))throw Error();return {value:layout?normalizeLayout(v):fixturePlan(v)};}
 catch {try{storage.removeItem(key);}catch{ /* Storage may be blocked. */ }return {value:layout?normalizeLayout(null):emptyPlan(),notice:'Fixture preferences unavailable or invalid; reset to defaults.'};}
}
export function decisionCard(mode,stage) {return {realm:'fixture',simulated:true,context:`${mode} / ${stage}`,disposition:'HOLD — fixture only / no independently verified evidence',criteria:['Target binding: UNKNOWN','Mandatory findings: UNKNOWN','Recovery verification: UNKNOWN','Role independence: UNKNOWN'],roles:'Proposed producer: Blueprint/Rivet; independent verifier: Scout; card reviewer: Columbo; human decision owner: unassigned. Assignments only; identities and independence unverified. Producer cannot attest acceptance. Evidence collection, verification, recommendation and human scoped permission remain separate; no agent grants authority.',risks:[
 ['Blast radius','Isolated fixture; real boundary, dependencies, propagation and affected parties unknown. Scope evidence missing.'],
 ['Behavioral complexity','Multiple ordered components, transitions and possible state migrations; assumptions, conditional behavior and non-determinism unverified. Verification difficulty unknown.'],
 ['Damage','Availability, integrity, confidentiality, data and tenant operations may be affected; worst credible consequence, severity and likelihood unknown.'],
 ['Reversibility','Stateful restoration, matching checkpoints, recovery time and data loss unknown; reversal boundary unestablished. Git revert does not prove data recovery.']
 ].map(([dimension,rationale])=>({dimension,rationale,owner:'Human owner unassigned',evidence:'Fixture / missing',mitigation:'Collect target-bound evidence and independently verify recovery before recommendation',residual:'UNKNOWN'}))};}
