import test from "node:test";import assert from "node:assert/strict";import {emptyPlan,normalize,revise,movePane,demoEnvironments} from "../../janus-runtime/workspace-model.mjs";
test("revision changes on edit",()=>{const a=emptyPlan();const b=revise(a,{title:"New plan"});assert.equal(b.revision,2);assert.equal(a.title,"January platform rehearsal");});
test("reject malformed saved state",()=>{assert.deepEqual(normalize({schema:1}),emptyPlan());});
test("valid saved state persists",()=>{const a=revise(emptyPlan(),{workflow:"Long-term assessment"});assert.deepEqual(normalize(JSON.parse(JSON.stringify(a))),a);});
test("pane order is reversible",()=>{const a=emptyPlan();assert.deepEqual(movePane(movePane(a,"plan",1),"plan",-1).order,a.order);});
test("fixtures are explicitly identified",()=>{assert.ok(demoEnvironments.every(x=>x.id.startsWith("demo-")&&x.state.includes("fixture")));});
import {normalizeLayout,defaultLayout} from "../../janus-runtime/workspace-model.mjs";
test("ultrawide defaults and bounded preferences",()=>{assert.deepEqual(normalizeLayout(null),defaultLayout);assert.deepEqual(normalizeLayout({canvas:99999,pane:50}),{canvas:4400,pane:360});});
