// Offline planning fixture. No live identities, secrets or execution mechanisms.
export const versions = [
  ["RHEL", "10.2", "10.2 maintenance", "Retain support"],
  ["RKE2", "1.36.5", "1.36.6 candidate", "Stay on 1.36"],
  ["Rancher", "2.15.2", "2.15.4 candidate", "Separate gate"],
  ["Flux", "2.9 generation", "4.2 parent pins", "Align before 4.2"],
  ["Big Bang", "3.35.1", "4.2.0", "4.0 → 4.1.1 → 4.2"],
  ["Gateway API", "Distribution CRDs", "1.7.0-bb.0", "Big Bang ownership"],
  ["Istio", "Not in baseline", "1.32.0 family", "Big Bang managed"],
];
export const gates = ["Fresh recoverable backup", "Durable retention", "Independent restore evidence", "Supported compatibility", "Human release approval"];
export const stages = [
  ["R0", "Offline render", "Resolve exact parent and dependency pins, render selected values, classify changes."],
  ["R1", "Baseline", "Confirm isolated rehearsal identity, synthetic data and baseline health."],
  ["R2", "Host patches", "Review optional RHEL/RKE2/Rancher maintenance as separately approved work."],
  ["R3", "Big Bang 4.0", "Rehearse supported CRD ownership and ambient transition from 3.35.1."],
  ["R4", "Big Bang 4.1.1", "Verify per-hop app migrations and recovery evidence."],
  ["R5", "Flux alignment", "Review exact controller and artifact pins before 4.2."],
  ["R6", "Big Bang 4.2", "Verify parent, dependencies, readiness and recovery."],
  ["R7", "Gateway cutover", "Review synthetic route, identity and isolation evidence."],
];
export const installStages = [
  ["I0", "Define target", "Review environment, provider, profile, scope, capacity and separate cluster identity."],
  ["I1", "Provision nodes", "Plan supported RHEL hosts, access, DNS, trust, storage and readiness. No live provisioning."],
  ["I2", "Install RKE2", "Review pinned Kubernetes distribution, network and node readiness."],
  ["I3", "Bootstrap Flux", "Select immutable source, exact controller pins and target guards."],
  ["I4", "Big Bang install", "Review exact parent-defined package values, dependency readiness and registry artifacts."],
  ["I5", "Gateway & identity", "Review Big Bang Istio/Gateway API, TLS, user identity and tenant isolation."],
  ["I6", "Recovery baseline", "Review independent backup and restore acceptance with synthetic data."],
  ["I7", "Release acceptance", "Reviewer accepts evidence and explicitly authorizes handoff to operations."],
];
export const installGates = ["Capacity and target approval", "Supported version lock", "Isolated identity and trust", "Independent acceptance", "Human release approval"];
export const workflowStages = mode => mode === "install" ? installStages : stages;
export const actions = [
  ["propose", "Simulate branch + MR", "Plan author"],
  ["evidence", "Simulate evidence attached", "Independent verifier"],
  ["approve", "Simulate human approval", "Reviewer (not author)"],
  ["trigger", "Simulate stage workflow", "Explicit release gate"],
  ["verify", "Simulate result accepted", "Independent verifier"],
];
export const initial = (mode = "upgrade") => ({ mode, stage: 0, step: 0, history: [], rollback: null });
export function transition(state, action) {
  if (state.rollback || !["upgrade","install"].includes(state.mode)) return state;
  const stages = workflowStages(state.mode);
  if (!Number.isInteger(state.stage) || state.stage < 0 || state.stage > stages.length ||
      !Number.isInteger(state.step) || state.step < 0 || state.step >= actions.length ||
      state.stage === stages.length || actions[state.step]?.[0] !== action) return state;
  const entry = `SIMULATED · ${stages[state.stage][0]} · ${actions[state.step][1]}`;
  const next = state.step + 1;
  return { mode: state.mode, rollback: null, stage: next === actions.length ? state.stage + 1 : state.stage,
    step: next === actions.length ? 0 : next, history: [...state.history, entry] };
}

export const toolCatalog = [
 ["terminal","Terminal","Inspect","Short-lived engineer session bound to approved target and identity.","https://kubernetes.io/docs/reference/kubectl/"],
 ["k9s","K9s","Inspect","Terminal UI for inspecting workloads, events and logs under the engineer's own RBAC.","https://k9scli.io/"],
 ["headlamp","Headlamp","Inspect","Cluster resource views and workload status.","https://headlamp.dev/"],
 ["rancher","Rancher","Inspect","Cluster management and node health.","https://ranchermanager.docs.rancher.com/"],
 ["flux","Flux","Delivery","Source and reconciliation health, immutable release evidence.","https://fluxcd.io/flux/"],
 ["git","GitHub / GitLab","Delivery","Review branch, MR, checks and exact approved release; separate author and reviewer.","https://github.com/perkforge/perkforge-platform"],
 ["helm","Helm / Kustomize","Delivery","Review rendered charts and target-specific manifests.","https://helm.sh/docs/"],
 ["grafana","Grafana","Observe","Dashboards and time-series health evidence for the selected target.","https://grafana.com/docs/grafana/"],
 ["logs","Loki / logs","Observe","Review authorized logs and events without exposing credentials or tenant data.","https://grafana.com/docs/loki/"],
 ["alerts","Alertmanager","Observe","Review scoped alerts and maintenance status.","https://prometheus.io/docs/alerting/latest/alertmanager/"],
 ["longhorn","Longhorn","Recover","Review volume, replica, snapshot and backup readiness.","https://longhorn.io/docs/"],
 ["velero","Velero","Recover","Review backup and independent restore evidence.","https://velero.io/docs/"],
 ["identity","Keycloak / RBAC","Govern","Verify user identity, role separation and target-scoped access.","https://www.keycloak.org/documentation"],
 ["policy","Big Bang / policies","Govern","Review policy, network boundaries and published security evidence.","https://docs-bigbang.dso.mil/latest/"],
 ["c4","Architecture / C4","Govern","Review declared boundaries and architecture diagrams.","https://github.com/perkforge/perkforge-platform/tree/main/docs/architecture"],
];
export const healthChecks = ["Node and workload readiness","Flux reconciliation","Ingress / Gateway routes","Identity and TLS","Storage and backup","Independent recovery","Policy and tenant boundaries","Registry and artifact provenance"];
export function filterTools(category){return category==="All"?toolCatalog:toolCatalog.filter(t=>t[2]===category);}
export function exportSimulation(state){return {schema:"perkforge.lifecycle.simulation.v1",realm:"fixture",simulated:true,mode:state.mode,completedStages:state.stage,step:state.step,history:[...state.history],rollback:state.rollback?{...state.rollback}:null};}

export const rollbackPaths = [
 ["configuration","Configuration revert","Review a new proposal restoring approved Git configuration; no direct main edits."],
 ["stateful","Stateful recovery","Separate restore approval and verified matching data checkpoint; Git revert alone is insufficient."],
];
export function canProposeRollback(state){return !state.rollback && (state.stage>0 || state.step===4);}
export function rollbackTransition(state,action,kind){
 if(action==="propose"){
   if(!canProposeRollback(state)||!rollbackPaths.some(p=>p[0]===kind))return state;
   const stage=state.step===4 ? state.stage : state.stage-1;
   return {...state,rollback:{kind,stage,step:0},history:[...state.history,`SIMULATED · rollback proposal · ${kind}`]};
 }
 if(!state.rollback)return state;
 const {rollback:r}=state;
 if(action==="cancel" && r.step===0)return {...state,rollback:null,history:[...state.history,"SIMULATED · rollback proposal cancelled"]};
 if(action==="confirm" && r.step===0)return {...state,rollback:{...r,step:1},history:[...state.history,"SIMULATED · human rollback confirmation"]};
 if(action==="run" && r.step===1)return {...state,rollback:{...r,step:2},history:[...state.history,"SIMULATED · rollback workflow triggered"]};
 if(action==="verify" && r.step===2)return {...state,stage:r.stage,step:0,rollback:null,history:[...state.history,"SIMULATED · independent rollback verification accepted; promotion reset"]};
 return state;
}
export const dataRecovery = [
["Git / manifests","Reviewed revert to immutable revision","Not verified"],
["PV / PVC","Provider-supported snapshot or backup; restore binding and ownership","Not verified"],
["Database","Application-consistent backup and schema-compatible restore","Not verified"],
["Object store / filestore","Matching versioned recovery point and integrity check","Not verified"],
["Cluster state","Independent etcd recovery checkpoint where applicable","Not verified"],
["Tenant data","Separate tenant scope, access, encryption and ownership","Not verified"],
];
