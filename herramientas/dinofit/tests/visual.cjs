const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const server=http.createServer((req,res)=>{
 const requested=new URL(req.url,'http://127.0.0.1').pathname;
 const name=requested==='/dinofit/'?'index.html':requested.replace('/dinofit/','');
 if(!['index.html','app.css','app.js','app-pantry.js','app-ui.js','app-chart-motion.js','app-events.js','app-pantry-v2.js','app-pantry-v3.js','app-pantry-v3.css'].includes(name)){res.writeHead(404);return res.end('not found')}
 const bytes=fs.readFileSync(path.join(root,name));res.writeHead(200,{'Content-Type':types[path.extname(name)]+';charset=utf-8'});res.end(bytes);
});
function listen(){return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)))}
async function main(){
 const port=await listen();const browser=await chromium.launch({headless:true,executablePath:process.env.DINOFIT_CHROME||undefined,args:['--no-sandbox']});
 const dir=path.join(__dirname,'visual');fs.mkdirSync(dir,{recursive:true});
 try{
 for(const [name,width,height] of [['desktop',1366,850],['iphone',390,844]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:name==='iphone',hasTouch:name==='iphone'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**',route=>route.fulfill({status:200,contentType:'application/javascript',body:"window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null},error:null})}})};"}));
  await page.goto('http://127.0.0.1:'+port+'/dinofit/',{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{
   state=defaultDocument({user_metadata:{full_name:'Persona de pruebas'}});
   state.weights=[109.0,108.4,108.1,107.7,107.9,107.4,107.1,106.8].map((w,i)=>({
    id:'synthetic-'+i,date:addDays('2026-04-11',i),weight:w,bodyFat:33.5-i*.2,
    bmi:40-i*.1,skeletalMuscle:30+i*.1,muscleMass:54+i*.06,
    protein:12.5+i*.07,bmr:1850-i*2,fatFreeMass:72+i*.1,subcutaneousFat:34-i*.12,
    visceralFat:24-i*.2,bodyWater:38.5+i*.2,boneMass:3.25
   }));

   // Six real-world-shaped synthetic entries; no remote data is touched.
   const foodDate='2026-04-18';
   const log=(id,meal,title,ingredients)=>({id,date:foodDate,meal,title,note:'',parts:ingredients.map(([foodId,qty])=>makePart(foodId,qty))});
   state.logs=[
    log('poultry','Comida','Solo pechuga de pollo',[['chicken',120]]),
    log('burgers','Comida','2 burgers de pollo + salteados',[['burger-chicken',2],['saute-chicken',56.25],['saute-frank',56.25],['oil',7]]),
    log('coffee','Desayuno','Café con leche desnatada',[['coffee',2],['milk',120]]),
    log('flan-a','Otro','Flan proteico',[['flan',1]]),
    log('flan-b','Otro','Flan proteico',[['flan',1]]),
    log('yopro','Otro','YoPRO',[['yopro',1]])
   ];

   state.profile.targetWeight=85;state.trackingStartDate='2026-04-11';
   selectedDate='2026-04-18';account={id:'synthetic',user_metadata:{}};
   document.querySelector('#authGate').hidden=true;
   document.querySelector('#privatePage').hidden=false;
   document.querySelector('#identityName').textContent='Prueba';
   render();
  });
  const screenshot=path.join(dir,name+'-weight.png');
  await page.screenshot({path:screenshot,fullPage:true});
  const measure=()=>page.evaluate(()=>({
    horizontalOverflow:document.documentElement.scrollWidth-innerWidth,
    selectedTab:document.querySelector('.dashboard-tab.selected')?.dataset.tab,
    tabs:document.querySelectorAll('.dashboard-tab').length,
    charts:document.querySelectorAll('svg.chart-svg').length,
    mainWidth:document.querySelector('.main').getBoundingClientRect().width,
    saveText:document.querySelector('#saveStatus').textContent
  }));
  let measured=await measure();
  assert.equal(measured.tabs,4,'four sections');
  assert.equal(measured.selectedTab,'weight','weight selected by default');
  assert.equal(await page.locator('#content h1').innerText(),'Mi día');
  assert.equal(await page.locator('#privatePage').getByText(/guardado en tu cuenta/i).count(),0);
  for(const w of name==='iphone'?[320,width]:[width]){
   await page.setViewportSize({width:w,height});
   const header=await page.locator('.topbar').evaluate(el=>{
    const calendar=el.querySelector('#calendarBar').getBoundingClientRect(),sync=el.querySelector('.dino-sync').getBoundingClientRect();
    const toggle=el.querySelector('#sidebarToggle').getBoundingClientRect();
    return {fits:toggle.right<=calendar.left&&calendar.right<=sync.left&&sync.right<=innerWidth,
     inline:Math.abs(calendar.top+calendar.height/2-sync.top-sync.height/2)<2};
   });
   assert.ok(header.fits&&header.inline,'date, sync and navigation fit on one row at '+w);
  }
  await page.setViewportSize({width,height});
  const route=key=>page.locator('.nav button[data-view="'+key+'"]');
  await page.evaluate(()=>{
   window.routeHeader=document.querySelector('.topbar');
   window.routeSidebar=document.querySelector('#dinoSidebar');
  });
  const direction=()=>page.evaluate(()=>document.documentElement.dataset.dinoViewMotion??null);
  const waitRoute=async(expected,nav,heading)=>{
   await page.waitForFunction(()=>document.getAnimations().some(a=>a.animationName==='dino-route-enter'));
   assert.equal(await direction(),expected,'page transition follows the navigation order');
   assert.equal(await route(nav).getAttribute('aria-current'),'page','current navigation link is announced');
   assert.ok(await page.locator('#content').getByRole('heading',{name:heading,level:1}).isVisible());
   assert.ok(await page.evaluate(()=>window.routeHeader===document.querySelector('.topbar')&&window.routeSidebar===document.querySelector('#dinoSidebar')),'navigation retains live header and sidebar nodes');
   assert.ok(await page.evaluate(()=>getComputedStyle(document.documentElement).viewTransitionName==='none'),'the root is not captured');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+3),'page motion causes no horizontal overflow');
   await page.waitForFunction(()=>!document.documentElement.dataset.dinoViewMotion);
  };
  await route('pantry').click();
  await waitRoute('forward','pantry',/Despensa/);
  await route('today').click();
  await waitRoute('back','today','Mi día');
  assert.equal(await page.locator('#globalDate').inputValue(),'2026-04-18','returning from Despensa preserves the selected date');
  await page.locator('[data-action="date-today"]').click();
  assert.equal(await page.locator('#globalDate').inputValue(),await page.evaluate(()=>isoToday()),'Hoy still returns explicitly to today');
  await page.evaluate(()=>selectCalendarDay('2026-04-18'));
  await page.evaluate(()=>{render()});
  assert.equal(await direction(),null,'routine data render starts no page motion');
  await page.evaluate(()=>{
   document.querySelector('.nav [data-view="pantry"]').click();
   document.querySelector('.nav [data-view="history"]').click();
  });
  assert.equal(await route('history').getAttribute('aria-current'),'page','latest rapid navigation wins before the first snapshot commits');
  await page.waitForFunction(()=>!document.getAnimations().some(a=>a.animationName==='dino-route-enter'));
  assert.equal(await route('history').getAttribute('aria-current'),'page','a skipped transition cannot override the latest selection');
  await page.emulateMedia({reducedMotion:'reduce'});
  await route('today').click();
  assert.equal(await route('today').getAttribute('aria-current'),'page');
  assert.equal(await direction(),null,'reduced motion navigates without a snapshot');
  assert.equal(await page.locator('#globalDate').inputValue(),'2026-04-18','reduced motion preserves the selected date too');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{document.startViewTransition=undefined;});
  await route('pantry').click();
  assert.equal(await route('pantry').getAttribute('aria-current'),'page');
  assert.equal(await direction(),null,'unsupported browsers navigate without motion');
  await page.evaluate(()=>{delete document.startViewTransition;document.querySelector('.nav [data-view="today"]').click()});
  await page.waitForFunction(()=>!document.documentElement.dataset.dinoViewMotion);
  await page.evaluate(()=>{selectCalendarDay('2026-04-18')});
  const motion=key=>page.evaluate(key=>document.getAnimations().some(a=>a.id==='dino-'+key),key);
  await page.evaluate(()=>{
   state.weights.at(-1).alternates=[{weight:106.9,time:'08:15'}];
   state.weights.push({id:'archived-history',date:'2026-03-20',weight:110});
  });
  await route('history').click();
  await waitRoute('forward','history','Historial de mediciones');
  const results=page.locator('#dfh-body .dfh-reading');
  assert.equal(await results.count(),8,'history starts with all existing measurements');
  await page.locator('#dfh-range-7').click();
  assert.ok(await motion('history-range'));
  assert.equal(await results.count(),7,'range does not change underlying records');
  await page.locator('#dfh-range-all').click();
  const searchHistory=page.locator('#dfh-search');
  await searchHistory.fill('2026-04-18');
  assert.equal(await results.count(),1);
  assert.equal(await page.locator(':focus').getAttribute('id'),'dfh-search');
  await page.evaluate(()=>{document.querySelector('#dfh-search').setSelectionRange(3,7);render()});
  assert.deepEqual(await searchHistory.evaluate(el=>[document.activeElement===el,el.selectionStart,el.selectionEnd]),[true,3,7]);
  const alternate=page.locator('#dfh-control-alt-2026-04-18');
  await alternate.focus();await page.keyboard.press('Enter');
  const extra=page.locator('#dfh-room-alt-2026-04-18');
  assert.ok(await motion('history-expand'));
  await extra.getByText('08:15').waitFor();
  await page.keyboard.press('Enter');
  assert.equal(await alternate.getAttribute('aria-expanded'),'false');
  await page.keyboard.press('Enter');
  assert.equal(await alternate.getAttribute('aria-expanded'),'true');
  await page.waitForFunction(()=>!document.querySelector('#dfh-room-alt-2026-04-18').inert);
  assert.equal(await page.locator(':focus').getAttribute('id'),'dfh-control-alt-2026-04-18');
  const archive=page.locator('#dfh-control-archive');
  await archive.click();
  const archivePanel=page.locator('#dfh-room-archive');
  await archivePanel.getByText('20 mar').waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});await archive.click();
  assert.equal(await archivePanel.isVisible(),false,'archive closes immediately with reduced motion');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await route('settings').click();await waitRoute('forward','settings','Ajustes');
  assert.equal(await page.getByRole('group',{name:'Datos personales'}).count(),1);
  assert.equal(await page.getByRole('group',{name:'Seguimiento'}).count(),1);
  assert.equal(await page.locator('.df-settings-session').getByRole('button',{name:'Cerrar sesión'}).count(),1);
  await route('today').click();await waitRoute('back','today','Mi día');
  await page.evaluate(()=>{selectCalendarDay('2026-04-18')});
  const datePrev=page.getByRole('button',{name:'Día anterior'});
  await datePrev.focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator('#globalDate').inputValue(),'2026-04-17');
  assert.equal(await page.locator(':focus').getAttribute('data-action'),'date-prev','date keyboard focus retained');
  assert.ok(await motion('date-label')&&await motion('date-panel'),'manual day changes animate only their surfaces');
  await page.evaluate(()=>selectCalendarDay('2026-04-18'));
  assert.equal(await motion('date-panel'),false,'programmatic date refresh does not animate');
  await page.locator('[data-action="weight-new"]').focus();await page.keyboard.press('Enter');
  const fitModal=page.locator('#modalMount');
  assert.ok(await motion('modal-open'),'measurement opens with a motion from its control');
  await page.keyboard.press('Escape');
  assert.ok(await motion('modal-close'),'escape reverses the measurement animation');
  assert.equal(await page.locator('#modalMount .modal-backdrop').getAttribute('inert'),'','dismissed dialog is noninteractive during exit');
  assert.equal(await page.locator(':focus').getAttribute('data-action'),'weight-new','dismissal returns focus');
  await fitModal.waitFor({state:'hidden'});
  await page.keyboard.press('Enter');
  await page.locator('#modalMount .modal-backdrop').click({position:{x:3,y:3}});
  assert.equal(await page.locator(':focus').getAttribute('data-action'),'weight-new','outside-click restores focus');
  await page.evaluate(()=>document.querySelector('[data-action="weight-new"]').click());
  await page.waitForTimeout(280);
  assert.equal(await page.locator('#weightForm').isVisible(),true,'an old closing callback cannot remove a reopened modal');
  await page.keyboard.press('Escape');await fitModal.waitFor({state:'hidden'});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.keyboard.press('Enter');
  assert.equal(await motion('modal-open'),false,'reduced motion has no modal entrance');
  await page.keyboard.press('Escape');
  assert.equal(await fitModal.isVisible(),false,'reduced motion dismisses immediately');
  await datePrev.focus();await page.keyboard.press('Enter');
  assert.equal(await motion('date-label'),false,'reduced motion has no date travel');
  await page.evaluate(()=>selectCalendarDay('2026-04-18'));
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{
   window.retainedDate=document.querySelector('#globalDate');
   window.retainedDate.focus();
   render();
  });
  assert.ok(await page.evaluate(()=>window.retainedDate===document.querySelector('#globalDate')&&document.activeElement===window.retainedDate),'rerender keeps the real date input and focus');
  const navMotion=()=>page.evaluate(()=>{
   const slider=document.querySelector('#dinoSidebar .nav');
   return slider.dataset.dinoNavReady===''&&parseFloat(slider.style.getPropertyValue('--dino-nav-w'))>0;
  });
  assert.equal(await navMotion(),true,'active navigation has a measured live indicator');
  await page.getByRole('button',{name:'Ocultar navegación'}).click();
  assert.ok(await page.evaluate(()=>document.querySelector('#dinoSidebar').inert),'closing navigation cannot capture focus');
  await page.locator('#dinoSidebar').waitFor({state:'hidden'});
  assert.equal(await page.getByRole('button',{name:'Mostrar navegación'}).getAttribute('aria-expanded'),'false');
  await page.getByRole('button',{name:'Mostrar navegación'}).click();
  await page.locator('#dinoSidebar').waitFor({state:'visible'});
  await page.evaluate(()=>{
   const toggle=document.querySelector('#sidebarToggle');toggle.click();toggle.click();
   toast('Primer aviso');toast('Último aviso');
  });
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('#dinoSidebar')).visibility==='visible'&&!document.querySelector('#dinoSidebar').inert);
  assert.equal(await page.locator('#toast').innerText(),'Último aviso','the latest rapid feedback wins');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>document.querySelector('#sidebarToggle').click());
  assert.equal(await page.locator('#dinoSidebar').isVisible(),false,'reduced motion closes navigation immediately');
  await page.evaluate(()=>document.querySelector('#sidebarToggle').click());
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{
   window.restoreDinoFrom=db.from;window.fixtureReads=0;
   revision=20;
   db.from=()=>({select:()=>({eq:()=>({maybeSingle:async()=>{
    window.fixtureReads++;
    await new Promise(resolve=>setTimeout(resolve,240));
    return {data:{document:structuredClone(state),revision:21},error:null};
   }})})});
  });
  const sync=page.locator('.dino-sync');
  await sync.click();
  await page.waitForFunction(()=>document.querySelector('.dino-sync').dataset.syncState==='busy');
  assert.match(await sync.innerText(),/Sincronizando/);
  await page.waitForFunction(()=>document.querySelector('.dino-sync').dataset.syncState==='success');
  assert.equal(await sync.innerText(),'Sincronizado');
  assert.ok(await motion('sync-complete'),'only a successful check earns the sync pulse');
  assert.match(await page.locator('#syncDetail').innerText(),/Comprobado a las \d\d:\d\d/);
  assert.equal(await page.evaluate(()=>window.fixtureReads),1,'visible sync feedback adds no API calls');
  assert.equal(await page.evaluate(()=>revision),21,'sync actually fetches the latest remote revision');
  await page.waitForFunction(()=>document.querySelector('.dino-sync').dataset.syncState==='idle');
  assert.equal(await sync.innerText(),'Sincronizar');
  assert.match(await page.locator('#syncDetail').innerText(),/Comprobado a las/,'real last-checked time stays visible');
  await page.evaluate(()=>{db.from=window.restoreDinoFrom;delete window.restoreDinoFrom;});
  assert.ok(measured.charts>=1,'weight chart visible');
  assert.ok(measured.horizontalOverflow<=3,'weight horizontal overflow: '+JSON.stringify(measured));
  const tabGeometry=()=>page.locator('.dashboard-tabs').evaluate(list=>{
   const tabs=[...list.querySelectorAll('[role=tab]')],bounds=list.getBoundingClientRect(),selected=list.querySelector('[aria-selected=true]');
   const selectedBounds=selected.getBoundingClientRect();
   const colRows=new Map();
   for(const tab of tabs){const top=Math.round(tab.getBoundingClientRect().top);colRows.set(top,(colRows.get(top)||0)+1);}
   const viewport=document.documentElement.clientWidth;
   const visible=el=>el&&el.getClientRects().length>0;
   const textFits=(el,tab)=>{
    const text=document.createRange();text.selectNodeContents(el);
    const bounds=tab.getBoundingClientRect();
    return [...text.getClientRects()].every(rect=>rect.left>=bounds.left-1&&rect.right<=bounds.right+1&&rect.top>=bounds.top-1&&rect.bottom<=bounds.bottom+1);
   };
   return {rows:new Set(tabs.map(tab=>Math.round(tab.getBoundingClientRect().top))).size,
    cols:[...colRows.values()],pageOverflow:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-viewport,
    minHeight:Math.min(...tabs.map(tab=>tab.getBoundingClientRect().height)),
    maxHeight:Math.max(...tabs.map(tab=>tab.getBoundingClientRect().height)),
    overflow:list.scrollWidth-list.clientWidth,scroll:list.scrollLeft,
    allShown:tabs.every(tab=>{const rect=tab.getBoundingClientRect();return rect.left>=bounds.left-1&&rect.right<=bounds.right+1&&rect.left>=-1&&rect.right<=viewport+1;}),
    intact:tabs.every(tab=>tab.scrollWidth<=tab.clientWidth+1&&tab.scrollHeight<=tab.clientHeight+1&&[...tab.querySelectorAll('.eyebrow,.dashboard-value,.micro')].filter(visible).every(el=>textFits(el,tab))),
    labels:tabs.map(tab=>[...tab.querySelectorAll('.dashboard-label-full,.dashboard-value,.micro')].map(n=>n.textContent.trim())),
    visibleLabels:tabs.map(tab=>[...tab.querySelectorAll('.eyebrow')].filter(visible).map(el=>el.textContent.trim())),
    visibleValues:tabs.every(tab=>visible(tab.querySelector('.dashboard-value'))),
    names:tabs.map(tab=>tab.getAttribute('aria-label')),
    fullyShown:selectedBounds.left>=bounds.left-1&&selectedBounds.right<=bounds.right+1};
  });
  const initialTabs=await tabGeometry();
  const assertTabFit=(g,wide,description)=>{
   assert.deepEqual(g.cols,[4],`${description}: all four cards in one row`);
   assert.ok(g.intact&&g.allShown&&g.minHeight>=44&&g.maxHeight<122,`${description}: full content, visible cards, compact touch targets`);
   assert.ok(g.pageOverflow<=0&&g.overflow<=0&&g.scroll===0,`${description}: neither the page nor the summary scrolls horizontally (${JSON.stringify(g)})`);
   assert.ok(g.visibleValues&&g.labels.every((l,i)=>l.length===3&&l.every(text=>text&&g.names[i].includes(text))),`${description}: full accessible labels and complete visible values`);
   assert.deepEqual(g.visibleLabels,wide?g.labels.map(([label])=>[label]):[['Peso'],['Ritmo'],['Objetivo'],['Kcal']],`${description}: visible labels fit without truncation`);
  };
  assertTabFit(initialTabs,name==='desktop',name);
  if(name==='desktop'){
   for(const narrow of [320,350,390]){
    await page.setViewportSize({width:narrow,height:844});
    const narrowTabs=await tabGeometry();
    assertTabFit(narrowTabs,false,`${narrow}px`);
    assert.deepEqual(narrowTabs.labels,initialTabs.labels,'narrow widths preserve exact labels, values and hints');
    for(const id of ['composition','goal','nutrition','weight']){
     await page.locator('#dashboard-tab-'+id).click();
     const selected=await tabGeometry();
     assertTabFit(selected,false,`${narrow}px ${id}`);
     assert.equal(await page.locator('#dashboard-panel').getAttribute('aria-labelledby'),'dashboard-tab-'+id,'each tab opens its own panel');
    }
   }
   await page.setViewportSize({width,height});
  }else{
   await page.locator('#dashboard-tab-nutrition').tap();
   assert.equal(await page.locator('#dashboard-panel').getAttribute('aria-labelledby'),'dashboard-tab-nutrition','the compact row accepts a touch tap');
  }
  const weightTab=page.locator('#dashboard-tab-weight');
  await weightTab.focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await motion('day-tab'),'switching dashboard tabs animates the panel');
  assert.equal(await page.locator(':focus').getAttribute('id'),'dashboard-tab-composition','arrow activates and retains keyboard focus');
  assert.equal(await page.locator('#dashboard-panel').getAttribute('aria-labelledby'),'dashboard-tab-composition');
  await page.keyboard.press('End');
  assert.equal(await page.locator(':focus').getAttribute('id'),'dashboard-tab-nutrition');
  const endTabs=await tabGeometry();
  assertTabFit(endTabs,name==='desktop','keyboard-selected area');
  await page.evaluate(()=>render());
  assert.ok((await tabGeometry()).fullyShown,'rightmost active area remains visible during an ordinary refresh');
  await page.locator('#dashboard-tab-nutrition').focus();
  await page.keyboard.press('Home');
  assert.equal(await page.locator(':focus').getAttribute('id'),'dashboard-tab-weight');
  await page.locator('[data-action=forecast-mode][data-mode=active]').click();
  assert.ok(await motion('chart-mode'),'switching a graph mode animates only the graph');
  assert.equal(await page.locator('[data-action=forecast-mode][data-mode=active]').getAttribute('aria-pressed'),'true');
  await page.locator('[data-action=dashboard-tab][data-tab=composition]').click();
  measured=await measure();
  assert.equal(measured.selectedTab,'composition');
  assert.equal(await page.locator('.composition-key').count(),15,'interactive body composition legend');
  assert.ok(measured.horizontalOverflow<=3,'composition horizontal overflow');
  await page.screenshot({path:path.join(dir,name+'-composition.png'),fullPage:true});
  await page.locator('[data-action=composition-metric][data-id=fatKg]').click();
  assert.equal(await page.locator('[data-action=composition-metric][data-id=fatKg]').getAttribute('aria-pressed'),'true');
  assert.ok((await page.locator('#dashboard-panel').innerText()).includes('Vista individual: Grasa calculada'));
  await page.locator('[data-action=composition-all]').click();
  assert.ok((await page.locator('#dashboard-panel').innerText()).includes('Vista comparativa'));
  await page.locator('[data-action=dashboard-tab][data-tab=goal]').click();
  assert.ok((await page.locator('#dashboard-panel').innerText()).includes('Tu camino hasta'));
  await page.locator('[data-action=add-activity]').click();
  assert.ok(await page.locator('#activityForm').isVisible());
  await page.getByRole('radio',{name:'Caminar'}).focus();await page.keyboard.press('Space');
  assert.equal(await page.getByRole('radio',{name:'Caminar'}).isChecked(),true);
  await page.getByRole('button',{name:'30 min',exact:true}).click();
  assert.equal(await page.locator('#activityForm [name=minutes]').inputValue(),'30');
  assert.equal(await page.getByRole('button',{name:'30 min',exact:true}).getAttribute('aria-pressed'),'true');
  await page.locator('#activityForm [name=minutes]').fill('32');
  assert.equal(await page.getByRole('button',{name:'30 min',exact:true}).getAttribute('aria-pressed'),'false');
  await page.locator('[data-action=close-modal]').first().click();
  await page.screenshot({path:path.join(dir,name+'-goal.png'),fullPage:true});
  await page.locator('[data-action=dashboard-tab][data-tab=nutrition]').click();
  const radial=page.locator('.df-radial-live'),radialCenter=radial.locator('.df-radial-center');
  const radialClick=key=>radial.locator('[data-radial-click="'+key+'"] .df-radial-label').click();
  const radialOpen=async key=>{await radialCenter.click();if(key)await radialClick(key);};
  const radialChoose=ref=>radial.locator('[data-ref="'+ref+'"] .df-radial-label').click();
  const radialDone=async label=>{await radial.locator('.df-radial-confirmation').filter({hasText:label}).waitFor();await page.waitForFunction(()=>document.querySelector('.df-radial-center')?.textContent==='+');};
  await page.evaluate(()=>{persistNow=async()=>true});
  assert.equal(await page.locator('.quick-foods-section').count(),0,'only the radial control under the summary');
  await radialOpen();await radial.getByText('No hay existencias disponibles.').waitFor();
  await radialCenter.click();
  await page.waitForFunction(()=>document.querySelector('[data-radial-stage]').dataset.level==='closed');
  await radialCenter.focus();
  await page.evaluate(()=>{
   document.querySelector('.df-radial-center').click();
   document.querySelector('.diary-summary-title h2').click();
  });
  await page.waitForTimeout(200);
  assert.equal(await radialCenter.getAttribute('aria-expanded'),'false','outside click interrupts even an opening in progress');
  await radialOpen();await radial.getByText('No hay existencias disponibles.').waitFor();
  await page.evaluate(()=>{
   const c=document.querySelector('.df-radial-center');c.click();c.click();
  });
  await page.waitForTimeout(200);
  assert.equal(await radialCenter.getAttribute('aria-expanded'),'true','rapid second click reverses the radial close');
  await page.locator('.diary-summary-title h2').click();
  await page.waitForFunction(()=>document.querySelector('[data-radial-stage]').dataset.level==='closed');
  const stockBeforeQuickChecks=await page.evaluate(()=>structuredClone(state.pantry));
  await page.evaluate(()=>{
   state.foods.push({id:'mercadona-3819',name:'Pl\u00e1tano de Canarias',unit:'g',factor:1,kcal:96,category:'fruit'});
   DinoPantry.recount('mercadona-3819',220,2);render();
  });
  const sequence=await page.evaluate(async()=>{
   const center=document.querySelector('.df-radial-center'), width=center.offsetWidth;
   const pulse=getComputedStyle(center,'::after').animationName;
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   const stage=center.closest('[data-radial-stage]'), opts=stage.querySelector('[data-radial-options]');
   const ring=stage.querySelector('.df-radial-halo>i');
   center.click();
   const immediately=opts.childElementCount===0;
   let waveSeen=false, pressedAway=false;
   for(let frame=0;frame<70&&!opts.childElementCount;frame++){
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(!opts.childElementCount&&Number(getComputedStyle(ring).opacity)>.16)waveSeen=true;
    if(!opts.childElementCount&&Number(getComputedStyle(center).opacity)<.67)pressedAway=true;
   }
   return {width,pulse,reduced,immediately,waveSeen,pressedAway,plusGone:center.textContent!=='+'};
  });
  assert.equal(sequence.width,72);
  if(!sequence.reduced){
   assert.equal(sequence.pulse,'df-radial-invite');
   assert.equal(sequence.immediately,true,'no option mounts at the beginning of the wave');
   assert.equal(sequence.pressedAway,true,'the center visibly recedes before the options');
   assert.equal(sequence.plusGone,true,'the + is replaced by Back when the options mount');
   assert.equal(sequence.waveSeen,true,'the inward wave is visible before any option mounts');
  }
  const banana='\u{1f34c}';
  assert.equal(await radial.locator('[data-radial-click="fruit"]').getAttribute('data-icon'),banana);
  await radialClick('fruit');
  assert.equal(await radial.locator('[data-ref="mercadona-3819"]').getAttribute('data-icon'),banana);
  await page.evaluate(pantry=>{state.pantry=pantry;state.foods=state.foods.filter(f=>f.id!=='mercadona-3819');render();},stockBeforeQuickChecks);
  await page.evaluate(()=>{DinoPantry.recount('activia-cereales',1);DinoPantry.recount('coffee',3);render()});
  await radialOpen('dessert');
  await radial.locator('[data-ref="activia"] .df-radial-label').waitFor();
  assert.equal(await radial.locator('.df-radial-option').count(),1);
  await page.evaluate(()=>{DinoPantry.recount('milk',360);DinoPantry.recount('cola',400);render()});
  await radialOpen('drink');await radialChoose('cola');
  await radial.getByRole('button',{name:'Registrar 250 ml'}).waitFor();
  await page.evaluate(()=>{window.dfTestGlass=document.querySelector('.df-radial-glass');window.dfTestLiquid=window.dfTestGlass.querySelector('[data-dino-liquid-depth]');window.dfTestRadial=document.querySelector('.df-radial-live');window.dfTestRadialRect=window.dfTestRadial.getBoundingClientRect().height;});
  await radial.getByRole('button',{name:'Añadir 50 ml'}).click();
  await radial.getByRole('button',{name:'Registrar 300 ml'}).waitFor();
  assert.equal(await page.evaluate(()=>window.dfTestLiquid.style.transform),'translateY(0px)','drawing stops at its 250 ml reference while the measured volume keeps increasing');
  assert.ok(await page.evaluate(()=>window.dfTestGlass===document.querySelector('.df-radial-glass')),'amount changes keep the glass mounted');
  assert.equal(await page.locator(':focus').getAttribute('data-radial-click'),'plus','amount changes retain focus');
  await page.evaluate(()=>render());
  assert.ok(await page.evaluate(()=>window.dfTestGlass===document.querySelector('.df-radial-glass')),'unrelated renders keep the glass mounted');
  await radial.getByRole('button',{name:'Restar 50 ml'}).click();
  await radial.getByRole('button',{name:'Restar 50 ml'}).click();
  assert.equal(await page.evaluate(()=>window.dfTestLiquid.style.transform),'translateY(5.6px)','liquid recedes within the glass');
  await page.waitForFunction(()=>new DOMMatrix(getComputedStyle(window.dfTestLiquid).transform).m42>5.5);
  await page.evaluate(()=>{
   const plus=document.querySelector('[data-radial-click="plus"]'),minus=document.querySelector('[data-radial-click="less"]');
   plus.click();getComputedStyle(window.dfTestLiquid).transform;
   minus.click();getComputedStyle(window.dfTestLiquid).transform;
   plus.click();
  });
  assert.equal(await page.evaluate(()=>window.dfTestLiquid===document.querySelector('.df-radial-glass [data-dino-liquid-depth]')),true,'rapid reversals never recreate the liquid');
  await page.waitForFunction(()=>new DOMMatrix(getComputedStyle(window.dfTestLiquid).transform).m42<.1);
  const beforePour=await page.evaluate(()=>state.logs.length);
  await page.evaluate(()=>{persistNow=()=>new Promise(resolve=>{window.dfTestSaved=resolve;});});
  await radial.getByRole('button',{name:'Registrar 250 ml'}).click();
  const inFlight=await page.evaluate(()=>({
   same:window.dfTestRadial===document.querySelector('.df-radial-live'),size:window.dfTestRadial.getBoundingClientRect().height,
   previousSize:window.dfTestRadialRect,center:window.dfTestRadial.querySelector('.df-radial-center').textContent,
   pending:window.dfTestRadial.querySelector('[data-radial-stage]').dataset.saving,
   confirmed:!!window.dfTestRadial.querySelector('.df-radial-confirmation')
  }));
  assert.deepEqual(inFlight,{same:true,size:inFlight.previousSize,previousSize:inFlight.previousSize,center:'←',pending:'true',confirmed:false},'pending save must not re-create, move or confirm the radial');
  await page.evaluate(()=>{window.dfTestSaved(true);persistNow=async()=>true;});
  await radialDone('Coca-Cola');
  assert.equal(await page.evaluate(()=>state.logs.length),beforePour+1);
  assert.equal(await page.evaluate(()=>state.logs.at(-1).parts[0].qty),250);
  assert.equal(await page.evaluate(()=>DinoPantry.stock('cola').qty),150);
  await page.emulateMedia({reducedMotion:'reduce'});
  const instant=await page.evaluate(()=>{
   const stage=document.querySelector('[data-radial-stage]'),center=stage.querySelector('.df-radial-center');
   center.click();
   const opened=stage.dataset.level==='root', wait=stage.dataset.transition==='running';
   const rings=[...stage.querySelectorAll('.df-radial-halo>i')].flatMap(el=>el.getAnimations()).length;
   center.click();
   return {opened,wait,rings,closed:stage.dataset.level==='closed'};
  });
  assert.deepEqual(instant,{opened:true,wait:false,rings:0,closed:true},'reduced motion is immediately operable with no wave');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>{state.logs.pop();render()});
  if(name==='iphone'){
   for(const narrow of [320,350,390]){
    await page.setViewportSize({width:narrow,height});
    assertTabFit(await tabGeometry(),false,`${narrow}px stocked mobile diary`);
   }
   await page.setViewportSize({width,height});
  }
  assert.ok(await page.locator('.diary-meal-step[data-id="Cena"]').isVisible(),'meal arc shows dinner');
  assert.equal(await page.locator('.diary-meal-step[data-id="Cena"] b').count(),0,'empty periods show no count');
  assert.equal(await page.locator('.diary-meal-segment.is-logged').count(),2,'only registered periods are illuminated');
  assert.equal(await page.locator('.diary-meal-segment').count(),4,'four workday-independent segments');
  await page.getByRole('button',{name:'Editar referencia diaria'}).click();
  await page.locator('#diaryReferenceForm input').fill('2050');
  await page.locator('#diaryReferenceForm button[type=submit]').click();
  assert.equal(await page.evaluate(()=>state.profile.diaryReferenceKcal),2050);
  assert.match(await page.locator('.diary-gauge').getAttribute('aria-label'),/2050|2[.\s]050/);
  await page.getByRole('button',{name:'Editar referencia diaria'}).click();
  await page.getByRole('button',{name:'Usar la báscula'}).click();
  assert.equal(await page.evaluate(()=>state.profile.diaryReferenceKcal),null);
  for(const name of ['macros','energy','clock'])assert.ok(await page.locator('.diary-chart-'+name).isVisible());
  if(name==='iphone'){
   for(const narrow of [320,350,390,430]){
    await page.setViewportSize({width:narrow,height});
    const layout=await page.locator('.diary-chart-grid').evaluate(grid=>{
     const items=[...grid.querySelectorAll('.diary-chart')],bounds=items.map(x=>x.getBoundingClientRect());
     const fits=items.every(item=>{
      const card=item.getBoundingClientRect(),title=item.querySelector('h3').getBoundingClientRect(),
       button=item.querySelector('.diary-chart-head button').getBoundingClientRect();
      return title.right<=button.left+1&&button.right<=card.right+1&&item.scrollWidth<=item.clientWidth+1&&
       [...item.querySelectorAll('.diary-meal-step-name')].every(label=>{
        const itemBounds=label.getBoundingClientRect(),parent=label.parentElement.getBoundingClientRect();
        return itemBounds.left>=parent.left-1&&itemBounds.right<=parent.right+1;
       });
     });
     return {oneRow:bounds.every(b=>Math.abs(b.top-bounds[0].top)<1),fits,horizontalOverflow:document.documentElement.scrollWidth-innerWidth};
    });
    assert.ok(layout.oneRow&&layout.fits&&layout.horizontalOverflow<=0,narrow+'px: all three cards fully fit in one row '+JSON.stringify(layout));
   }
   await page.setViewportSize({width,height});
  }
  assert.equal(await page.locator('.diary-macro-legend').count(),0,'no text columns collide with the donut');
  const macro=page.getByRole('button',{name:/Proteínas:/});
  assert.ok(await macro.isVisible(),'protein has an interactive segment');
  await macro.focus();
  await page.keyboard.press('Enter');
  assert.match(await page.locator('.diary-donut-caption').innerText(),/Proteínas\s.* g/s);
  if(name==='iphone'){
   await page.setViewportSize({width:844,height:390});
   const macroBounds=await page.locator('.diary-donut-caption').boundingBox();
   const chartBounds=await page.locator('.diary-chart-macros').boundingBox();
   assert.ok(macroBounds.x>=chartBounds.x&&macroBounds.x+macroBounds.width<=chartBounds.x+chartBounds.width,'landscape caption stays inside its card');
   await page.screenshot({path:path.join(dir,'iphone-landscape-nutrition.png'),fullPage:true});
   await page.setViewportSize({width,height});
  }
  const summaryGeometry=()=>page.evaluate(()=>{
   const rect=s=>document.querySelector(s).getBoundingClientRect();
   const summary=rect('.nutrition-overview'),quick=rect('.df-radial-live');
   return [summary.height,quick.top+scrollY];
  });
  const closedSummary=await summaryGeometry();
  const assertConnected=async (side)=>{
   await page.waitForFunction(()=>document.querySelector('#diary-details-panel')?.style.getPropertyValue('--diary-reveal')==='0%');
   const geometry=await page.evaluate(()=>{
    const grid=document.querySelector('.diary-chart-grid');
    const card=grid.querySelector('.diary-card-open').getBoundingClientRect();
    const panel=grid.querySelector('#diary-details-panel');
    const p=panel.getBoundingClientRect(),path=grid.querySelector('.diary-joined-outline path');
    return {shape:path.getAttribute('d'),count:grid.querySelectorAll('.diary-joined-outline path').length,
     inFlow:getComputedStyle(panel).position!=='absolute',touches:Math.abs(p.top-card.bottom)<2,
     fillsLeft:Math.abs(p.left-card.left)<2,fillsRight:Math.abs(p.right-card.right)<2};
   });
   assert.equal(geometry.count,1,'one outline');
   assert.match(geometry.shape,/^M[^NZ]+Z$/,'closed continuous contour without invalid points');
   assert.ok((geometry.shape.match(/Q/g)||[]).length>=6,'the contour rounds both interior and exterior corners');
   assert.ok(!geometry.inFlow&&geometry.touches&&(side==='left'?geometry.fillsLeft:geometry.fillsRight));
   assert.deepEqual(await summaryGeometry(),closedSummary,'summary and quick-add stay in place');
  };
  const openingDiary=await page.evaluate(()=>{
   document.querySelector('.diary-chart [data-id="nutrition"]').click();
   return {progress:diarySurface?.progress,frame:diarySurface?.frame!=null};
  });
  assert.deepEqual(openingDiary,{progress:0,frame:true},'opening schedules the joined reveal instead of jumping to the end');
  assert.ok(await page.locator('.diary-expand-left>#diary-details-panel').isVisible(),'nutrition opens from its left card');
  await assertConnected('left');
  assert.deepEqual(await page.locator('.diary-nutrient-grid dt').allTextContents(),await page.evaluate(()=>dfNutritionSummary(dayLogs().flatMap(e=>e.parts)).filter(r=>r.total!==null).map(r=>r.label)),'only known nutrient totals are shown');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button',{name:'Detalle nutricional'}).getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator(':focus').getAttribute('data-id'),'nutrition');
  await page.waitForFunction(()=>document.querySelector('#diary-details-panel').hidden);
  await page.getByRole('button',{name:'Detalle nutricional'}).click();
  await page.waitForFunction(()=>diarySurface?.progress===1);
  const closing=await page.evaluate(()=>{
   const panel=document.querySelector('#diary-details-panel'),button=document.querySelector('.diary-chart [data-id="nutrition"]');
   window.previewDiaryPanel=panel;button.click();
   return {closing:diarySurface?.closing,visible:!panel.hidden,inert:panel.inert,expanded:button.getAttribute('aria-expanded')};
  });
  assert.deepEqual(closing,{closing:true,visible:true,inert:true,expanded:'false'},'overlay starts closing but is already inaccessible');
  assert.deepEqual(await summaryGeometry(),closedSummary,'closing does not disturb the widgets or radial');
  await page.evaluate(()=>document.querySelector('.diary-chart [data-id="nutrition"]').click());
  await page.waitForFunction(()=>diarySurface?.progress===1);
  assert.ok(await page.evaluate(()=>window.previewDiaryPanel===document.querySelector('#diary-details-panel')),'a second tap reverses the existing overlay');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>document.querySelector('.diary-chart [data-id="nutrition"]').click());
  assert.equal(await page.locator('#diary-details-panel').isVisible(),false,'reduced motion closes immediately');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.getByRole('button',{name:'Ver diario completo'}).click();
  assert.ok(await page.locator('.diary-expand-right>#diary-details-panel').isVisible(),'diary opens from its right card');
  await assertConnected('right');
  await page.getByRole('button',{name:/Almuerzo: 2 registros/}).click();
  assert.equal(await page.locator('#diary-details-panel').getAttribute('data-detail'),'Comida');
  assert.equal(await page.locator('.food-record-card').count(),2,'the arc period filters records');
  await page.getByRole('button',{name:'Ver diario completo'}).click();
  assert.equal(await page.locator('.food-record-card').count(),6,'six food cards after opening records');
  assert.equal(await page.locator('[data-flat-diary] > .food-record-card').count(),6,'every period shares one grid');
  assert.equal(await radialCenter.isVisible(),false,'the + cannot cover the diary dropdown');
  assert.equal(await page.locator('.diary-detail-group').count(),0,'no separate meal headings');
  assert.equal(await page.locator('.plate-gallery').count(),0,'duplicate gallery must not render');
  assert.equal(await page.locator('.nutrition-overview').count(),1,'one panel contains summary and food diary');
  assert.equal(await page.locator('.food-record-card [data-action=edit-food]').count(),6,'one editable item for each meal log');
  assert.equal(await page.locator('button[data-action="diary-details"][data-id="Desayuno"]').count(),1,'breakfast in meal clock');
  assert.equal(await page.locator('.food-record-card.tone-lunch').count(),2,'lunch has two food cards');
  const tileLayout=await page.locator('.food-record-card.tone-lunch').evaluateAll(cards=>cards.map(card=>{
   const tile=card.getBoundingClientRect(),icon=card.querySelector('.food-card-art').getBoundingClientRect(),
    heading=card.querySelector('h3').getBoundingClientRect(),button=card.querySelector('.food-delete-button').getBoundingClientRect();
   return {top:tile.top,width:tile.width,height:tile.height,iconBeside:Math.abs(icon.top-heading.top)<4&&icon.right<=heading.left,
    actionsFit:button.right<=tile.right-2};
  }));
  assert.ok(Math.abs(tileLayout[0].top-tileLayout[1].top)<2,'two diary tiles share the row');
  assert.ok(tileLayout.every(x=>x.iconBeside&&x.actionsFit&&x.width<230&&x.height<125),'icon, details and actions fit in compact tiles: '+JSON.stringify(tileLayout));
  assert.ok((await page.locator('.nutrition-overview').innerText()).includes('825'),'daily calories preserved');
  const art=await page.evaluate(()=>({
   icons:document.querySelector('.food-record-card.tone-lunch .food-picture-icons')?.innerText,
   burgerIcons:[...document.querySelectorAll('.food-record-card')].find(card=>card.querySelector('h3')?.textContent==='2 burgers de pollo + salteados')?.querySelector('.food-picture-icons')?.innerText,

   nutritionFits:getComputedStyle(document.querySelector('#diary-details-panel')).overflowY==='visible',
   cardsFit:document.querySelector('.food-record-grid').scrollHeight<=document.querySelector('.food-record-grid').clientHeight+2
  }));
  assert.ok(art.icons?.includes('🍗'),'chicken shown as food illustration');
  assert.ok(art.burgerIcons?.includes('🍔'),'burger illustration exists');

  assert.equal(art.nutritionFits,true,'no inner scrolling in nutrition area');
  assert.equal(art.cardsFit,true,'no inner scrolling in food diary');
  measured=await measure();
  assert.ok(measured.horizontalOverflow<=3,'nutrition horizontal overflow');
  const chartGeometry=await page.evaluate(()=>{
   const rect=s=>document.querySelector(s)?.getBoundingClientRect();
   const clock=rect('.diary-meal-arc svg');
   const steps=[...document.querySelectorAll('.diary-meal-step')];
   const title=rect('.diary-summary-title h2'),complete=rect('.diary-summary-title .diary-complete');
   const gauge=rect('.diary-gauge-track'),readout=rect('.diary-gauge-readout');
   const pencil=rect('.diary-reference-edit'),head=rect('.diary-chart-energy .diary-chart-head');
   return {aligned:steps.length===4,
     filled:clock.width>50&&clock.height>20&&clock.width>clock.height,
     header:complete.x>=title.right&&Math.abs((complete.top+complete.bottom-title.top-title.bottom)/2)<3,
     separated:readout.top>gauge.top+gauge.height*.2&&readout.bottom<=gauge.bottom+4&&readout.left<=gauge.left&&readout.right>=gauge.right,
     pencil:pencil.right<=head.right+1&&pencil.top>=head.top-1&&pencil.bottom<=head.bottom+1};
  });
  assert.equal(chartGeometry.aligned,true,'colored segments are concentric');
  assert.equal(chartGeometry.filled,true,'clock quarters fill the circle');
  assert.equal(chartGeometry.header,true,'day complete is aligned to the right of the title');
  assert.equal(chartGeometry.separated,true,'calorie readout is centred inside the arc');
  assert.equal(chartGeometry.pencil,true,'the edit control stays inside the gauge heading');
  await page.screenshot({path:path.join(dir,name+'-nutrition.png'),fullPage:true});
  await page.locator('.food-record-card [data-action=edit-food]').first().click();
  assert.ok(await page.locator('#foodForm').isVisible(),'existing meal opens editable without losing it');
  await page.locator('[data-action=close-modal]').first().click();
  await page.keyboard.press('Escape');
  const initialFoodLogs=await page.evaluate(()=>structuredClone(state.logs));
  await radialOpen('dessert');await radialChoose('activia');await radialDone('Activia');
  assert.equal(await page.locator('#foodForm').count(),0,'yogurt registers directly');
  assert.equal(await page.evaluate(()=>state.logs.at(-1).meal),'Merienda','yogurt is inferred as a snack');
  assert.equal(await page.evaluate(()=>state.logs.length),initialFoodLogs.length+1);
  const added=await page.evaluate(()=>state.logs.at(-1).id);
  await page.getByRole('button',{name:'Ver diario completo'}).click();
  await page.locator('[data-action=delete-food][data-id="'+added+'"]').click();
  assert.ok(await page.locator('[data-action=confirm-in-app]').isVisible(),'delete shows an in-app confirmation');
  assert.equal(await page.evaluate(()=>state.logs.length),initialFoodLogs.length+1);
  await page.locator('[data-action=confirm-in-app]').click();
  assert.equal(await page.evaluate(()=>state.logs.length),initialFoodLogs.length);
  await page.evaluate(()=>{state.logs=[];selectedDate='2026-04-18';diaryDetails=null;render();});
  await radialOpen('drink');await radialChoose('coffee');await radialDone('Caf\u00e9');
  assert.equal(await page.evaluate(()=>state.logs.at(-1).meal),'Desayuno','first coffee is recorded as breakfast');
  await radialOpen('drink');await radialChoose('coffee');await radialDone('Caf\u00e9');
  assert.equal(await page.evaluate(()=>state.logs.at(-1).meal),'Desayuno','a second coffee before lunch is still breakfast');
  await page.evaluate(({logs,pantry})=>{state.logs=logs;state.pantry=pantry;render();},{logs:initialFoodLogs,pantry:stockBeforeQuickChecks});
  // Test a browser left open overnight, without affecting any real user data.
  await page.evaluate(()=>{
    lastObservedToday='2026-04-18';
    followCurrentDay=true;
    refreshCalendarDay('2026-04-19');
  });
  assert.equal(await page.locator('#globalDate').inputValue(),'2026-04-19','new day selected automatically');
  assert.equal(await page.locator('.food-record-card').count(),0,'yesterday food must not appear on the new day');
  assert.equal(await page.locator('.plate-gallery').count(),0,'duplicate gallery never appears');
  await page.getByRole('button',{name:'Ver diario completo'}).click();
  assert.ok((await page.locator('#dashboard-panel').innerText()).includes('Sin registros para este momento'));
  await page.evaluate(()=>selectCalendarDay('2026-04-18'));
  assert.equal(await page.locator('.food-record-card').count(),6,'yesterday records remain accessible');
  // An explicit historical view remains selected when midnight arrives.
  await page.evaluate(()=>{
    lastObservedToday='2026-04-18';
    followCurrentDay=false;
    refreshCalendarDay('2026-04-19');
  });
  assert.equal(await page.locator('#globalDate').inputValue(),'2026-04-18');
  assert.equal(await page.locator('.food-record-card').count(),6);
  await page.locator('[data-action=date-prev]').click();
  assert.match(await page.locator('#calendarBar .date-info strong').innerText(),/17 abr/);
  await page.locator('[data-action=dashboard-tab][data-tab=weight]').click();
  await page.locator('[data-action=weight-new]').first().click();
  assert.ok(await page.locator('#weightForm').isVisible());
  await page.locator('[data-action=close-modal]').first().click();

  // Despensa: single-tap stock tiles; no consumption buttons or ingredient shopping mistakes.
  await page.locator('button[data-view="pantry"]').click();
  await page.locator('#content').getByRole('heading',{name:/Despensa/,level:1}).waitFor();
  await page.waitForFunction(()=>!document.documentElement.dataset.dinoViewMotion);
  await page.locator('#pantry3-tab-consumables').focus();await page.keyboard.press('ArrowRight');
  assert.ok(await motion('pantry-tab'),'pantry responds to keyboard and moves its panel');
  assert.equal(await page.locator(':focus').getAttribute('id'),'pantry3-tab-raw');
  assert.equal(await page.locator('#pantry3Panel').getAttribute('aria-labelledby'),'pantry3-tab-raw');
  await page.keyboard.press('Home');
  const pantrySearch=page.locator('[data-action="pantry3-search-toggle"]');
  await pantrySearch.click();
  assert.ok(await motion('pantry-search'),'pantry search opens with a local reveal');
  assert.equal(await page.locator(':focus').getAttribute('id'),'pantrySearch');
  await page.keyboard.press('Escape');
  assert.equal(await pantrySearch.getAttribute('aria-expanded'),'false');
  assert.equal(await page.locator(':focus').getAttribute('data-action'),'pantry3-search-toggle');
  assert.equal(await page.locator('#pantry3SearchPanel').evaluate(el=>el.inert),true);
  await page.locator('#pantry3SearchPanel').waitFor({state:'hidden'});
  const matchedDisclosure=await page.evaluate(async()=>{
   const control=document.querySelector('[data-action="pantry3-search-toggle"]');
   const panel=document.querySelector('#pantry3SearchPanel');
   const player=()=>panel.getAnimations().find(a=>a.id==='dino-pantry-search');
   const height=()=>panel.getBoundingClientRect().height;
   control.click();
   const opening=player(),duration=opening.effect.getTiming().duration;
   await opening.ready;opening.currentTime=duration*.5;
   const midOpen=height(),startFrames=opening.effect.getKeyframes().map(f=>[f.height,f.opacity]);
   control.click();
   const closing=player();
   const sameAnimation=closing===opening;
   await closing.ready;closing.currentTime=duration*.5;
   const midClose=height(),reversed=closing.playbackRate<0,closingInert=panel.inert;
   control.click();const reopened=player();
   await reopened.ready;reopened.finish();await reopened.finished;
   return {sameAnimation,midOpen,midClose,reversed,closingInert,startFrames,
     keptOpen:!panel.hidden&&!panel.inert&&control.getAttribute('aria-expanded')==='true'};
  });
  assert.equal(matchedDisclosure.sameAnimation,true,'close reverses same measured reveal');
  assert.equal(matchedDisclosure.reversed,true);
  assert.equal(matchedDisclosure.closingInert,true);
  assert.ok(matchedDisclosure.midOpen>0&&Math.abs(matchedDisclosure.midOpen-matchedDisclosure.midClose)<1);
  assert.equal(matchedDisclosure.keptOpen,true,'immediate reversal restores the same panel');
  await pantrySearch.click();
  await page.locator('#pantry3SearchPanel').waitFor({state:'hidden'});
  assert.equal(await page.locator('[role="tab"]').count(),3,'exactly three exclusive tabs');
  assert.equal(await page.locator('[role="tabpanel"]').count(),1,'only one pantry panel');
  assert.ok(await page.locator('.pantry3-tile').count()>5,'compact inventory tiles');
  assert.equal(await page.locator('#calendarBar').isVisible(),false,'no diary calendar in pantry');
  assert.equal(await page.locator('#content [data-action="pantry2-eat"]').count(),0,'no consume shortcut in pantry');
  assert.equal(await page.locator('#content [data-action="pantry3-buy-quick"]').count(),0,'no buttons cluttering individual tiles');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=3,true,'no pantry horizontal overflow');
  await page.screenshot({path:path.join(dir,name+'-pantry-compact.png'),fullPage:true});
  await page.locator('[data-action="pantry3-open"][data-id="coffee"]').click();
  assert.ok(await page.locator('#pantry3BuyForm').isVisible());
  for(const [action,panel,key] of [['pantry3-nutrition','#pantry3Nutrition','pantry-nutrients'],['pantry3-edit-buy','#pantry3Advanced','pantry-edit']]){
   const control=page.locator('[data-action="'+action+'"]');
   await control.focus();await page.keyboard.press('Enter');
   assert.ok(await motion(key));assert.equal(await control.getAttribute('aria-expanded'),'true');
   await page.keyboard.press('Enter');
   assert.ok(await motion(key));assert.equal(await control.getAttribute('aria-expanded'),'false');
   assert.equal(await page.locator(panel).evaluate(el=>el.inert),true);
   await page.locator(panel).waitFor({state:'hidden'});
   assert.equal(await page.locator(':focus').getAttribute('data-action'),action);
  }
  assert.equal(await page.locator('.pantry3-choice').count(),2,'preset box sizes: 10 and 20 capsules');
  const bigBox=page.locator('[data-action="pantry3-select-size"][data-size="20"]');
  await bigBox.click();
  assert.equal(await bigBox.getAttribute('aria-pressed'),'true');
  await page.locator('[data-action="pantry3-package-plus"]').click();
  assert.equal(await page.locator('#pantry3BuyForm [name="packages"]').inputValue(),'2');
  assert.ok(await motion('pantry-pack-count'),'pack count responds where the value changes');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.getAnimations().some(a=>a.id==='dino-pantry-pack-count'));
  await page.locator('[data-action="pantry3-package-minus"]').click();
  assert.equal(await page.locator('#pantry3BuyForm [name="packages"]').inputValue(),'1');
  assert.equal(await motion('pantry-pack-count'),false,'reduced motion steps the amount without movement');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('#pantry3BuyForm button[type="submit"]').click();
  assert.ok(await motion('pantry-stock-updated'),'return to the updated stock quantity after saving');
  assert.equal(await page.locator(':focus').getAttribute('data-id'),'coffee','focus returns to the updated tile');
  assert.equal(await page.evaluate(()=>DinoPantry.stock('coffee').qty),20,'one purchased box adds 20 capsules');
  await page.locator('[data-action="pantry3-open"][data-id="activia-cereales"]').click();
  await page.locator('#pantry3BuyForm button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>DinoPantry.stock('activia-cereales').qty),4,'one Activia pack adds four yogurts');
  await page.locator('[data-action="pantry3-open"][data-id="cheese"]').click();
  await page.locator('[data-action="pantry3-select-size"][data-size="13"]').click();
  await page.locator('#pantry3BuyForm button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>DinoPantry.stock('cheese').qty),13,'one cheese package adds 13 slices');
  await page.locator('[data-action="pantry3-tab"][data-id="raw"]').click();
  assert.equal(await page.locator('[role="tabpanel"]').count(),1,'raw is exclusive');
  assert.equal(await page.locator('.pantry3-tile').filter({hasText:'Activia'}).count(),0);
  await page.locator('[data-action="pantry3-open"][data-id="garlic"]').click();
  assert.ok((await page.locator('#pantry3BuyForm').innerText()).includes('bolsa congelada'),'garlic purchased in frozen bags');
  await page.locator('#pantry3BuyForm [name="size"]').fill('250');
  await page.locator('#pantry3BuyForm button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>DinoPantry.stock('garlic').qty),250,'250g garlic bag counted');
  await page.locator('[data-action="pantry3-open"][data-id="oil"]').click();
  assert.ok((await page.locator('#pantry3BuyForm').innerText()).includes('botella'),'oil bottle not a tray');
  await page.locator('[data-action="close-modal"]').first().click();
  await page.locator('[data-action="pantry3-open"][data-id="chicken"]').click();
  assert.ok((await page.locator('#pantry3BuyForm').innerText()).includes('bandeja'));
  await page.locator('#pantry3BuyForm [name="size"]').fill('619');
  await page.locator('#pantry3BuyForm [name="pieces"]').fill('5');
  await page.locator('#pantry3BuyForm button[type="submit"]').click();
  assert.equal(await page.evaluate(()=>DinoPantry.stock('chicken').qty),619,'619g pack recorded');
  assert.equal(await page.evaluate(()=>DinoPantry.stock('chicken').pieces),5,'five fillets recorded');
  await page.locator('[data-action="pantry3-tab"][data-id="tuppers"]').click();
  assert.equal(await page.locator('[role="tabpanel"]').count(),1);
  assert.equal(await page.locator('#content [data-action="pantry2-eat-tupper"]').count(),0,'no consume button in pantry tuppers');
  await page.locator('[data-action="pantry2-cook"]').first().click();
  await page.locator('#pantry2Recipe').selectOption('chicken');
  const sameEditors=await page.evaluate(()=>{
   const pencil=document.querySelector('[data-action="pantry3-ingredient-edit"]');
   const editor=document.querySelector('#pantry3-ingredient-edit-0');
   const input=editor.querySelector('input[type="number"]');
   pencil.click();pencil.click();pencil.click();
   return editor.querySelector('input[type="number"]')===input&&pencil.getAttribute('aria-expanded')==='true'&&!editor.inert;
  });
  assert.equal(sameEditors,true,'quick reversals leave the same ingredient fields open');
  const cookDetails=page.locator('[data-action="pantry3-cook-details"]');
  await cookDetails.click();
  assert.ok(await motion('pantry-cook-details'));
  assert.equal(await cookDetails.getAttribute('aria-expanded'),'true');
  await cookDetails.click();
  assert.equal(await page.locator('#pantry3CookDetails').evaluate(el=>el.inert),true);
  await page.locator('#pantry3CookDetails').waitFor({state:'hidden'});
  await page.locator('[data-action="pantry3-ingredient-edit"]').first().click();
  await page.locator('[data-action="pantry3-cook-number"][data-value="2"]').click();
  const half=page.locator('#pantry2CookForm [data-action="pantry3-portion"][data-fraction="0.5"]').first();
  await half.click();
  assert.equal(await half.getAttribute('aria-pressed'),'true');
  assert.ok(await motion('pantry-portion'),'the ingredient total acknowledges the portion change');
  const perTupper=await page.locator('#pantry2CookForm [data-basic-qty]').first().inputValue();
  assert.equal(perTupper,'154.75','half 619g pack distributed across two tuppers');
  await page.locator('#pantry2CookForm button[type="submit"]').last().click();
  assert.equal(await page.evaluate(()=>DinoPantry.available().length),2,'two prepared tuppers');
  assert.equal(await page.evaluate(()=>DinoPantry.stock('chicken').qty),309.5,'half tray debited exactly once');
  assert.equal(await page.locator('.pantry3-tupper-tile').count(),1,'prepared food grouped compactly');
  await page.locator('.pantry3-tupper-tile').first().click();
  assert.equal(await page.locator('.pantry3-tupper-line').count(),2,'individual tuppers editable');
  await page.locator('[data-action="close-modal"]').first().click();
  // Consumption remains exclusively available through the diary.
  await page.locator('button[data-view="today"]').click();
  await page.locator('[data-action="dashboard-tab"][data-tab="nutrition"]').click();
  assert.equal(await page.locator('#calendarBar').isVisible(),true,'calendar returns in diary');
  assert.equal(await page.getByText('Tuppers disponibles',{exact:true}).count(),0,'the kcal tab never shows a standalone stock list');
  await page.evaluate(()=>selectCalendarDay(DinoPantry.available()[0].date));
  const openDetails=page.getByRole('button',{name:'Ocultar detalle'});
  if(await openDetails.isVisible())await openDetails.click();
  await radialOpen('tupper');await radialClick('plain');
  const quickTupper=radial.locator('[data-radial-click="item"] .df-radial-label');
  await quickTupper.first().waitFor();
  assert.equal(await quickTupper.count(),1,'two identical portions share a shortcut');
  assert.match(await quickTupper.innerText(),/2 disp\./);
  await quickTupper.click();await radialDone('pechuga');
  await radialOpen('tupper');await radialClick('plain');
  await quickTupper.first().waitFor();
  assert.equal(await quickTupper.count(),1,'shortcut stays with the remaining portion');
  assert.match(await quickTupper.innerText(),/1 disp\./);
  for(const level of ['tupper','root','closed']){await radialCenter.click();await page.waitForFunction(level=>document.querySelector('[data-radial-stage]').dataset.level===level,level);}
  assert.ok((await tabGeometry()).fullyShown,'active tab stays visible after recording a tupper rerenders the diary');
  assert.equal(await page.evaluate(()=>DinoPantry.available().length),1,'one consumed, one remains');
  assert.equal(await page.evaluate(()=>DinoPantry.stock('chicken').qty),309.5,'no double debit');
  const mealId=await page.evaluate(()=>state.logs.find(x=>x.pantryTupperId)?.id);
  const tupperId=await page.evaluate(id=>state.logs.find(x=>x.id===id)?.pantryTupperId,mealId);
  if(!await page.locator('.food-record-grid').first().isVisible())await page.locator('[data-action="diary-details"][data-id="all"]').click();
  assert.equal(await page.locator('.food-record-grid .food-record-card').filter({hasText:'Solo pechuga de pollo'}).count(),1,'actual tupper type appears in the food diary');
  await page.locator('[data-action="edit-food"][data-id="'+mealId+'"]').click();
  await page.locator('#foodForm [data-food-id="chicken"]').fill('140');
  await page.locator('#foodForm button[type="submit"]').click();
  assert.equal(await page.evaluate(id=>state.logs.find(x=>x.id===id)?.pantryTupperId,mealId),tupperId,'editing preserves tupper link');
  assert.equal(await page.evaluate(()=>DinoPantry.stock('chicken').qty),309.5,'editing cannot debit raw twice');
  await page.evaluate(()=>{activeView='pantry';const l=state.logs.find(x=>x.pantryTupperId);state.logs=state.logs.filter(x=>x.id!==l.id);render()});
  assert.equal(await page.evaluate(()=>DinoPantry.available().length),2,'deleting diary entry restores prepared tupper');
  assert.equal(await page.locator('#calendarBar').isVisible(),false);
  assert.ok((await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth))<=3,'no mobile overflow');
  await page.screenshot({path:path.join(dir,name+'-pantry-compact-filled.png'),fullPage:true});


  // Exercise the real nested picker with synthetic order history on both viewports.
  const fakeMercadonaJpeg=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#67a66a';ctx.fillRect(0,0,32,32);return canvas.toDataURL('image/jpeg');
  });
  await page.route('**/functions/v1/dinofit-push/**',route=>{
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type'};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   const isImage=route.request().url().endsWith('/image');
   return route.fulfill({status:200,headers,json:isImage?{ok:true,image:fakeMercadonaJpeg}:{ok:true,publicKey:'AQ'}});
  });
  await page.evaluate(()=>{
   db.auth.getSession=async()=>({data:{session:{access_token:'synthetic-catalog-token'}},error:null});
   const staple={id:'fit-line-oats',name:'Avena clásica de ensayo',productId:'fic-oats',pack:'Paquete 500 g',qty:2,cents:299,
    imageUrl:'https://prod-mercadona.imgix.net/images/abc123.jpg'};
   const other={id:'fit-red',name:'Fruta de prueba',productId:'fic-fruit',pack:'500 g',qty:1,cents:170};
   const unnamed={id:'fit-other',name:'Producto sin categoría de ensayo',pack:'Unidad',qty:1,cents:199};
   const fillers=Array.from({length:12},(_,i)=>({...unnamed,id:'fit-filler-'+i,name:'Ensayo de línea '+(i+1)}));
   state.shoppingPlan={catalogCategories:{'fic-oats':'Cereales verificados','fic-fruit':'Frutas verificadas'},orders:[
    {id:'fixture-history-latest',orderDate:'2026-04-15',coverStart:'2026-04-21',coverEnd:'2026-05-05',purchased:true,items:[staple,other,unnamed,...fillers]},
    {id:'fixture-history-earlier',orderDate:'2026-04-01',coverStart:'2026-04-07',coverEnd:'2026-04-21',purchased:true,items:[{...staple,cents:199}]}
   ]};
  });
  await page.locator('button[data-view="compra"]').click();
  await page.getByRole('button',{name:'Planificar compra'}).click();
  const planner=page.locator('#compra-dialog');
  await planner.getByRole('button',{name:'Cargar compra usual'}).click();
  const planInputs=planner.locator('input[name="producto"]');
  const savedName=await planInputs.first().inputValue();
  assert.equal(savedName,'Avena clásica de ensayo');
  assert.equal(await planInputs.count(),15);
  const preserved=await planner.evaluate(dialog=>{
   const form=dialog.querySelector('form'),add=form.querySelector('[data-shop="add"]');
   dialog.scrollTop=137;const begin=dialog.scrollTop;
   window.fixturePlanner=form;
   add.focus({preventScroll:true});add.click();
   return {begin,date:form.elements.orderDate.value,rect:{width:dialog.offsetWidth,height:dialog.offsetHeight}};
  });
  const picker=page.locator('#compra-catalog-dialog');
  await picker.waitFor({state:'visible'});
  assert.ok(await planner.isVisible(),'planner stays visible behind the picker');
  const dimensions=await picker.evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight}));
  assert.ok(dimensions.width<=preserved.rect.width&&dimensions.height<=preserved.rect.height,'picker is no larger than the planner');
  assert.equal(await picker.getByRole('tab',{name:'Todos',exact:true}).getAttribute('aria-selected'),'true');
  await picker.getByRole('tab',{name:'Cereales verificados'}).click();
  assert.ok(await motion('catalog-card'),'category changes animate the catalogue cards');
  assert.equal(await picker.locator('.compra-catalog-card').count(),1);
  assert.match(await picker.locator('.compra-catalog-price').innerText(),/2,99/);
  assert.match(await picker.locator('.compra-catalog-price').innerText(),/15\/04\/2026/);
  const official=picker.locator('.compra-catalog-photo img');
  await official.waitFor({state:'visible'});
  assert.equal(await official.evaluate(img=>img.naturalWidth),32,'official-layout photo is hydrated through the mocked image endpoint');
  const photoWidth=await picker.locator('.compra-catalog-photo').evaluate(el=>el.offsetWidth);
  assert.ok(photoWidth>=90,'photo is a real card, not thumbnail-sized');
  await picker.getByRole('button',{name:'Añadir Avena clásica de ensayo'}).click();
  assert.equal(await planner.locator('input[name="cantidad"]').first().inputValue(),'3');
  assert.equal(await planInputs.count(),15,'matching SKU increments instead of creating a duplicate');
  await picker.getByRole('tab',{name:'Sin clasificar'}).click();
  const search=picker.getByRole('searchbox',{name:'Buscar producto'});
  await search.fill('sin categoria');
  assert.equal(await motion('catalog-card'),false,'typing a catalogue search does not replay the animation');
  assert.equal(await picker.locator('.compra-catalog-card').count(),1,'search matches diacritic differences within the category');
  await search.fill('');
  await picker.getByRole('tab',{name:'Sin clasificar'}).focus();
  await page.keyboard.press('Home');
  assert.equal(await picker.getByRole('tab',{name:'Todos',exact:true}).getAttribute('aria-selected'),'true');
  const pickerFit=await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  assert.ok(pickerFit,'picker does not overflow horizontally');
  await page.screenshot({path:path.join(dir,name+'-compra-catalog.png')});
  await page.keyboard.press('Escape');
  assert.equal(await picker.evaluate(dialog=>dialog.inert&&dialog.open),true,'catalog begins a visible but inert exit');
  await picker.evaluate(dialog=>{
   const form=dialog.querySelector('#compra-catalog-manual');
   form.elements.nombre.value='No se debe añadir';
   form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
  });
  assert.equal(await planInputs.count(),15,'submitting during the exit cannot edit the planner');
  await picker.waitFor({state:'hidden'});
  assert.equal(await planner.isVisible(),true,'Escape closes only the picker');
  await page.waitForFunction(()=>document.activeElement?.dataset.shop==='add');
  const restored=await planner.evaluate(el=>({top:el.scrollTop,date:el.querySelector('form').elements.orderDate.value,same:window.fixturePlanner===el.querySelector('form')}));
  assert.equal(restored.same,true,'planner form node was not recreated');
  assert.equal(restored.date,preserved.date);
  assert.ok(Math.abs(restored.top-preserved.begin)<=2,'planner scroll position was restored: '+JSON.stringify({preserved,restored}));
  assert.equal(await planInputs.first().inputValue(),savedName);
  await planner.getByRole('button',{name:'Cerrar',exact:true}).click();

  assert.deepEqual(errors,[],'Browser console errors: '+errors.join(' | '));
  console.log('PASS visual '+name,JSON.stringify(measured),'screenshots in',dir);
  await page.close();
 }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
}
main().catch(e=>{console.error(e);process.exitCode=1;server.close()});
