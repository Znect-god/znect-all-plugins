import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { test } from "node:test";

const root = fileURLToPath(new URL(".", import.meta.url));
const entry = resolve(root,"index.html");

function html() {
  assert.ok(existsSync(entry),"Missing standalone browser compatibility preview");
  return readFileSync(entry,"utf8");
}
function model() {
  const matched = html().match(/<script id="presentation-model">([\s\S]*?)<\/script>/);
  assert.ok(matched,"Missing isolated presentation model");
  const context = vm.createContext({});
  vm.runInContext(matched[1],context,{filename:"presentation-model"});
  assert.equal(typeof context.BrowserPreviewModel?.view,"function");
  return context.BrowserPreviewModel;
}

test("self-contained preview contains accessible human-operated controls",()=>{
  const s=html();
  assert.match(s,/<main[^>]*>/);
  assert.match(s,/<label for="scenario">/);
  assert.match(s,/<select id="scenario"/);
  assert.match(s,/<button id="open-local"[^>]* disabled/);
  assert.match(s,/<details[^>]*>/);
  assert.match(s,/id="result-status"/);
  assert.match(s,/aria-live="polite"/);
  assert.match(s,/focus-visible/);
  assert.match(s,/@media\s*\(/);
});
test("there is no network, executable form or external resource in the standalone preview",()=>{
  const text=html();
  assert.doesNotMatch(text,/<(?:script|link|img|iframe|object|embed)\b[^>]*(?:src|href|data)\s*=/i);
  assert.doesNotMatch(text,/<form\b|\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\s*\(/);
  assert.doesNotMatch(text,/\b(?:window\.open|location\.(?:assign|replace)|setInterval)\s*\(/);
  assert.doesNotMatch(text,/https?:\/\//);
  assert.match(text,/connect-src 'none'/);
});
test("all fixed fixtures keep browser, ChatGPT and report acceptance false",()=>{
  const m=model();
  for(const locale of ["ru","en"]) {
    for(const scenario of ["unknown","local-preview","external-unverified","invalid"]) {
      const v=m.view(locale,scenario);
      assert.equal(v.synthetic,true);
      assert.equal(v.actualBrowserConnectionVerified,false);
      assert.equal(v.chatGptCapabilityVerified,false);
      assert.equal(v.reportReceived,false);
      assert.equal(v.openEnabled,false);
      assert.match(v.evidence,locale==="ru"?/синтетическ/i:/synthetic/i);
      assert.match(v.chatGptStatus,locale==="ru"?/не подтвержд/i:/not verified/i);
      assert.match(v.reportStatus,locale==="ru"?/не запрашивался/i:/not requested/i);
    }
  }
});
test("local-preview is visibly a fixture, never a connected state",()=>{
  const m=model();
  const r=m.view("ru","local-preview"),e=m.view("en","local-preview");
  assert.notEqual(r.browserStatus,m.view("ru","unknown").browserStatus);
  assert.match(r.browserStatus,/имитац|синтетическ/i);
  assert.match(e.browserStatus,/simulat|synthetic/i);
  assert.equal(r.actualBrowserConnectionVerified,false);
});
test("unsupported inputs fail to neutral static labels, not arbitrary user text",()=>{
  const m=model();
  const bad="untrusted <markup>";
  const a=m.view(bad,bad);
  const neutral=m.view("ru","unknown");
  assert.equal(a.locale,"ru");
  assert.equal(a.scenario,"unknown");
  assert.equal(a.browserStatus,neutral.browserStatus);
  assert.ok(!JSON.stringify(a).includes(bad));
});
test("every supported fixture has distinct status text in both languages and a disabled action",()=>{
  const m=model();
  for(const locale of ["ru","en"]){
    const statuses=["unknown","local-preview","external-unverified"].map(s=>m.view(locale,s).browserStatus);
    assert.equal(new Set(statuses).size,3);
    for(const s of ["unknown","local-preview","external-unverified"]){
      const v=m.view(locale,s);
      for(const key of ["title","description","browserStatus","chatGptStatus","reportStatus","actionLabel","actionReason","evidence"]){
        assert.equal(typeof v[key],"string");
        assert.ok(v[key].trim().length>0);
      }
    }
  }
});

// R3-3 display-integrity regression: a returned presentation snapshot must not
// alter the labels or simulated state of subsequent ordinary views.
test("a presentation snapshot cannot corrupt labels in later views",()=>{
  const m=model();
  const initial=m.view("ru","unknown");
  const before=JSON.stringify(m.view("ru","local-preview"));
  const beforeEn=JSON.stringify(m.view("en","local-preview"));
  Reflect.set(initial.themeNames,0,"changed-theme");
  Reflect.set(initial.scenarioNames,1,"changed-scenario");
  Reflect.set(initial.statuses,"local-preview","changed-status");
  assert.equal(JSON.stringify(m.view("ru","local-preview")),before);
  assert.equal(JSON.stringify(m.view("en","local-preview")),beforeEn);
});
