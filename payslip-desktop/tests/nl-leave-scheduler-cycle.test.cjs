'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../mini-apps/nl-leave-scheduler.html'), 'utf8');
const served = fs.readFileSync(path.join(__dirname, '../../payslip-updates/apps/nl-leave-scheduler.html'), 'utf8');
const model = source.slice(source.indexOf('  var LTS_STORAGE_KEY='), source.indexOf('  function addEmployee(){'));

function harness(saved, seed=true,knownDefaults=false) {
  const people = ['A','B','C','D'].map((name,i)=>({name, id:String(i+1),manager:['X','Y','Z','X'][i]}));
  const controls = new Proxy({}, {get(target,key){return target[key] ||= {value:'',checked:true,innerHTML:''};}});
  const persisted = new Map(saved ? [['dbt.nlLeave.ltsRotations',JSON.stringify(saved)]] : []);
  const ctx=vm.createContext({
    Date, window:{}, document:{getElementById(id){return controls[id];}},
    localStorage:{getItem:key=>persisted.get(key),setItem:(key,value)=>persisted.set(key,value)},
    DEFAULT_LIST:knownDefaults?people:[], ORDER_TEAMS:[], EMPLOYEES:people,
    ymd:d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),
    fromYMD:k=>new Date(...k.split('-').map((v,i)=>Number(v)-(i===1?1:0))),
    addDays:(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n),
    employeeRef:e=>'id:'+e.id, employeeByRef:r=>people.find(e=>'id:'+e.id===r) || null
  });
  vm.runInContext(model,ctx);
  ctx.activeOn=(e,d)=>(!e.activeFrom||ctx.ymd(d)>=e.activeFrom)&&(!e.activeThrough||ctx.ymd(d)<=e.activeThrough);
  const st=ctx.ensureLtsRotationState();
  if(seed){Object.assign(st.jan,{a:'id:1',b:'id:2'});Object.assign(st.jul,{a:'id:3',b:'id:4'});}
  const dates=(y,m=0,d=1)=>new Date(y,m,d);
  const agenda=(a,b)=>Array.from(ctx.ltsMaintenanceForRange(a,b),ev=>[ev.month,ev.year,ev.returning?.name,ev.starting?.name]);
  return {ctx,people,st,dates,agenda};
}

test('online and bundled schedulers are byte-for-byte identical', () => assert.equal(source,served));

test('standard calendar has fixed Jan and Jul phases, including opening an even year first', () => {
  const {dates,agenda} = harness();
  for (const y of [2028,2025,2026,2027,2028,2029,2030]){
    const [a,b,c,d]=y%2?['A','B','C','D']:['B','A','D','C'];
    assert.deepEqual(agenda(dates(y),dates(y,11,31)),[['January',y,a,b],['July',y,c,d]]);
  }
});

test('manual ranges show only the maintenance months they intersect', () => {
  const {dates,agenda} = harness();
  assert.deepEqual(agenda(dates(2027,6,10),dates(2027,8,1)),[['July',2027,'C','D']]);
  assert.deepEqual(agenda(dates(2027,7),dates(2027,10,30)),[]);
  assert.deepEqual(agenda(dates(2027,11,30),dates(2028,0,2)),[['January',2028,'B','A']]);
});

test('the generated July spans meet at the handover and still honour eligibility', () => {
  const {ctx,people,dates,agenda} = harness();
  const spans=Array.from(ctx.ltsIntervalsForRange(dates(2027,5,29),dates(2027,6,3)).filter(i=>i.label==='July rotation'),i=>[i.employee.name,ctx.ymd(i.start),ctx.ymd(i.end)]);
  assert.deepEqual(spans,[['C','2027-06-29','2027-06-30'],['D','2027-07-01','2027-07-03']]);
  people[2].activeThrough='2027-06-30';
  assert.deepEqual(agenda(dates(2027,6),dates(2027,6,31)),[['July',2027,undefined,'D']]);
});

test('switching standard timing does not clear custom timing or change the people', () => {
  const {dates,agenda,st} = harness();
  st.timingMode='custom'; st.jul.baseYear=2027; st.jul.baseActive='a';
  assert.deepEqual(agenda(dates(2027,6),dates(2027,6,31)),[['July',2027,'D','C']]);
  st.timingMode='standard';
  assert.deepEqual(agenda(dates(2027,6),dates(2027,6,31)),[['July',2027,'C','D']]);
  assert.equal(st.jul.baseActive,'a');
  st.enabled=false;
  assert.deepEqual(agenda(dates(2027),dates(2027,11,31)),[]);
});

test('existing explicit legacy phase and referenced employees are kept', () => {
  const {st,dates,agenda}=harness({enabled:true,jan:{a:'id:1',b:'id:2',baseYear:2027,baseActive:'a'},jul:{a:'id:3',b:'id:4',baseYear:2027,baseActive:'a'}});
  assert.equal(st.timingMode,'custom');
  assert.deepEqual(agenda(dates(2027),dates(2027,11,31)),[['January',2027,'B','A'],['July',2027,'D','C']]);
});

test('supports labels and pending roster refs without clearing the disabled state', () => {
  const {ctx,st,dates,agenda} = harness();
  st.enabled=false;
  const preset={january:{a:{ref:'id:1',label:'Exact A'},b:'id:2'},july:{c:{ref:'name:Future',label:'Exact C'},d:'id:4'}};
  const next=ctx.ltsStateFromPreset(JSON.stringify(preset),st);
  assert.equal(next.timingMode,'standard');
  assert.equal(next.enabled,false);
  assert.equal(next.jan.aLabel,'Exact A');
  ctx.window.LTS_ROTATIONS=next;
  next.enabled=true;
  const result=ctx.ltsMaintenanceForRange(dates(2027,6),dates(2027,6,31))[0];
  assert.equal(result.returnLabel,'Exact C');
  assert.equal(result.returning,null);
  assert.equal(ctx.validateLtsRotations().ok,false);
  assert.equal(ctx.ltsIntervalsForRange(dates(2027),dates(2027,11,31)).length,0);
});

test('rejects malformed, incomplete or duplicate presets without mutating saved selectors', () => {
  const {ctx,st}=harness();
  for(const raw of ['{', '{}', JSON.stringify({january:{a:'id:1',b:'id:1'},july:{c:'id:3',d:'id:4'}})]){
    assert.throws(()=>ctx.ltsStateFromPreset(raw,st));
  }
  assert.equal(st.jan.a,'id:1');
  assert.equal(st.jan.b,'id:2');
});

test('replaces provably automatic picks even if an old roster order differs', () => {
  const {st}=harness({enabled:true,timingMode:'standard',demoAuto:true,jan:{a:'id:3',b:'id:2',baseYear:2027,baseActive:'a'},jul:{a:'id:1',b:'id:4',baseYear:2027,baseActive:'b'}},false);
  assert.deepEqual([st.jan.aLabel,st.jan.bLabel,st.jul.aLabel,st.jul.bLabel],['Arnold Pompen','Carissa Johnson','Femke van der Laan','Christina Wong']);
  assert.equal(st.customRotation.jan.a,'id:3');
});
test('retains the unrelated ambiguous legacy state and never overrides a custom or disabled choice', () => {
  for(const [enabled,timingMode,demoAuto,refs] of [[true,'standard',false,['id:1','id:3','id:2','id:4']],[true,'custom',true,['id:1','id:2','id:3','id:4']],[false,'standard',true,['id:1','id:2','id:3','id:4']]]){
    const [a,b,c,d]=refs;
    const {st}=harness({enabled,timingMode,demoAuto,jan:{a,b,baseYear:2027,baseActive:'a'},jul:{a:c,b:d,baseYear:2027,baseActive:'a'}},false,true);
    assert.deepEqual([st.jan.a,st.jan.b,st.jul.a,st.jul.b],refs);assert.equal(st.enabled,enabled);
  }
});
test('moves the exact recognizable stale standard tuple to the demo preset with a reversible snapshot', () => {
  const {st}=harness({enabled:true,timingMode:'standard',demoAuto:false,jan:{a:'id:1',b:'id:2',baseYear:2027,baseActive:'a'},jul:{a:'id:3',b:'id:4',baseYear:2027,baseActive:'a'}},false,true);
  assert.equal(st.jan.aLabel,'Arnold Pompen');assert.equal(st.customRotation.jan.a,'id:1');
});

test('fixes the exact older alternate demo pair even when slots or phases are reversed', () => {
  for(const [ja,jb,jaPhase,juPhase] of [['id:34708-525','id:34709-4','b','b'],['id:34709-4','id:34708-525','a','a']]){
    const old={enabled:true,namedDemoVersion:1,timingMode:'custom',jan:{a:ja,b:jb,baseYear:2027,baseActive:jaPhase},jul:{a:'id:34708-410',b:'id:34708-9',baseYear:2027,baseActive:juPhase}};
    const {st}=harness(old,false);
    assert.equal(st.peoplePreset,'demo');
    assert.equal(st.timingMode,'standard');
    assert.equal(st.customRotation.timingMode,'custom');
    assert.equal(st.customRotation.jan.a,ja);
    assert.equal(st.customRotation.jul.a,'id:34708-410');
  }
});
test('leaves explicit Custom selection and disabled alternate presets authoritative', () => {
  for(const options of [{peoplePreset:'custom',enabled:true},{enabled:false}]){
    const {st}=harness({timingMode:'standard',jan:{a:'id:34708-525',b:'id:34709-4'},jul:{a:'id:34708-410',b:'id:34708-9'},...options},false);
    assert.equal(st.jan.a,'id:34708-525');
    assert.equal(st.enabled,options.enabled);
  }
});
