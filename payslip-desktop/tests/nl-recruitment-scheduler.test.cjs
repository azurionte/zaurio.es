"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {generateSchedule,toCsv,DEFAULT_VACANCIES,DEFAULT_STAGES} = require("../mini-apps/scheduler.js");

const options = overrides => ({startDate:"2028-02-26", cycleDays:7, cycles:3, seed:"Amsterdam",...overrides});

test("repeats the configured distribution, has unique synthetic IDs, and no contact details", () => {
  const rows = generateSchedule(options());
  assert.equal(new Set(rows.map(r => r.candidateId)).size, rows.length);
  assert.deepEqual([...new Set(rows.map(r => r.vacancy))],[
    "Service Desk","Product Manager","Allround Medewerker Magazine"
  ]);
  assert.equal(rows.every(r => /^NL-DEMO-/.test(r.candidateId) && !("email" in r)), true);
  for (let cycle=1; cycle<=3; cycle++) {
    for (const {title,counts} of DEFAULT_VACANCIES) {
      DEFAULT_STAGES.forEach((stage,index) => {
        assert.equal(rows.filter(r => r.cycle===cycle && r.vacancy===title && r.stage===stage).length,counts[index]);
      });
    }
  }
});

test("the seed is reproducible and can vary dates without changing the configured slots", () => {
  const baseline = generateSchedule(options());
  assert.deepEqual(baseline, generateSchedule(options()));
  const alternative = generateSchedule(options({seed:"Utrecht"}));
  assert.notDeepEqual(baseline,alternative);
  assert.deepEqual(baseline.map(r => r.candidateId),alternative.map(r => r.candidateId));
});

test("uses UTC cycle dates, crossing a leap day correctly, including one-day cycles", () => {
  const rows = generateSchedule(options({startDate:"2028-02-28",cycleDays:1}));
  assert.deepEqual([...new Set(rows.map(r => r.stageDate))],["2028-02-28","2028-02-29","2028-03-01"]);
  assert.ok(rows.every(r => r.applicationDate===r.stageDate));
  assert.ok(generateSchedule(options()).every(r => r.applicationDate<=r.stageDate && (r.stage!=="Applied" || r.applicationDate===r.stageDate)));
  for (const row of generateSchedule(options({startDate:"2027-03-27"}))) {
    const expectedStart = Date.UTC(2027,2,27) + (row.cycle-1)*7*86400000;
    assert.ok(Date.parse(row.applicationDate)>=expectedStart && Date.parse(row.stageDate)<expectedStart+7*86400000);
  }
});

test("supports edited titles, custom stages, and zero counts", () => {
  const rows = generateSchedule(options({stages:["New","Review"],vacancies:[{title:"Warehouse",counts:[0,1]}]}));
  assert.equal(rows.length,3);
  assert.ok(rows.every(r => r.vacancy==="Warehouse" && r.stage==="Review"));
  assert.deepEqual(generateSchedule(options({stages:["New"],vacancies:[{title:"Warehouse",counts:[0]}]})),[]);
});

test("rejects malformed or oversized input without normalising dates", () => {
  for (const data of [
    {startDate:"2026-02-30"},
    {startDate:"2026-13-01"},
    {startDate:"9999-12-30"},
    {startDate:"22-02-2002"},
    {cycleDays:0},
    {cycles:53},
    {stages:["A"," a "]},
    {stages:Array(1)},
    {vacancies:Array(1)},
    {vacancies:[{title:"",counts:[0,0,0,0,0,0]}]},
    {vacancies:[{title:"A",counts:[1]}]},
    {vacancies:[{title:"A",counts:Array(6)}]},
    {vacancies:[{title:"A",counts:[-1,0,0,0,0,0]}]},
    {vacancies:[{title:"A",counts:[0,0,0.5,0,0,0]}]},
    {vacancies:[{title:"A",counts:[500,500,500,500,500,500]}],cycles:52}
  ]) assert.throws(() => generateSchedule(options(data)));
});

test("CSV has a stable schema and protects custom labels from spreadsheet formulas", () => {
  const csv = toCsv([{candidateId:"NL-DEMO-1",vacancy:'=example("A,B")',stage:"@SUM",applicationDate:"2028-02-28",stageDate:"2028-03-01",cycle:1}]);
  assert.ok(csv.startsWith("\uFEFFCandidate ID,Vacancy,Stage,Application date,Stage date,Cycle\r\n"));
  assert.ok(csv.includes( "'=example(\"\"A,B\"\")" ));
  assert.ok(csv.includes(",'@SUM,2028-02-28,2028-03-01,1\r\n"));
});
