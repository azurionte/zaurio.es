"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {generateSchedule,toTsv,taskDetails,DEFAULT_VACANCIES,countRequiredNames} = require("../mini-apps/scheduler.js");

const labels = count => Array.from({length:count}, (_, index) => "Candidate " + (index+1));
const schedule = overrides => generateSchedule({startDate:"2027-10-31",names:labels(50),months:12,...overrides});

test("uses 21 names in twelve months and opens 2,1,3,1 applications per four-month cycle", () => {
  const {rows,requiredNames,usedNames,unusedNames} = schedule();
  assert.equal(requiredNames,21);
  assert.equal(usedNames,21);
  assert.equal(unusedNames,29);
  assert.equal(rows.length,12*4 + 9*2);
  const started = rows.filter(row => row.action==="Applied");
  assert.deepEqual(started.map(row=>row.candidate),labels(21));
  const monthCounts = started.reduce((counts,row)=>counts.set(row.month,(counts.get(row.month)||0)+1),new Map());
  assert.deepEqual([...monthCounts.values()],[2,1,3,1,2,1,3,1,2,1,3,1]);
  assert.equal(rows.filter(row=>row.action==="Hired").length,12);
  assert.equal(rows.filter(row=>row.action==="Rejected").length,9);
  assert.equal(countRequiredNames(24),42);
});

test("keeps every candidate's vacancy and rotates the advancing and alternative vacancy slots", () => {
  const {rows} = schedule();
  const grouped = Map.groupBy(rows,row=>row.candidate);
  const hired = rows.filter(row=>row.action==="Hired");
  assert.deepEqual(hired.map(row=>row.vacancy),Array.from({length:12},(_,i)=>DEFAULT_VACANCIES[i%3]));
  for (const timeline of grouped.values()) {
    assert.equal(new Set(timeline.map(row=>row.vacancy)).size,1);
    assert.deepEqual(timeline.map(row=>row.action),timeline.length===4?["Applied","Interview","Hired","Failed probation"]:["Applied","Rejected"]);
  }
  for (const current of Map.groupBy(rows.filter(row=>row.action==="Applied"),row=>row.month).values()) {
    assert.equal(new Set(current.map(row=>row.vacancy)).size,current.length);
  }
  const rejectedVacancies = new Set(rows.filter(row => row.action==="Rejected").map(row => row.vacancy));
  assert.equal(rejectedVacancies.size,3);
});

test("calendar dates cross years, preserve the chosen day after a short month, and use the 20th as a separate effective date", () => {
  const {rows} = schedule({startDate:"2027-12-31",months:2,names:labels(3)});
  const first = rows.filter(row=>row.candidate==="Candidate 1");
  assert.deepEqual(first.map(row=>row.date),["2027-12-31","2028-01-31","2028-02-29","2028-03-31"]);
  assert.deepEqual(first.map(row=>row.effectiveDate),["","","","2028-04-20"]);
  assert.deepEqual(first.map(row=>row.followUp),[false,false,true,true]);
  const third = rows.filter(row=>row.candidate==="Candidate 3");
  assert.deepEqual(third.map(row=>row.date),["2028-01-31","2028-02-29","2028-03-31","2028-04-30"]);
  assert.equal(third[3].effectiveDate,"2028-05-20");
  assert.deepEqual(rows.filter(row=>row.date==="2028-01-31").map(row=>row.action),["Interview","Rejected","Applied"]);
  assert.ok(rows.every(row=>row.date>="2027-12-31"));
  const nonLeap = schedule({startDate:"2026-01-31",months:1,names:labels(2)});
  assert.equal(nonLeap.rows.find(row=>row.action==="Interview").date,"2026-02-28");
});

test("separates late contractual effects from follow-up actions and finishes the final cohorts", () => {
  const {rows} = schedule({startDate:"2026-01-31",months:4});
  const firstEnd = rows.find(row=>row.candidate==="Candidate 1"&&row.action==="Failed probation");
  assert.equal(firstEnd.date,"2026-04-30");
  assert.equal(firstEnd.effectiveDate,"2026-05-20");
  assert.equal(firstEnd.followUp,false);
  assert.ok(rows.filter(row=>row.date>="2026-05-01").every(row=>row.followUp));
  assert.ok(rows.some(row=>row.date==="2026-07-31"&&row.followUp));
  assert.equal(rows.filter(row=>row.action==="Failed probation").length,4);
});

test("trims and omits blank names, refuses duplicates, and reports shortages without reusing names", () => {
  const out = schedule({months:1,names:["  Eva Janssen  ","", " Amir Visser ","Noor de Jong"]});
  assert.deepEqual(out.rows.filter(row=>row.action==="Applied").map(row=>row.candidate),["Eva Janssen","Amir Visser"]);
  assert.equal(out.unusedNames,1);
  assert.throws(() => schedule({months:1,names:["Eva Janssen"," eva   JANSSEN "]}),/Duplicate candidate name/);
  assert.throws(() => schedule({months:1,names:["Eva Janssen"]}),error=>error.requiredNames===2&&error.availableNames===1);
  assert.throws(() => schedule({startDate:"2026-02-29"}),/valid start date/);
  assert.throws(() => schedule({months:25}),/1 and 24 months/);
  assert.throws(() => schedule({startDate:"9999-10-01",months:1}),/9999/);
  assert.throws(() => schedule({vacancies:["A","a","B"]}),/Duplicate vacancy/);
});

test("maps the five events to operator actions and explains the intended next stage", () => {
  const events = [
    ["Applied","Add Candidate","at Applied"],
    ["Interview","Move one step in recruitment","Applied to Interview"],
    ["Hired","Hire Candidate","Interview to Hired"],
    ["Rejected","Reject Candidate","Applied to Rejected"],
    ["Failed probation","Record Failed Probation","contractual exit date"]
  ];
  for (const [action,activity,detail] of events) {
    const task = taskDetails({action});
    assert.equal(task.activity,activity);
    assert.ok(task.detail.includes(detail));
  }
  assert.throws(() => taskDetails({action:"Unknown"}),/Unknown recruitment activity/);
});

test("Excel TSV has ten fixed columns and completed/comments are empty editable cells", () => {
  const output = toTsv([{month:"2027-12",date:"2027-12-31",candidate:"  =NOW()",vacancy:"\t+cmd\n",action:"Hired",effectiveDate:"",followUp:true}]);
  const [header,line] = output.split("\r\n");
  assert.equal(header,"Month\tPlanned Date\tActivity\tCandidate\tVacancy\tDetails\tEffective Exit Date\tFollow-up\tCompleted\tComments");
  const parts=line.split("\t");
  assert.deepEqual(parts,[
    "2027-12","2027-12-31","Hire Candidate","'  =NOW()","' +cmd ",
    "Move the candidate from Interview to Hired.","","Yes","",""
  ]);
  assert.ok(line.endsWith("\t\t"));
});

test("Excel keeps planned and effective dates separate and preserves chronological task order", () => {
  const input = schedule({startDate:"2027-12-31",months:2,names:labels(3)}).rows;
  const lines=toTsv(input).split("\r\n").slice(1).map(line=>line.split("\t"));
  assert.equal(lines.length,input.length);
  assert.deepEqual(lines.map(parts=>[parts[1],parts[3],parts[4]]), input.map(row=>[row.date,row.candidate,row.vacancy]));
  assert.deepEqual(lines.filter(parts=>parts[1]==="2028-01-31").map(parts=>parts[2]),[
    "Move one step in recruitment","Reject Candidate","Add Candidate"
  ]);
  assert.deepEqual(lines.find(parts=>parts[2]==="Record Failed Probation").slice(0,8),[
    "2028-03","2028-03-31","Record Failed Probation","Candidate 1","Service Desk",
    "Record the failed probation on the planned date. Use the Effective Exit Date as the contractual exit date.",
    "2028-04-20","Yes"
  ]);
  assert.ok(lines.every(parts=>parts.length===10 && parts[8]==="" && parts[9]===""));
});
