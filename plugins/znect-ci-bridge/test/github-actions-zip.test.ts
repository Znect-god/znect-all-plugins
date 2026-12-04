import {describe,it,expect} from "vitest";
import {readDiagnosticZip,diagnosticZipCrc32} from "../src/github-actions-zip.mjs";
import {zipFixture} from "./github-actions-zip-fixture";
const xml='<testsuite><testcase name="ok"/></testsuite>';
describe("bounded GitHub Actions diagnostic ZIP",()=>{
 it("extracts only selected stored/deflated JUnit reports and validates CRC",()=>{
  const result=readDiagnosticZip(zipFixture([{path:"TEST-unit.xml",content:xml,deflate:true,descriptor:true},{path:"junit.xml",content:xml},{path:"ignored.txt",content:"not exposed"}]));
  expect(result).toMatchObject({entriesObserved:3,reportCandidates:2,reportsInspected:2,reportSelectionComplete:true});
  expect(result.reports).toEqual([{content:xml},{content:xml}]);
  expect(diagnosticZipCrc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
 });
 it("rejects traversal, aliases, symlinks, file/directory conflicts and corruption",()=>{
  for(const rows of [[{path:"../junit.xml",content:xml}],[{path:"/junit.xml",content:xml}],[{path:"a\\junit.xml",content:xml}],[{path:"junit.xml",content:xml},{path:"JUNIT.xml",content:xml}],[{path:"junit.xml",content:xml,attrs:0xa1ff0000}],[{path:"a",content:"x"},{path:"a/junit.xml",content:xml}]]){
   expect(()=>readDiagnosticZip(zipFixture(rows))).toThrow();
  }
  const bytes=zipFixture([{path:"junit.xml",content:xml}]);bytes[39]^=1;expect(()=>readDiagnosticZip(bytes)).toThrow();
  expect(()=>readDiagnosticZip(bytes.slice(0,-1))).toThrow();
 });
 it("retains bounded coverage, never exposes arbitrary files or oversized XML",()=>{
  const data=readDiagnosticZip(zipFixture(Array.from({length:6},(_,i)=>({path:"TEST-"+i+".xml",content:xml}))));
  expect(data).toMatchObject({reportCandidates:6,reportsInspected:4,omittedReports:2,reportSelectionComplete:false});
  expect(readDiagnosticZip(zipFixture([{path:"junit.xml",content:"x".repeat(500001)}])).reportsInspected).toBe(0);
  expect(readDiagnosticZip(zipFixture([{path:"tokens/junit.xml",content:xml}])).reportCandidates).toBe(0);
 });
});
