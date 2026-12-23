import { describe, expect, it } from "vitest";
import { normalizeJobTestResults } from "../src/normalize-test-results";
import { observedTestCounts } from "../src/diagnostic-comparison";

describe("unified CircleCI test result normalization", () => {
  it("normalizes JSONL pass, failure and skipped records", () => {
    const result = normalizeJobTestResults({
      jsonl: [
        JSON.stringify({ classname: "unit.Math", name: "adds", result: "success", run_time: 0.2 }),
        JSON.stringify({ classname: "unit.Math", name: "subtracts", result: "failure", message: "assertion failed" }),
        JSON.stringify({ classname: "unit.Math", name: "pending", result: "skipped" })
      ].join("\n")
    });
    expect(result).toMatchObject({
      status: "available", sources: "jsonl_only", count_scope: "observed_records", total: 3, passed: 1, failed: 1, skipped: 1, unknown: 0,
      jsonl_records: 3, junit_records: 0, incomplete: false
    });
  });

  it("parses JUnit XML testcase states and decodes safe XML entities", () => {
    const result = normalizeJobTestResults({
      junitArtifacts: [{
        execution: 1,
        content: `<?xml version="1.0"?>
          <testsuites><testsuite name="unit">
            <testcase classname="pkg.Math" name="adds &amp; sums" file="src/math.test.ts"/>
            <testcase classname="pkg.Math" name="fails"><failure message="expected &lt;actual"/></testcase>
            <testcase classname="pkg.Math" name="pending"><skipped/></testcase>
            <testcase classname="pkg.Math" name="throws"><error message="boom"/></testcase>
          </testsuite></testsuites>`
      }]
    });
    expect(result).toMatchObject({
      status: "available", sources: "junit_only", total: 4, passed: 1, failed: 2, skipped: 1,
      junit_records: 4, malformed_junit_reports: 0, incomplete: false
    });
  });

  it("removes a one-to-one JSONL/JUnit duplicate and trusts the CircleCI JSONL status", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "adds", result: "success" }),
      junitArtifacts: [{
        content: '<testsuite><testcase classname="pkg.Math" name="adds"><failure/></testcase></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      sources: "jsonl_and_junit", total: 1, passed: 1, failed: 0, duplicate_reports_removed: 1,
      conflicting_statuses: 1, incomplete: true
    });
  });


  it("matches JSONL without a file field to a unique JUnit identity that includes a file", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "adds", result: "success" }),
      junitArtifacts: [{
        content: '<testsuite><testcase classname="pkg.Math" name="adds" file="src/math.test.ts"/></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      total: 1, passed: 1, duplicate_reports_removed: 1, incomplete: false
    });
  });

  it("does not merge same-name tests when both sources identify different files", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "adds", file: "src/a.test.ts", result: "success" }),
      junitArtifacts: [{
        content: '<testsuite><testcase classname="pkg.Math" name="adds" file="src/b.test.ts"/></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      total: 2, passed: 2, duplicate_reports_removed: 0, incomplete: false
    });
  });

  it("does not collapse repeated test identities from parallel executions", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "same", result: "success" }),
      junitArtifacts: [
        { execution: 0, content: '<testsuite><testcase classname="pkg.Math" name="same"/></testsuite>' },
        { execution: 1, content: '<testsuite><testcase classname="pkg.Math" name="same"/></testsuite>' }
      ]
    });
    expect(result).toMatchObject({
      total: 3, passed: 3, duplicate_reports_removed: 0,
      ambiguous_duplicate_groups: 1, incomplete: true
    });
  });

  it("retains duplicate test invocations within one source rather than guessing retries", () => {
    const result = normalizeJobTestResults({
      jsonl: [
        JSON.stringify({ classname: "pkg.Math", name: "retry", result: "failure" }),
        JSON.stringify({ classname: "pkg.Math", name: "retry", result: "success" })
      ].join("\n")
    });
    expect(result).toMatchObject({
      total: 2, failed: 1, passed: 1, duplicate_identities_retained: 1,
      incomplete: false
    });
  });

  it("marks malformed JSONL records partial without discarding valid records", () => {
    const result = normalizeJobTestResults({
      jsonl: [
        JSON.stringify({ classname: "pkg.Math", name: "valid", result: "success" }),
        "{invalid-json"
      ].join("\n")
    });
    expect(result).toMatchObject({
      status: "partial", total: 1, passed: 1, malformed_jsonl_records: 1, incomplete: true
    });
  });

  it.each([
    '<!DOCTYPE testsuite [<!ENTITY x SYSTEM "https://example.invalid/x">]><testsuite/>',
    '<testsuite><testcase name="broken"></testsuite>',
    '<testsuite><testcase name="missing-end">',
    '<testsuite/>trailing-garbage',
    '<testsuite/><testsuite/>',
    '<report><testcase name="not-junit"/></report>',
    '<![CDATA[not-a-root]]><testsuite/>'
  ])("rejects unsafe or malformed JUnit XML: %s", (xml) => {
    const result = normalizeJobTestResults({ junitArtifacts: [{ content: xml }] });
    expect(result).toMatchObject({
      status: "unavailable", total: 0, malformed_junit_reports: 1, incomplete: true
    });
  });

  it("keeps XML reports without a root self-closing testsuite valid", () => {
    const result = normalizeJobTestResults({ junitArtifacts: [{ content: '<testsuite/>' }] });
    expect(result).toMatchObject({ status: "empty", sources: "junit_only", malformed_junit_reports: 0, incomplete: false });
  });



  it("marks a valid JUnit subset partial when the artifact collector hit its cap", () => {
    const result = normalizeJobTestResults({
      junitIncomplete: true,
      junitArtifacts: [{
        content: '<testsuite><testcase classname="pkg.Math" name="collected"/></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      status: "partial", sources: "junit_only", total: 1, passed: 1, incomplete: true
    });
  });

  it("marks an unavailable JSONL source partial when JUnit records remain available", () => {
    const result = normalizeJobTestResults({
      jsonlUnavailable: true,
      junitArtifacts: [{
        content: '<testsuite><testcase classname="pkg.Math" name="from-xml"/></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      status: "partial", sources: "junit_only", total: 1, passed: 1, incomplete: true
    });
  });

  it("marks truncated JSONL and artifact retrieval failures incomplete", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ name: "partial", result: "success" }),
      jsonlTruncated: true,
      junitArtifacts: [{ error: "unavailable" }]
    });
    expect(result).toMatchObject({
      status: "partial", total: 1, passed: 1, malformed_junit_reports: 1, incomplete: true
    });
  });


  it("uses the JUnit status when a matching JSONL record has an unknown outcome", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "unknown", result: "new-circleci-state" }),
      junitArtifacts: [{
        content: '<testsuite><testcase classname="pkg.Math" name="unknown"><failure/></testcase></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      total: 1, failed: 1, unknown: 0, duplicate_reports_removed: 1, incomplete: false
    });
  });


  it("rejects JSONL records with malformed parallel execution metadata", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "bad-execution", result: "success", execution: -1 })
    });
    expect(result).toMatchObject({
      status: "unavailable", total: 0, malformed_jsonl_records: 1, incomplete: true
    });
  });

  it("rejects JUnit artifacts with malformed parallel execution metadata", () => {
    const result = normalizeJobTestResults({
      junitArtifacts: [{
        execution: -1,
        content: '<testsuite><testcase classname="pkg.Math" name="must-not-be-unscoped"/></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      status: "unavailable", total: 0, malformed_junit_reports: 1, incomplete: true
    });
  });

  it("does not reconcile records with different known parallel execution indexes", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({ classname: "pkg.Math", name: "same", result: "success", execution: 0 }),
      junitArtifacts: [{
        execution: 1,
        content: '<testsuite><testcase classname="pkg.Math" name="same"><failure/></testcase></testsuite>'
      }]
    });
    expect(result).toMatchObject({
      total: 2, passed: 1, failed: 1, duplicate_reports_removed: 0, incomplete: false
    });
  });
});

describe("literal XML entity text and observed test identity", () => {
  it.each([
    ["literal &amp;lt;", "literal &lt;"],
    ["literal &#38;name;", "literal &name;"],
    ["literal &amp;unknown;", "literal &unknown;"]
  ])("preserves literal serialized XML entity text: %s", (encoded, decoded) => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({name: decoded, result: "success"}),
      junitArtifacts: [{content: '<testsuite><testcase name="' + encoded + '"/></testsuite>'}]
    });
    expect(result).toMatchObject({
      status: "available", total: 1, passed: 1, duplicate_reports_removed: 1,
      malformed_junit_reports: 0, incomplete: false
    });
  });
  it.each(["raw A & B", "unsupported &foo;", "unterminated &amp"])("rejects malformed attribute entity notation: %s", (name) => {
    const result = normalizeJobTestResults({junitArtifacts: [{content: '<testsuite><testcase name="' + name + '"/></testsuite>'}]});
    expect(result).toMatchObject({status: "unavailable", total: 0, malformed_junit_reports: 1, incomplete: true});
  });
  it("keeps ordinary named escapes and supplementary numeric characters", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({name:"A & B 😃",result:"success"}),
      junitArtifacts: [{content:'<testsuite><testcase name="A &amp; B &#x1F603;"/></testsuite>'}]
    });
    expect(result).toMatchObject({status:"available",total:1,duplicate_reports_removed:1,incomplete:false});
  });
});

it("retains maximum-size repeated identities without collapsing independent observed records",()=>{
 const input={
  jsonl:('{"name":"a"}\n').repeat(10000),
  junitArtifacts:[{content:"<testsuite>"+('<testcase name="a"/>').repeat(10000)+"</testsuite>"}]
 };
 expect(normalizeJobTestResults(input)).toMatchObject({
  status:"partial", sources:"jsonl_and_junit", count_scope:"observed_records",
  total:20000, passed:10000, failed:0, skipped:0, unknown:10000,
  jsonl_records:10000, junit_records:10000, duplicate_reports_removed:0,
  duplicate_identities_retained:1, ambiguous_duplicate_groups:1,
  conflicting_statuses:0, malformed_jsonl_records:0, malformed_junit_reports:0, incomplete:true
 });
});

describe("truncated JSONL final fragments and observed malformed-record counts",()=>{
 const valid=JSON.stringify({name:"verified",result:"success"});
 it("does not blame known provider truncation for an unparseable final fragment",()=>{
  const result=normalizeJobTestResults({jsonl:valid+'\n{"name":"unfinished',jsonlTruncated:true});
  expect(result).toMatchObject({status:"partial",total:1,passed:1,malformed_jsonl_records:0,incomplete:true});
 });
 it("does not count the partial record created by the local 200,000-character cap",()=>{
  const result=normalizeJobTestResults({jsonl:valid+'\n{"name":"'+("x".repeat(200001))+'"}'});
  expect(result).toMatchObject({status:"partial",total:1,passed:1,malformed_jsonl_records:0,incomplete:true});
 });
 it("keeps malformed newline-delimited records and syntactically valid EOF records",()=>{
  const result=normalizeJobTestResults({jsonl:"{confirmed malformed\n"+valid,jsonlTruncated:true});
  expect(result).toMatchObject({status:"partial",total:1,passed:1,malformed_jsonl_records:1,incomplete:true});
  const noTruncation=normalizeJobTestResults({jsonl:valid+'\n{"name":"unfinished'});
  expect(noTruncation).toMatchObject({status:"partial",total:1,malformed_jsonl_records:1,incomplete:true});
 });
});

describe("strict JUnit attribute boundaries",()=>{
 it.each([
  '<testsuite><testcase name="a"classname="B"/></testsuite>',
  '<testsuite><testcase name="raw < symbol"/></testsuite>'
 ])("rejects malformed attribute syntax rather than counting a testcase: %s",xml=>{
  const result=normalizeJobTestResults({junitArtifacts:[{content:xml}]});
  expect(result).toMatchObject({status:"unavailable",total:0,malformed_junit_reports:1,incomplete:true});
 });
 it("accepts separated attributes and an escaped less-than sign as literal identity",()=>{
  const result=normalizeJobTestResults({
   jsonl:JSON.stringify({name:"escaped < symbol",classname:"B",result:"success"}),
   junitArtifacts:[{content:'<testsuite><testcase name="escaped &lt; symbol"\t\n classname = "B" /></testsuite>'}]
  });
  expect(result).toMatchObject({status:"available",total:1,passed:1,duplicate_reports_removed:1,malformed_junit_reports:0,incomplete:false});
 });
});

describe("JUnit structural evidence boundaries",()=>{
 it.each([
  '<testsuites><testcase name="not-a-suite-record"/></testsuites>',
  '<testsuite><properties><testcase name="not-a-test"/></properties></testsuite>',
  '<testsuite><system-out><testsuite><testcase name="nested-output"/></testsuite></system-out></testsuite>'
 ])("does not count a testcase outside the suite inventory: %s",content=>{
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"unavailable",total:0,malformed_junit_reports:1,incomplete:true
  });
 });
 it("only attributes direct testcase result elements to that test",()=>{
  const content='<testsuite><testcase name="passed"><system-out><failure/><error/><skipped/></system-out></testcase><testcase name="failed"><failure/><skipped/></testcase><testcase name="skipped"><skipped/></testcase></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"available",total:3,passed:1,failed:1,skipped:1,malformed_junit_reports:0,incomplete:false
  });
 });
 it("still counts nested suites, ignores escaped output and preserves direct failure evidence",()=>{
  const content='<testsuites><testsuite name="outer"><testsuite name="inner"><testcase name="pass"><system-out><![CDATA[<failure/>]]></system-out></testcase><testcase name="fail"><error message="a"/></testcase></testsuite></testsuite></testsuites>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"available",total:2,passed:1,failed:1,malformed_junit_reports:0,incomplete:false
  });
 });
 it("retains independent observed JSONL records when a JUnit report contains an invalid test placement",()=>{
  const jsonl='{"name":"verified","result":"success"}';
  const content='<testsuite><testcase name="valid"/><properties><testcase name="ghost"/></properties></testsuite>';
  expect(normalizeJobTestResults({jsonl,junitArtifacts:[{content}]})).toMatchObject({
   status:"partial",total:1,passed:1,jsonl_records:1,junit_records:0,malformed_junit_reports:1,incomplete:true
  });
 });
});

describe("bounded JUnit XML character data",()=>{
 it.each(["raw A & B","&AMP;","&#X41;","&#1;","&#xFFFE;","bad \u0001 character","stray ]]> closer"])(
 "does not accept malformed XML text merely because its testcase tags are valid: %s",text=>{
  const content='<testsuite><testcase name="record"><system-out>'+text+'</system-out></testcase></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"unavailable",total:0,malformed_junit_reports:1,incomplete:true
  });
 });
 it.each(["&AMP;","&#X41;","&#x1F;","raw \u0000"])("rejects malformed attribute references and characters: %s",name=>{
  const content='<testsuite><testcase name="'+name+'"/></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"unavailable",total:0,malformed_junit_reports:1,incomplete:true
  });
 });
 it("accepts valid case-sensitive named references, either-case hex digits, permitted whitespace and literal CDATA",()=>{
  const content='<testsuite><testcase name="math &#x1F603; &amp; &#9;"><system-out>&lt;failure/&gt; &#xA; &#x1F603; <![CDATA[raw A & B <error/>]]></system-out></testcase></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"available",total:1,passed:1,failed:0,malformed_junit_reports:0,incomplete:false
  });
 });
});

describe("JUnit declared inventory versus observed records",()=>{
 it("does not describe an aggregate-only positive test count as an empty complete report",()=>{
  expect(normalizeJobTestResults({junitArtifacts:[{content:'<testsuite tests="900" failures="0"/>'}]})).toMatchObject({
   status:"unavailable",sources:"junit_only",count_scope:"observed_records",total:0,passed:0,junit_records:0,malformed_junit_reports:0,incomplete:true
  });
 });
 it.each(["3","0","not-a-number","9007199254740993"])("keeps explicitly observed records but marks conflicting/invalid declared count partial: %s",tests=>{
  const content='<testsuite tests="'+tests+'"><testcase name="first"/><testcase name="second"><failure/></testcase></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"partial",sources:"junit_only",count_scope:"observed_records",total:2,passed:1,failed:1,junit_records:2,malformed_junit_reports:0,incomplete:true
  });
 });
 it("keeps exact nested descendant counts and accepted direct-count convention without inventing tests",()=>{
  for(const parentCount of [1,3]){
   const content='<testsuites tests="3"><testsuite tests="'+parentCount+'"><testcase name="outer"/><testsuite tests="2"><testcase name="inner1"/><testcase name="inner2"><skipped/></testcase></testsuite></testsuite></testsuites>';
   expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
    status:"available",total:3,passed:2,skipped:1,malformed_junit_reports:0,incomplete:false
   });
  }
 });
 it.each([
  '<testsuites tests="5"><testsuite tests="1"><testcase name="only"/></testsuite></testsuites>',
  '<testsuites tests="0"><testsuite tests="1"><testcase name="only"/></testsuite></testsuites>',
  '<testsuite tests="1"><testsuite tests="2"><testcase name="only"/></testsuite></testsuite>'
 ])("discloses a nested aggregate or inner suite mismatch: %s",content=>{
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"partial",total:1,passed:1,malformed_junit_reports:0,incomplete:true
  });
 });
 it("preserves genuinely empty zero-count suites and reports lacking a declaration",()=>{
  for(const content of ['<testsuite tests="0"/>','<testsuites><testsuite/></testsuites>']){
   expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({status:"empty",total:0,incomplete:false});
  }
 });
});

describe("JUnit declared outcome counts are consistency evidence, never manufactured results",()=>{
 it.each([
  ['tests="1" failures="1" errors="0"','<testcase name="pass"/>',{total:1,passed:1,failed:0,skipped:0}],
  ['tests="1" failures="0"','<testcase name="failure"><failure/></testcase>',{total:1,passed:0,failed:1,skipped:0}],
  ['tests="1" errors="0"','<testcase name="error"><error/></testcase>',{total:1,passed:0,failed:1,skipped:0}],
  ['tests="1" skipped="0"','<testcase name="skip"><skipped/></testcase>',{total:1,passed:0,failed:0,skipped:1}],
  ['tests="1" skipped="-1"','<testcase name="pass"/>',{total:1,passed:1,failed:0,skipped:0}],
  ['tests="1" errors="not-a-number"','<testcase name="pass"/>',{total:1,passed:1,failed:0,skipped:0}],
  ['tests="1" failures="9007199254740993"','<testcase name="pass"/>',{total:1,passed:1,failed:0,skipped:0}]
 ])("marks contradictory or invalid declared outcomes partial: %s",(attrs,body,counts)=>{
  const content='<testsuite '+attrs+'>'+body+'</testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   ...counts,status:"partial",malformed_junit_reports:0,incomplete:true,count_scope:"observed_records"
  });
 });
 it("does not interpret an aggregate-only positive error count as complete empty evidence",()=>{
  expect(normalizeJobTestResults({junitArtifacts:[{content:'<testsuite errors="3"/>'}]})).toMatchObject({
   status:"unavailable",total:0,failed:0,malformed_junit_reports:0,incomplete:true
  });
 });
 it("accepts matching direct failure, error and skipped case observations without counting repeated markers",()=>{
  const content='<testsuite tests="4" failures="1" errors="1" skipped="1"><testcase name="a"><system-out><failure/></system-out></testcase><testcase name="b"><failure/><failure/></testcase><testcase name="c"><error/><error/></testcase><testcase name="d"><skipped/></testcase></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"available",total:4,passed:1,failed:2,skipped:1,malformed_junit_reports:0,incomplete:false
  });
 });
 it.each([['tests="1" failures="0" skipped="0"'],['tests="3" failures="1" skipped="1"']])("accepts one coherent direct or descendant convention per nested suite: %s",attrs=>{
  const content='<testsuites tests="3" failures="1" skipped="1"><testsuite '+attrs+'><testcase name="outer"/><testsuite tests="2" failures="1" skipped="1"><testcase name="inner1"><failure/></testcase><testcase name="inner2"><skipped/></testcase></testsuite></testsuite></testsuites>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"available",total:3,passed:1,failed:1,skipped:1,malformed_junit_reports:0,incomplete:false
  });
 });
 it("does not combine a direct test count with descendant failure counts in a single declaration",()=>{
  const content='<testsuite tests="1" failures="1"><testcase name="outer"/><testsuite tests="1"><testcase name="inner"><failure/></testcase></testsuite></testsuite>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"partial",total:2,passed:1,failed:1,malformed_junit_reports:0,incomplete:true
  });
 });
 it("treats a testsuites declaration as the aggregate, even when zero is the direct count",()=>{
  const content='<testsuites failures="0"><testsuite><testcase name="inner"><failure/></testcase></testsuite></testsuites>';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({
   status:"partial",total:1,failed:1,malformed_junit_reports:0,incomplete:true
  });
 });
 it("preserves omitted declarations and a known zero-outcome empty suite",()=>{
  for(const content of ['<testsuite tests="0" failures="0" errors="0" skipped="0"/>','<testsuites><testsuite/></testsuites>']){
   expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({status:"empty",total:0,incomplete:false});
  }
 });
});

describe("contradictory JSONL outcome and identity aliases",()=>{
 it("keeps strictly observed canonical outcomes but marks contradictory recognized result/status pairs incomplete",()=>{
  const jsonl=[
   {name:"pass-conflict",result:"success",status:"failure"},
   {name:"failure-conflict",result:"failed",status:"passed"},
   {name:"skip-conflict",result:"skipped",status:"error"}
  ].map(row=>JSON.stringify(row)).join("\n");
  expect(normalizeJobTestResults({jsonl})).toMatchObject({
   status:"partial",total:3,passed:1,failed:1,skipped:1,unknown:0,conflicting_statuses:3,
   malformed_jsonl_records:0,incomplete:true,count_scope:"observed_records"
  });
 });
 it("excludes a conflicting JSONL observation from independently comparable counts",()=>{
  const summary=normalizeJobTestResults({jsonl:JSON.stringify({name:"case",result:"success",status:"failure"})});
  expect(observedTestCounts(summary)).toBeNull();
 });
 it("does not turn a same-record outcome conflict into complete evidence after an agreeing JUnit observation",()=>{
  const jsonl=JSON.stringify({name:"case",result:"failed",status:"success"});
  const junitArtifacts=[{content:'<testsuite><testcase name="case"><failure/></testcase></testsuite>'}];
  expect(normalizeJobTestResults({jsonl,junitArtifacts})).toMatchObject({
   status:"partial",total:1,passed:0,failed:1,duplicate_reports_removed:1,conflicting_statuses:1,incomplete:true
  });
 });
 it("does not silently use one of two contradictory class aliases to merge a different record",()=>{
  const jsonl=[
   {name:"same",classname:"Alpha",className:"Beta",result:"success"},
   {name:"verified",classname:"Gamma",result:"success"}
  ].map(row=>JSON.stringify(row)).join("\n");
  const junitArtifacts=[{content:'<testsuite><testcase name="same" classname="Alpha"><failure/></testcase></testsuite>'}];
  expect(normalizeJobTestResults({jsonl,junitArtifacts})).toMatchObject({
   status:"partial",total:2,passed:1,failed:1,jsonl_records:1,junit_records:1,
   malformed_jsonl_records:1,duplicate_reports_removed:0,incomplete:true
  });
 });
 it.each([42,[],{}, "a".repeat(1025)])("rejects malformed present secondary class aliases even when the primary is valid",className=>{
  const jsonl=JSON.stringify({name:"case",classname:"Alpha",className,result:"success"});
  expect(normalizeJobTestResults({jsonl})).toMatchObject({status:"unavailable",total:0,malformed_jsonl_records:1,incomplete:true});
 });
 it.each([["Suite", " Suite"], ["Suite ", "Suite"], ["Suite\t", "Suite"], ["Suite\u00a0", "Suite"]])("rejects class aliases which differ in exact decoded identity: %j vs %j",(classname,className)=>{
  const jsonl=JSON.stringify({name:"case",classname,className,result:"success"});
  const junitArtifacts=[{content:`<testsuite><testcase name="case" classname="${classname.replace(/\t/g,"&#9;")}"><failure/></testcase></testsuite>`}];
  const summary=normalizeJobTestResults({jsonl,junitArtifacts});
  expect(summary).toMatchObject({status:"partial",total:1,failed:1,passed:0,jsonl_records:0,junit_records:1,duplicate_reports_removed:0,malformed_jsonl_records:1,incomplete:true});
 });
 it("continues accepting exact identity aliases, normalized status aliases and legacy fallback fields",()=>{
  const jsonl=[
   {name:"case1",classname:" Alpha ",className:" Alpha ",result:" success ",status:"passed"},
   {name:"case2",className:"Beta",status:"error"},
   {name:"case3",classname:null,className:"Gamma",result:null,status:"skip"},
   {name:"case4",result:"future"}
  ].map(row=>JSON.stringify(row)).join("\n");
  expect(normalizeJobTestResults({jsonl})).toMatchObject({
   status:"available",total:4,passed:1,failed:1,skipped:1,unknown:1,
   conflicting_statuses:0,malformed_jsonl_records:0,incomplete:false
  });
 });
});

describe("JUnit XML 1.0 whitespace and identity semantics", () => {
  it.each(["\t", "\n", "\r", "\r\n"])(
    "normalizes literal attribute whitespace before matching the observed JSONL record: %j", (ws) => {
      const result = normalizeJobTestResults({
        jsonl: JSON.stringify({ classname: "Suite A", name: "test case", file: "path with space", result: "success" }),
        junitArtifacts: [{content: `<testsuite><testcase classname="Suite${ws}A" name="test${ws}case" file="path${ws}with${ws}space"><failure/></testcase></testsuite>`}]
      });
      // One identity and contradictory observed outcomes, not two complete records.
      expect(result).toMatchObject({status: "partial", total: 1, passed: 1, duplicate_reports_removed: 1, conflicting_statuses: 1, incomplete: true});
      expect(observedTestCounts(result)).toBeNull();
    }
  );

  it.each([["&#9;", "\t"], ["&#10;", "\n"], ["&#13;", "\r"], ["&#xD;&#xA;", "\r\n"]])(
    "preserves referenced whitespace rather than normalizing the decoded character: %s", (entity, ws) => {
      const result = normalizeJobTestResults({
        jsonl: JSON.stringify({ name: `a${ws}b`, classname: "Suite", result: "success" }),
        junitArtifacts: [{content: `<testsuite><testcase classname="Suite" name="a${entity}b"/></testsuite>`}]
      });
      expect(result).toMatchObject({status: "available", total: 1, passed: 1, duplicate_reports_removed: 1, incomplete: false});
    }
  );

  it.each([
    '<testsuite><testcase\u00A0name="a"/></testsuite>',
    '<testsuite><testcase name\u00A0="a"/></testsuite>',
    '<testsuite><testcase name=\u00A0"a"/></testsuite>',
    '<testsuite><testcase name="a"\u00A0/></testsuite>',
    '<testsuite><testcase name="a"></ testcase></testsuite>',
    '<testsuite><testcase name="a"></testcase\u00A0></testsuite>',
    '\u00A0<testsuite><testcase name="a"/></testsuite>',
    '<testsuite><testcase name="a"/></testsuite>\u00A0',
    '<testsuite><testcase name="a"/>\uFEFF</testsuite>\uFEFF'
  ])("rejects malformed tag/document separators rather than counting a complete test: %j", (content) => {
    const result = normalizeJobTestResults({junitArtifacts: [{content}]});
    expect(result).toMatchObject({status: "unavailable", total: 0, malformed_junit_reports: 1, incomplete: true});
  });

  it("preserves valid whitespace separators, a leading BOM and non-XML-space characters inside quoted attributes", () => {
    const result = normalizeJobTestResults({
      jsonl: JSON.stringify({name:"a\u00A0b",result:"success"}),
      junitArtifacts: [{content:'\uFEFF\r\n<testsuite\t><testcase\tname \r= \n"a\u00A0b"\r\n></testcase \t\r\n></testsuite> \r\n'}]
    });
    expect(result).toMatchObject({status:"available", total:1, duplicate_reports_removed:1, incomplete:false});
  });
});

describe("exact decoded JSONL test member identity", () => {
  it.each([
    '{"name":"changed","result":"failure","result":"success"}',
    '{"name":"different","n\\u0061me":"changed","result":"success"}',
    '{"name":"changed","result":"success","execution":0,"execution":1}',
    '{"name":"changed","result":"success","metadata":{"id":1,"id":2}}'
  ])("excludes ambiguous records without discarding independent observations: %s", (raw) => {
    const result = normalizeJobTestResults({jsonl: '{"name":"independent","result":"failure"}\n'+raw});
    expect(result).toMatchObject({status:"partial",total:1,failed:1,passed:0,malformed_jsonl_records:1,incomplete:true});
    expect(observedTestCounts(result)).toBeNull();
  });
  it("allows escaped braces, repeated member names in separate objects, and keys with escaped quotes",()=> {
    const raw=JSON.stringify({name:'"{}\\ escaped',result:"success",meta:[{"a:b":1},{"a:b":2}],"a\"b":3});
    expect(normalizeJobTestResults({jsonl:raw})).toMatchObject({status:"available",total:1,passed:1,incomplete:false});
  });
});

describe("exact decoded test identity whitespace",()=>{
  it.each([
    [{name:" case",classname:"Suite",file:"file.kt"}, '<testsuite><testcase name="case" classname="Suite" file="file.kt"><failure/></testcase></testsuite>'],
    [{name:"case",classname:"Suite ",file:"file.kt"}, '<testsuite><testcase name="case" classname="Suite" file="file.kt"><failure/></testcase></testsuite>'],
    [{name:"case",classname:"Suite",file:" file.kt"}, '<testsuite><testcase name="case" classname="Suite" file="file.kt"><failure/></testcase></testsuite>'],
    [{name:"case\t",classname:"Suite",file:"file.kt"}, '<testsuite><testcase name="case" classname="Suite" file="file.kt"><failure/></testcase></testsuite>']
  ])("does not collapse a distinct decoded identity and suppress an observed failure: %j",(identity,content)=>{
    const summary=normalizeJobTestResults({jsonl:JSON.stringify({...identity,result:"success"}),junitArtifacts:[{content}]});
    expect(summary).toMatchObject({status:"available",total:2,passed:1,failed:1,duplicate_reports_removed:0,conflicting_statuses:0,incomplete:false});
  });
  it("reconciles identical leading/trailing whitespace and decoded referenced tabs exactly",()=>{
    const summary=normalizeJobTestResults({jsonl:JSON.stringify({name:" case\t",classname:"Suite ",file:" file.kt",result:"success"}),
      junitArtifacts:[{content:'<testsuite><testcase name=" case&#9;" classname="Suite " file=" file.kt"/></testsuite>'}]});
    expect(summary).toMatchObject({status:"available",total:1,passed:1,duplicate_reports_removed:1,incomplete:false});
  });
  it("does not accept an overlength decoded identity by stripping padding",()=>{
    const summary=normalizeJobTestResults({jsonl:JSON.stringify({name:" ".repeat(1024)+"a",result:"success"})});
    expect(summary).toMatchObject({status:"unavailable",total:0,malformed_jsonl_records:1,incomplete:true});
  });
});

describe("exact JSONL record grammar and decoded Unicode",()=>{
  it.each([
    '{"name":"\\ud800","result":"success"}',
    '{"name":"case","classname":"\\udc00","result":"success"}',
    '{"name":"case","result":"success","metadata":{"\\ud800":1}}',
    '\u00a0{"name":"case","result":"success"}',
    '{"name":"case","result":"success"}\uFEFF',
    '\u00a0'
  ])("excludes malformed structured evidence despite valid source bytes: %j",(raw)=>{
    const summary=normalizeJobTestResults({jsonl:'{"name":"independent","result":"failure"}\n'+raw});
    expect(summary).toMatchObject({status:"partial",total:1,failed:1,passed:0,malformed_jsonl_records:1,incomplete:true});
    expect(observedTestCounts(summary)).toBeNull();
  });
  it("accepts valid escaped supplementary characters and JSON grammar whitespace",()=>{
    const raw=' \t{"name":"\\ud83d\\ude00","result":"success","metadata":{"\\ud83d\\ude00":"\\ud83d\\ude00"}} \r\n\t \r\n';
    expect(normalizeJobTestResults({jsonl:raw})).toMatchObject({status:"available",total:1,passed:1,incomplete:false});
  });
});

describe("ignored JUnit lexical markup must still be well formed",()=>{
 const report='<testsuite><testcase name="observed-pass"/></testsuite>';
 it.each([
  '<!--bad--body-->'+report,
  '<testsuite><testcase name="observed-pass"/><!--bad---></testsuite>',
  '<testsuite><!--bad--body--><testcase name="observed-pass"/></testsuite>',
  '<??>'+report,
  '<? report?>'+report,
  '<?report! invalid?>'+report,
  '<?XML version="1.0"?>'+report,
  '<?xml nonsense?>'+report,
  '<?xml encoding="UTF-8" version="1.0"?>'+report,
  ' <?xml version="1.0"?>'+report,
  '<?xml version="1.0"?><?xml version="1.0"?>'+report,
  '<testsuite><testcase name="observed-pass"/><?xml version="1.0"?></testsuite>'
 ])("does not count a pass from malformed comments or processing instructions: %s",(content)=>{
  const summary=normalizeJobTestResults({jsonl:'{"name":"independent-failure","result":"failure"}',junitArtifacts:[{content}]});
  expect(summary).toMatchObject({status:"partial",total:1,failed:1,passed:0,junit_records:0,malformed_junit_reports:1,incomplete:true});
 });
 it("keeps valid comment/PI contents out of test outcomes, including XML declarations and Unicode PI names",()=>{
  const content='\uFEFF<?xml version = "1.0" encoding="UTF-8" standalone = \'yes\' ?><?report note?><testsuite><?résultat actual?><testcase name="observed-pass"><!--single-hyphen <failure/>--><?report <error/> ?></testcase></testsuite><!--end-->';
  expect(normalizeJobTestResults({junitArtifacts:[{content}]})).toMatchObject({status:"available",total:1,passed:1,failed:0,malformed_junit_reports:0,incomplete:false});
 });
});
