
const dinoSurfaceAnimations=new WeakMap(),dinoSurfaceClips=new WeakMap();
function dinoAnimate(element,key,frames,options={}){
 if(!element||typeof element.animate!=='function'||typeof matchMedia!=='function'||
    matchMedia('(prefers-reduced-motion: reduce)').matches||document.visibilityState==='hidden')return null;
 const previous=dinoSurfaceAnimations.get(element);
 previous?.cancel();
 const animation=element.animate(frames,{duration:220,easing:'cubic-bezier(.18,.76,.22,1)',...options});
 animation.id='dino-'+key;
 dinoSurfaceAnimations.set(element,animation);
 const release=()=>{if(dinoSurfaceAnimations.get(element)===animation)dinoSurfaceAnimations.delete(element);};
 animation.finished.then(release,release);
 return animation;
}
function dinoSlide(element,key,dx=0,dy=0,options={}){
 const animation=dinoAnimate(element,key,
  [{opacity:.64,translate:dx+'px '+dy+'px'},{opacity:1,translate:'0px 0px'}],options);
 if(animation&&dx&&['dashboard-panel','pantry3Panel'].includes(element.id)){
  // Clip only the travelling surface, including if the viewport rotates mid-gesture.
  const wrapper=element.parentElement;
  dinoSurfaceClips.set(wrapper,animation);
  wrapper.classList.add('dino-motion-clip');
  const release=()=>{
   if(dinoSurfaceClips.get(wrapper)!==animation)return;
   dinoSurfaceClips.delete(wrapper);wrapper.classList.remove('dino-motion-clip');
  };
  animation.finished.then(release,release);
 }
 return animation;
}
function renderCalendar(){
 const el=$('#calendarBar');if(!el)return;
 const dateText=readableDate(selectedDate),hideToday=selectedDate===isoToday();
 // Keep the native date field and buttons alive during renders and account syncs.
 if(!el.querySelector('#globalDate'))el.innerHTML=
  '<button class="arrow" data-action="date-prev" type="button" aria-label="Día anterior">‹</button>'+
  '<label class="date-info"><strong aria-hidden="true">'+htmlSafe(dateText)+'</strong>'+
  '<input type="date" id="globalDate" aria-label="Elegir día" value="'+htmlSafe(selectedDate)+'"></label>'+
  '<button class="arrow" data-action="date-next" type="button" aria-label="Día siguiente">›</button>'+
  '<button class="today" data-action="date-today" type="button"'+(hideToday?' hidden':'')+'>Hoy</button>';
 const input=el.querySelector('#globalDate'),label=el.querySelector('.date-info strong'),today=el.querySelector('.today');
 if(!input||!label||!today)return;
 if(label.textContent!==dateText)label.textContent=dateText;
 if(input.value!==selectedDate)input.value=selectedDate;
 if(hideToday&&document.activeElement===today)el.querySelector('[data-action="date-next"]').focus({preventScroll:true});
 today.hidden=hideToday;
}
let dinoNavMeasured;
function syncDinoNav(){
 const nav=$('#dinoSidebar .nav'),selected=nav?.querySelector('[aria-current="page"]');
 if(!selected)return;
 const root=nav.getBoundingClientRect(),item=selected.getBoundingClientRect();
 if(!item.width||!item.height)return;
 nav.style.setProperty('--dino-nav-x',(item.left-root.left+nav.scrollLeft)+'px');
 nav.style.setProperty('--dino-nav-y',(item.top-root.top+nav.scrollTop)+'px');
 nav.style.setProperty('--dino-nav-w',item.width+'px');
 nav.style.setProperty('--dino-nav-h',item.height+'px');
 nav.dataset.dinoNavReady='';
 if(nav!==dinoNavMeasured&&typeof ResizeObserver==='function'){
  dinoNavMeasured=nav;
  const observer=new ResizeObserver(syncDinoNav);
  observer.observe(nav);
  [...nav.querySelectorAll('button[data-view]')].forEach(button=>observer.observe(button));
 }
}
function syncSidebarUI(){
 const sidebar=$('#dinoSidebar'),toggle=$('#sidebarToggle'),page=$('#privatePage');
 if(!sidebar||!toggle||!page)return;
 const label=sidebarCollapsed?'Mostrar navegación':'Ocultar navegación';
 if(sidebarCollapsed&&sidebar.contains(document.activeElement))toggle.focus({preventScroll:true});
 sidebar.inert=sidebarCollapsed;
 page.classList.toggle('dino-sidebar-closed',sidebarCollapsed);
 toggle.setAttribute('aria-expanded',String(!sidebarCollapsed));
 toggle.setAttribute('aria-label',label);
 toggle.title=label;
}
function toggleDinoSidebar(){
 // Record the live open/closed state before enabling interpolated layout.
 const page=$('#privatePage');
 if(page&&!page.classList.contains('dino-sidebar-motion')){
  page.classList.add('dino-sidebar-motion');
  page.getBoundingClientRect();
 }
 sidebarCollapsed=!sidebarCollapsed;
 try{localStorage.setItem('dino-sidebar-collapsed',String(sidebarCollapsed))}catch{}
 syncSidebarUI();
}
function timeLine(){
 const values=weightsUntil().filter(w=>w.date>=trackingStart());
 return values;
}
function metricData(id){
 return timeLine().filter(w=>isNumber(w[id])).map(w=>({date:w.date,value:w[id]}));
}
function bestFit(list){
 if(list.length<3)return null;
 const x0=list[0].date,xx=list.map(w=>dayDiff(x0,w.date)),yy=list.map(w=>w.weight);
 const n=list.length,meanX=xx.reduce((a,b)=>a+b,0)/n,meanY=yy.reduce((a,b)=>a+b,0)/n;
 const sum=xx.reduce((acc,v,i)=>acc+(v-meanX)*(yy[i]-meanY),0);
 const div=xx.reduce((acc,v)=>acc+(v-meanX)**2,0);
 if(div===0)return null;
 return sum/div;
}
function bestFitField(list,measure){
 const values=list.filter(w=>isNumber(measure(w)));
 if(values.length<3)return null;
 const x0=values[0].date,xx=values.map(w=>dayDiff(x0,w.date)),yy=values.map(measure);
 const n=values.length,mx=xx.reduce((a,b)=>a+b,0)/n,my=yy.reduce((a,b)=>a+b,0)/n;
 const denominator=xx.reduce((sum,x)=>sum+(x-mx)**2,0);
 return denominator>0?xx.reduce((sum,x,i)=>sum+(x-mx)*(yy[i]-my),0)/denominator:null;
}
function projectionPoints(anchor,goal,slope){
 if(!anchor||!isNumber(goal)||!isNumber(slope)||slope>=0||goal>=anchor.weight)return {points:[],date:null};
 const days=Math.ceil((anchor.weight-goal)/-slope);
 if(days<1||days>3650)return {points:[],date:null};
 const points=[];
 for(let d=0;d<days;d+=Math.max(1,Math.ceil(days/85))){
  points.push({date:addDays(anchor.date,d),value:Math.max(goal,anchor.weight+slope*d)});
 }
 points.push({date:addDays(anchor.date,days),value:goal});
 return {points,date:addDays(anchor.date,days)};
}
function monitoringEvidence(anchor,recent){
 if(!anchor)return {completed:0,logged:0,averageKcal:null,activities:0,minutes:0,fatSlope:null,leanSlope:null};
 const since=addDays(anchor.date,-13);
 const complete=new Set((state?.completeDays||[]).filter(d=>dateValid(d)&&d>=since&&d<=anchor.date));
 const logged=(state?.logs||[]).filter(x=>x.date>=since&&x.date<=anchor.date);
 const completeDates=[...complete].filter(d=>logged.some(l=>l.date===d));
 const calories=completeDates.map(d=>logged.filter(l=>l.date===d).reduce((sum,l)=>sum+logTotal(l.parts||[]),0));
 const activities=(state?.activities||[]).filter(a=>a.date>=since&&a.date<=anchor.date);
 return {
  completed:completeDates.length,
  logged:new Set(logged.map(x=>x.date)).size,
  averageKcal:calories.length?calories.reduce((a,b)=>a+b,0)/calories.length:null,
  activities:activities.length,
  minutes:activities.reduce((sum,a)=>sum+(isNumber(a.minutes)?a.minutes:0),0),
  fatSlope:bestFitField(recent,w=>isNumber(w.bodyFat)?w.weight*w.bodyFat/100:null),
  leanSlope:bestFitField(recent,w=>isNumber(w.bodyFat)?w.weight*(1-w.bodyFat/100):null)
 };
}
function projections(){
 const actual=timeLine(),anchor=actual.at(-1),goal=state?.profile?.targetWeight;
 const empty={emp:[],adjusted:[],slope:null,activeSlope:null,empDate:null,adjDate:null,usedShortTrend:false,evidence:monitoringEvidence(anchor,[])};
 if(!anchor||!isNumber(goal)||goal>=anchor.weight)return empty;
 const recent=actual.filter(w=>dayDiff(w.date,anchor.date)<=14);
 const slope=bestFit(recent);
 const short=recent.filter(w=>dayDiff(w.date,anchor.date)<=6);
 const shortSlope=short.length>=4&&dayDiff(short[0].date,short.at(-1).date)>=4?bestFit(short):null;
 const activeSlope=isNumber(slope)&&isNumber(shortSlope)?(slope+shortSlope)/2:slope;
 const baseline=projectionPoints(anchor,goal,slope);
 const adaptive=projectionPoints(anchor,goal,activeSlope);
 const evidence=monitoringEvidence(anchor,recent);
 // Activity and logged food are monitored, but not added to observed weight loss twice.
 // Incomplete food days never count as zero kcal and are never extrapolated to future days.
 return {emp:baseline.points,adjusted:adaptive.points,slope,activeSlope,
  empDate:baseline.date,adjDate:adaptive.date,usedShortTrend:isNumber(shortSlope),evidence};
}
function svgLine(series,{small=false,unit='kg',yBounds=null,showGoal=null}={}){
 const all=series.flatMap(s=>s.points||[]);
 if(!all.length)return '<div class="empty">Todavía no hay datos para mostrar.</div>';
 const compact=!small && typeof window!=='undefined' && window.innerWidth<=700;
 const W=small?220:compact?430:1080,H=small?65:compact?300:405;
 const margin=small?{l:3,r:3,t:6,b:6}:compact?{l:45,r:10,t:15,b:42}:{l:66,r:28,t:22,b:48};
 const timestamps=all.map(p=>utcDay(p.date));
 const first=Math.min(...timestamps),last=Math.max(...timestamps),duration=Math.max(86400000,last-first);
 const vv=all.map(p=>p.value),lowest=Math.min(...vv,showGoal??Infinity),highest=Math.max(...vv,showGoal??-Infinity);
 const range=Math.max(.2,highest-lowest);
 const lo=yBounds?yBounds[0]:lowest-range*.06,hi=yBounds?yBounds[1]:highest+range*.08;
 const xp=d=>margin.l+(utcDay(d)-first)/duration*(W-margin.l-margin.r);
 const yp=v=>margin.t+((hi-v)/Math.max(0.01,hi-lo))*(H-margin.t-margin.b);
 const val=(v)=>locale(v,unit==='kcal'?0:1);
 let out='<svg class="chart-svg '+(small?'chart-small':'chart-large')+'" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Eje horizontal: fechas. Eje vertical: '+htmlSafe(unit)+'. Gráfico de evolución.">';
 if(!small){
  for(let k=0;k<=5;k++){
   const v=lo+(hi-lo)*k/5,y=yp(v);
   out+='<line x1="'+margin.l+'" y1="'+y.toFixed(2)+'" x2="'+(W-margin.r)+'" y2="'+y.toFixed(2)+'" stroke="#304158" stroke-width="1"/>'+
   '<text x="'+(margin.l-9)+'" y="'+(y+4).toFixed(2)+'" fill="#a0b3cd" font-size="12" text-anchor="end">'+val(v)+'</text>';
  }
  for(let k=0;k<=4;k++){
   const t=new Date(first+(last-first)*k/4).toISOString().slice(0,10),x=xp(t);
   out+='<text x="'+x.toFixed(2)+'" y="'+(H-13)+'" fill="#a0b3cd" font-size="12" text-anchor="'+(k===0?'start':k===4?'end':'middle')+'">'+htmlSafe(shortDate(t))+'</text>';
  }
  if(isNumber(showGoal)&&showGoal>=lo&&showGoal<=hi)out+='<line x1="'+margin.l+'" y1="'+yp(showGoal)+'" x2="'+(W-margin.r)+'" y2="'+yp(showGoal)+'" stroke="#6c8296" stroke-dasharray="3 7" stroke-width="1.2"/>';
 }
 for(const s of series){
  if(!s.points.length)continue;
  const pts=s.points.map(p=>xp(p.date).toFixed(2)+','+yp(p.value).toFixed(2)).join(' ');
  out+='<polyline points="'+pts+'" fill="none" stroke="'+(s.color||'#64dfc5')+'" stroke-width="'+(small?2.8:s.dash?2.6:3.5)+'" stroke-linecap="round" stroke-linejoin="round"'+(s.dash?' stroke-dasharray="'+s.dash+'"':'')+'/>';
  if(!small&&!s.dash){
   for(const p of s.points)out+='<circle cx="'+xp(p.date).toFixed(2)+'" cy="'+yp(p.value).toFixed(2)+'" r="4.0" fill="'+(s.color||'#64dfc5')+'" stroke="#172334" stroke-width="1.6"><title>'+htmlSafe(readableDate(p.date)+': '+val(p.value)+' '+unit)+'</title></circle>';
  }
 }
 return out+'</svg>';
}
function weightGraph(){
 const actual=timeLine(),goal=state?.profile?.targetWeight,pr=projections();
 const zoom=chartZoom==='short',last=actual.at(-1),e=pr.evidence;
 const obs=pr.emp,adapt=pr.adjusted;
 let series=[{id:'real',color:'#64dfc5',points:actual.map(w=>({date:w.date,value:w.weight}))}];
 if((forecastMode==='observed'||forecastMode==='both')&&obs.length)series.push({id:'emp',color:'#b79bfa',dash:'9 7',points:obs});
 if((forecastMode==='active'||forecastMode==='both')&&adapt.length)series.push({id:'active',color:'#8dbdff',dash:'6 7',points:adapt});
 if(zoom&&last){
  const begin=addDays(last.date,-30),end=addDays(last.date,30);
  series=series.map(item=>({...item,points:item.points.filter(p=>p.date>=begin&&p.date<=end)}));
 }
 const showDate=date=>date?htmlSafe(readableDate(date)):'Esperando más mediciones';
 const trend=pr.slope==null?'Sin datos suficientes':locale(Math.abs(pr.slope)*1000,0)+' g/día '+(pr.slope<0?'de descenso':'de aumento');
 const active=pr.activeSlope==null?'Sin datos suficientes':locale(Math.abs(pr.activeSlope)*1000,0)+' g/día '+(pr.activeSlope<0?'de descenso':'de aumento');
 const evidence=e||{};
 return '<section class="section">'+
  '<div class="section-head"><div><h2>Evolución del peso y previsión</h2><p>Las fechas se recalculan al incorporar tus mediciones. No usamos una tasa de pérdida inventada.</p></div>'+
  '<div class="tools"><button type="button" class="pillbutton '+(zoom?'active':'')+'" data-action="chart-zoom" data-mode="short" aria-pressed="'+zoom+'">Últimos 30 días</button>'+
  '<button type="button" class="pillbutton '+(!zoom?'active':'')+'" data-action="chart-zoom" data-mode="full" aria-pressed="'+!zoom+'">Hasta la meta</button></div></div>'+
  '<div class="forecast-switch" aria-label="Modelos de proyección">'+
  [{id:'observed',label:'Ritmo medido'},{id:'active',label:'Seguimiento activo'},{id:'both',label:'Comparar modelos'}].map(m=>
   '<button type="button" class="pillbutton '+(forecastMode===m.id?'active':'')+'" data-action="forecast-mode" data-mode="'+m.id+'" aria-pressed="'+(forecastMode===m.id)+'">'+htmlSafe(m.label)+'</button>').join('')+'</div>'+
  svgLine(series,{unit:'kg',showGoal:zoom?null:goal})+
  '<div class="chart-legend"><span><i class="legend-line"></i> Peso registrado</span>'+
  ((forecastMode==='observed'||forecastMode==='both')?'<span><i class="legend-line emp"></i> Ritmo medido (14 días)</span>':'')+
  ((forecastMode==='active'||forecastMode==='both')?'<span><i class="legend-line dec"></i> Seguimiento activo (7 + 14 días)</span>':'')+'</div>'+
  '<div class="proj-info">'+
   '<div class="proj-stat"><span>Ritmo medido</span><strong>'+htmlSafe(trend)+'</strong><small>'+showDate(pr.empDate)+'</small></div>'+
   '<div class="proj-stat"><span>Seguimiento activo</span><strong>'+htmlSafe(active)+'</strong><small>'+showDate(pr.adjDate)+'</small></div>'+
   '<div class="proj-stat"><span>Peso objetivo</span><strong>'+(isNumber(goal)?locale(goal,1)+' kg':'Sin definir')+'</strong><small>'+(pr.usedShortTrend?'Recalibración semanal activa':'Se activa con más pesadas recientes')+'</small></div>'+
  '</div>'+
  '<div class="monitor-panel"><div class="section-head"><div><h3>Monitorización de tus datos</h3><p>Se actualiza cuando guardas una pesada, una comida o una actividad.</p></div><span class="monitor-indicator">Seguimiento activo</span></div>'+
  '<div class="monitor-grid">'+
   '<div><strong>'+(e.fatSlope==null?'—':locale(Math.abs(e.fatSlope)*1000,0)+' g/día')+'</strong><span>Tendencia de grasa calculada'+(e.fatSlope==null?'':e.fatSlope<0?' · descenso':' · aumento')+'</span></div>'+
   '<div><strong>'+e.completed+' días completos</strong><span>Alimentación · últimas 2 semanas'+(e.averageKcal!=null?' · '+locale(e.averageKcal,0)+' kcal/día registradas':'')+'</span></div>'+
   '<div><strong>'+e.activities+' sesiones · '+locale(e.minutes,0)+' min</strong><span>Ejercicio registrado · últimas 2 semanas</span></div>'+
  '</div>'+
  '<p class="chart-comment">La tendencia del peso determina las fechas. El modelo activo combina las regresiones de 7 y 14 días cuando hay lecturas suficientes. La composición, las comidas y el ejercicio se muestran como contexto; no se añaden como calorías extra al peso ya observado ni se consideran completos los días sin cerrar. No hay vigilancia en segundo plano.</p></div>'+
  '</section>';
}
function metricGrid(){
 const records=timeLine();
 const palette=['#60e3c8','#b79bfa','#ffcc7f','#8dbdff','#fc91ae','#7edbb9','#f1af80','#f0a8fc','#9be17d','#72bce4','#eecc86','#e4a4a2','#69daa9','#ffa97e','#b9a7f4'];
 const specs=[...METRICS.map(m=>({id:m.id,name:m.name,unit:m.unit,decimals:m.decimals,formula:w=>w[m.id]})),
  {id:'fatKg',name:'Grasa calculada',unit:'kg',decimals:2,formula:w=>isNumber(w.bodyFat)?w.weight*w.bodyFat/100:null},
  {id:'leanKg',name:'Masa sin grasa calculada',unit:'kg',decimals:2,formula:w=>isNumber(w.bodyFat)?w.weight*(1-w.bodyFat/100):null},
  {id:'waterKg',name:'Agua calculada',unit:'kg',decimals:2,formula:w=>isNumber(w.bodyWater)?w.weight*w.bodyWater/100:null}
 ];
 const items=specs.map((spec,i)=>{
  const values=records.map(w=>({date:w.date,value:spec.formula(w)})).filter(p=>isNumber(p.value));
  return {...spec,color:palette[i%palette.length],values};
 });
 const isolated=compositionFocus!=='all',selected=items.find(item=>item.id===compositionFocus);
 const chartItems=isolated&&selected?[selected]:items;
 const series=chartItems.filter(item=>item.values.length>0).map(item=>{
  const baseline=item.values[0].value;
  const points=isolated?item.values:item.values.filter(p=>baseline!==0).map(p=>({date:p.date,value:(p.value/baseline-1)*100}));
  return {id:item.id,color:item.color,points};
 });
 const lastSelected=selected?.values?.at(-1);
 const detail=isolated&&selected?'Vista individual: '+htmlSafe(selected.name)+' · '+(lastSelected?locale(lastSelected.value,selected.decimals)+' '+htmlSafe(selected.unit):'sin datos'):'Vista comparativa · variación porcentual respecto a la primera lectura de cada indicador';
 return '<section class="section"><div class="section-head"><div><h2>Composición corporal</h2><p>Una gráfica para tus indicadores. Selecciona una línea de la leyenda para verla por separado.</p></div>'+
  '<button class="click sm" type="button" data-action="weight-new">+ Medición</button></div>'+
  '<div class="composition-heading"><strong>'+detail+'</strong><button type="button" class="pillbutton '+(!isolated?'active':'')+'" data-action="composition-all" aria-pressed="'+(!isolated)+'">Ver todos</button></div>'+
  svgLine(series,{unit:isolated&&selected?selected.unit||'índice':'% de variación'})+
  '<div class="composition-legend" aria-label="Indicadores de composición corporal">'+
  items.map(item=>{
   const last=item.values.at(-1);
   return '<button type="button" class="composition-key '+(isolated?(compositionFocus===item.id?'isolate':'muted'):'')+'" data-action="composition-metric" data-id="'+item.id+'" aria-pressed="'+(compositionFocus===item.id)+'">'+
    '<span class="composition-swatch" style="background:'+item.color+'"></span><span class="composition-key-text"><strong>'+htmlSafe(item.name)+'</strong>'+
    '<small>'+(last?locale(last.value,item.decimals)+' '+htmlSafe(item.unit):'Sin lecturas')+'</small></span></button>';
  }).join('')+'</div>'+
  '<p class="chart-comment">Al mostrar todos, cada serie empieza en 0 % para poder comparar kg, porcentajes, índices y kcal en un mismo gráfico. Al seleccionar una métrica se muestran sus valores y unidades reales. La grasa, la masa sin grasa y el agua en kg se calculan a partir del peso y sus porcentajes registrados.</p>'+
  '</section>';
}
function getActivity(d){
 return (state.activities||[]).filter(a=>a.date===d);
}
function dashboardCards(){
 const timeline=timeLine(),first=timeline[0],last=timeline.at(-1),day=weightForDay(),goal=state.profile.targetWeight;
 const pr=projections(),sum=dayLogs().reduce((total,l)=>total+logTotal(l.parts||[]),0);
 const lost=first&&last?first.weight-last.weight:null;
 const missing=isNumber(goal)&&last?last.weight-goal:null;
 const today=selectedDate===isoToday();
 const cards=[
  {id:'weight',short:'Peso',label:'Peso · kilos perdidos',value:day?locale(day.weight,1)+' kg':last?locale(last.weight,1)+' kg':'—',
   hint:lost==null?'Añade la primera pesada':(lost>=0?'−':'+')+locale(Math.abs(lost),1)+' kg desde '+shortDate(first.date)},
  {id:'composition',short:'Ritmo',label:'Ritmo y composición',value:isNumber(pr.slope)&&pr.slope<0?locale(-pr.slope*1000,0)+' g/día':'—',
   hint:'Promedio de los últimos 14 días · ver grasa y músculo'},
  {id:'goal',short:'Objetivo',label:'Kilos que faltan',value:missing==null?'—':locale(Math.max(0,missing),1)+' kg',
   hint:isNumber(goal)?'Para llegar a '+locale(goal,1)+' kg':'Configura tu objetivo'},
  {id:'nutrition',short:'Kcal',label:today?'Kcal anotadas hoy':'Kcal del '+shortDate(selectedDate),value:dayLogs().length?locale(sum,0)+' kcal':'Sin registros',
   hint:dayLogs().length+' entradas de '+shortDate(selectedDate)+' · ver alimentos y añadir'}
 ];
 return '<div class="dashboard-tabs-frame"><div class="dashboard-tabs" role="tablist" aria-label="Áreas de tu seguimiento">'+
  cards.map(c=>'<button type="button" role="tab" class="section metric-card dashboard-tab '+(dashboardArea===c.id?'selected':'')+' '+(c.id==='weight'?'metric-main':'')+'" data-action="dashboard-tab" data-tab="'+c.id+'" id="dashboard-tab-'+c.id+'" tabindex="'+(dashboardArea===c.id?0:-1)+'" aria-selected="'+(dashboardArea===c.id)+'" aria-controls="dashboard-panel" aria-label="'+htmlSafe(c.short+' · '+c.label+': '+c.value+'. '+c.hint)+'">'+
   '<span class="eyebrow dashboard-label-full">'+htmlSafe(c.label)+'</span><span class="eyebrow dashboard-label-short">'+htmlSafe(c.short)+'</span><span class="dashboard-value">'+htmlSafe(c.value)+'</span>'+
   '<span class="micro">'+htmlSafe(c.hint)+'</span></button>').join('')+'</div></div>';
}
function goalDashboard(){
 const timeline=timeLine(),first=timeline[0],last=timeline.at(-1),goal=state.profile.targetWeight,pr=projections();
 if(!last||!isNumber(goal))return '<section class="section"><h2>Objetivo</h2><p class="helper">Registra tu peso y define tu objetivo en Ajustes.</p><button type="button" class="click sm section-gap" data-action="view" data-view="settings">Abrir ajustes</button></section>';
 const start=first?.weight??last.weight,range=start-goal,remaining=Math.max(0,last.weight-goal);
 const done=range>0?clamp((start-last.weight)/range*100,0,100):0;
 const rate=pr.activeSlope!=null&&pr.activeSlope<0?pr.activeSlope:pr.slope;
 const stages=[120,110,100,90,goal].filter((x,i,ar)=>x<=start&&x>=goal&&ar.indexOf(x)===i).sort((a,b)=>b-a);
 return '<section class="section"><div class="section-head"><div><h2>Tu camino hasta '+locale(goal,1)+' kg</h2><p>Hitos estimados a partir de tus pesadas reales, no de un ritmo supuesto.</p></div>'+
 '<button type="button" class="click sm" data-action="view" data-view="settings">Editar objetivo</button></div>'+
 '<div class="goal-hero"><div><span class="helper">Quedan</span><strong>'+locale(remaining,1)+' kg</strong></div>'+
 '<div><span class="helper">Ya has bajado</span><strong>'+locale(start-last.weight,1)+' kg</strong></div>'+
 '<div><span class="helper">Previsión activa</span><strong>'+(pr.adjDate?htmlSafe(shortDate(pr.adjDate)):'Pendiente')+'</strong></div></div>'+
 '<div class="goal-progress" role="progressbar" aria-label="Progreso hasta el objetivo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+done.toFixed(1)+'"><div style="width:'+done.toFixed(2)+'%"></div></div>'+
 '<p class="helper">'+locale(done,1)+' % del trayecto desde '+locale(start,1)+' kg hasta '+locale(goal,1)+' kg</p>'+
 '<div class="milestone-list section-gap">'+stages.map(x=>{
 const reached=last.weight<=x;
 const date=reached?'Conseguido':(isNumber(rate)&&rate<0?readableDate(addDays(last.date,Math.ceil((last.weight-x)/-rate))):'Esperando suficientes datos');
 return '<div class="milestone"><span class="milestone-target">'+locale(x,1)+' kg</span><span>'+htmlSafe(date)+'</span><span class="milestone-dot '+(reached?'done':'')+'"></span></div>';
 }).join('')+'</div>'+
 '<p class="chart-comment">Las fechas de los hitos cambian automáticamente con tus nuevas pesadas. Si la tendencia cambia, también lo harán las previsiones.</p></section>';
}
// Visuals come from the food IDs recorded for each entry, not from inferred calories.
function foodTone(meal){
 return ({Desayuno:'breakfast',Comida:'lunch',Merienda:'snack',Cena:'dinner',Otro:'other'})[meal]||'other';
}
function mealIcon(meal){
 return ({Desayuno:'🌤️',Comida:'🍽️',Merienda:'🍓',Cena:'🌙',Otro:'✨'})[meal]||'🍽️';
}
function foodEmojis(entry){
 const pictures=[],parts=Array.isArray(entry?.parts)?entry.parts:[];
 const pictureForId=id=>{
  const name=String(food(id)?.name||entry?.title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/banana|platano/.test(id)||id==='mercadona-3819'||/\b(?:banana|platano)\b/.test(name))return '🍌';
  if(id.startsWith('burger-'))return '🍔';
  return ({chicken:'🍗',beef:'🥩',egg:'🥚',cheese:'🧀',coffee:'☕',milk:'🥛',cola:'🥤',
   flan:'🍮',yopro:'🥛','activia-cereales':'🥣',yogurt:'🥛','yogurt-berries':'🫐',
   'yogurt-pineapple':'🍍','saute-chicken':'🥦','saute-frank':'🥔',onion:'🧅',garlic:'🧄'})[id]||null;
 };
 for(const part of parts){
  const id=String(part?.foodId||'');
  const emoji=pictureForId(id);
  if(!emoji)continue;
  // Two recorded burger patties are two burgers in the illustration, never one.
  const qty=id.startsWith('burger-')&&part.qty>=2?2:1;
  for(let i=0;i<qty;i++)pictures.push(emoji);
 }
 if(!pictures.length){
  const recipe=RECIPES.find(r=>r.name.toLowerCase()===String(entry?.title||'').toLowerCase());
  pictures.push(recipe?.emoji||'🍽️');
 }
 return pictures.slice(0,4);
}
function foodPicture(entry,kind='plate'){
 return '<span class="'+(kind==='sticker'?'food-sticker-icons':'food-picture-icons')+'" aria-hidden="true">'+
  foodEmojis(entry).map(emoji=>'<span>'+htmlSafe(emoji)+'</span>').join('')+'</span>';
}
let diaryDetails=null;
const diaryMeals=[
 {id:'Desayuno',tone:'morning',icon:'🌤️',face:'◕‿◕',label:'Desayuno'},
 {id:'Comida',tone:'noon',icon:'☀️',face:'•ᴗ•',label:'Almuerzo'},
 {id:'Merienda',tone:'dusk',icon:'🌇',face:'◕◡◕',label:'Merienda'},
 {id:'Cena',tone:'night',icon:'🌙',face:'◡‿◡',label:'Cena'}
];
function diaryDetailButton(id,label){
 return '<button type="button" class="diary-detail-btn" data-action="diary-details" data-id="'+htmlSafe(id)+'" aria-controls="diary-details-panel" aria-expanded="'+(diaryDetails===id)+'">'+htmlSafe(label)+'</button>';
}
function diaryChartHead(title,actions,compact=title){
 const label=title===compact?htmlSafe(title):'<span class="diary-title-wide" aria-hidden="true">'+htmlSafe(title)+'</span><span class="diary-title-compact" aria-hidden="true">'+htmlSafe(compact)+'</span>';
 return '<div class="diary-chart-head"><h3 aria-label="'+htmlSafe(title)+'">'+label+'</h3>'+actions+'</div>';
}
function diaryEye(id,label){
 const expanded=diaryDetails===id;
 return '<button type="button" class="diary-icon-button diary-eye" data-action="diary-details" data-id="'+htmlSafe(id)+'" aria-label="'+htmlSafe(label)+'" title="'+htmlSafe(label)+'" aria-controls="diary-details-panel" aria-expanded="'+expanded+'">'+
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12s3.7-6.5 10-6.5 10 6.5 10 6.5-3.7 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.7"/></svg></button>';
}
function diaryMacroChart(entries){
 const parts=entries.flatMap(e=>e.parts||[]),extra=entries.filter(e=>!(e.parts||[]).length).length;
 const summary=new Map(dfNutritionSummary(parts,extra).map(item=>[item.key,item]));
 const macros=[['protein','Proteínas','mint'],['carbs','Hidratos','violet'],['fat','Grasas','peach']].map(([key,label,tone])=>({
  ...summary.get(key),key,label,tone
 }));
 const grams=macros.reduce((sum,m)=>sum+(m.total??0),0);
 const segments=macros.filter(m=>m.total>0);
 let start=0;
 const arcs=segments.map(m=>{
  const end=start+m.total/grams*Math.PI*2;
  const path=globalThis.DinoChartMotion?.arc({innerRadius:32,outerRadius:44,startAngle:start,endAngle:end,padAngle:segments.length>1?.035:0,corner:3})||'';
  start=end;
  const value=locale(m.total,1)+' g',label=m.label+': '+value;
  return '<path class="diary-macro-segment diary-macro-'+m.tone+'" d="'+path+'" role="button" tabindex="0" data-action="diary-macro-focus" data-id="'+m.key+'" data-label="'+htmlSafe(m.label)+'" data-value="'+htmlSafe(value)+'" data-tone="'+m.tone+'" aria-pressed="false" aria-label="'+htmlSafe(label)+'"><title>'+htmlSafe(label)+'</title></path>';
 }).join('');
 const caption=grams>0?'Macros':'Sin datos';
 return '<article class="diary-chart diary-chart-macros'+(diaryDetails==='nutrition'?' diary-card-open':'')+'">'+
  diaryChartHead('Macronutrientes',diaryEye('nutrition','Detalle nutricional'),'Macros')+
  '<div class="diary-plot diary-donut"><svg viewBox="0 0 104 104" role="group" aria-label="Macronutrientes por gramos">'+
  '<circle class="diary-ring-track" cx="52" cy="52" r="38"/>'+
  '<g class="diary-donut-segments" transform="translate(52 52)">'+arcs+'</g></svg>'+
  '<span class="diary-donut-caption" aria-live="polite"><strong>'+caption+'</strong><small hidden></small></span></div></article>';
}
function selectDiaryMacro(segment){
 const chart=segment.closest('.diary-chart-macros'),caption=chart?.querySelector('.diary-donut-caption');
 if(!caption)return;
 const active=segment.getAttribute('aria-pressed')!=='true';
 for(const item of chart.querySelectorAll('.diary-macro-segment'))item.setAttribute('aria-pressed',String(item===segment&&active));
 caption.className='diary-donut-caption'+(active?' diary-macro-'+segment.dataset.tone:'');
 caption.querySelector('strong').textContent=active?segment.dataset.label:'Macros';
 const amount=caption.querySelector('small');
 amount.textContent=active?segment.dataset.value:'';
 amount.hidden=!active;
}
function diaryBasalReading(){
 return weightsUntil().filter(w=>Number.isFinite(w.bmr)&&w.bmr>0).at(-1);
}
function diaryEnergyChart(total){
 const reading=diaryBasalReading(),custom=state.profile?.diaryReferenceKcal;
 const reference=validDiaryReference(custom)?custom:reading?.bmr;
 const tracked=Number.isFinite(reference)&&reference>0;
 const pct=tracked?clamp(total/reference*100,0,100):0;
 const progress=pct.toFixed(3);
 const arc='M 13 83 A 65 65 0 0 1 143 83';
 const label=locale(total,0)+' kcal registradas'+(tracked?' de '+locale(reference,0)+' kcal de referencia diaria':' · sin referencia diaria');
 const pencil='<button class="diary-reference-edit" type="button" aria-label="Editar referencia diaria" title="Editar referencia diaria" data-action="diary-reference-edit">✎</button>';
 return '<article class="diary-chart diary-chart-energy">'+diaryChartHead('Calorías',pencil)+
  '<div class="diary-plot diary-gauge" role="img" aria-label="'+htmlSafe(label)+'"><svg viewBox="0 10 156 82" aria-hidden="true">'+
   '<defs><linearGradient id="diary-energy-spectrum"><stop stop-color="#59e6ab"/><stop offset=".48" stop-color="#c5e977"/><stop offset=".72" stop-color="#ffc16b"/><stop offset="1" stop-color="#ff707a"/></linearGradient>'+
   (pct>0?'<mask id="diary-energy-flow-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="156" height="96">'+
    '<path d="'+arc+'" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" pathLength="100" stroke-dasharray="'+progress+' 100"/></mask>':'')+'</defs>'+
   '<path class="diary-gauge-track" d="'+arc+'"/>'+(pct>0?'<path class="diary-gauge-fill" style="--diary-gauge-progress:'+progress+'" pathLength="100" stroke="url(#diary-energy-spectrum)" d="'+arc+'"/>'+
    '<path class="diary-gauge-flow" mask="url(#diary-energy-flow-mask)" pathLength="100" d="'+arc+'"/>':'')+
   '</svg><div class="diary-gauge-scale" aria-hidden="true"><span>0</span><span>'+(tracked?locale(reference,0):'—')+'</span></div>'+
   '<span class="diary-gauge-readout" aria-hidden="true"><strong>'+locale(total,0)+'</strong><small>kcal registradas</small></span></div>'+
   (tracked&&total>reference?'<span class="diary-gauge-overflow">+'+locale(total-reference,0)+' kcal</span>':'')+'</article>';
}
function diaryMealClock(entries){
 const counts=diaryMeals.map(meal=>entries.filter(e=>e.meal===meal.id).length);
 const latest=counts.reduce((last,n,i)=>n>0?i:last,-1);
 const arcs=diaryMeals.map((meal,i)=>{
  const path=globalThis.DinoChartMotion?.arc({innerRadius:72,outerRadius:93,startAngle:-Math.PI/2+i*Math.PI/4,endAngle:-Math.PI/2+(i+1)*Math.PI/4,padAngle:.035,corner:5})||'';
  const n=counts[i],enabled=n>0,selected=diaryDetails===meal.id;
  return '<path d="'+path+'" class="diary-meal-segment diary-segment-'+meal.tone+(enabled?' is-logged':'')+(selected?' is-selected':'')+(i===latest?' is-latest':'')+'"'+
   (enabled?' data-action="diary-details" data-id="'+meal.id+'"':'')+'/>';
 }).join('');
 const selectedIndex=diaryMeals.findIndex(meal=>meal.id===diaryDetails);
 const tracer=selectedIndex<0?latest:selectedIndex;
 const traceAngle=i=>-Math.PI/2+i*Math.PI/4;
 const tracePoint=angle=>[82.5*Math.sin(angle),-82.5*Math.cos(angle)].map(x=>x.toFixed(2)).join(' ');
 const trail=tracer<0?'':'<path class="diary-meal-trail" d="M'+tracePoint(traceAngle(tracer)+.07)+' A82.5 82.5 0 0 1 '+tracePoint(traceAngle(tracer+1)-.07)+'"/>';
 return '<article class="diary-chart diary-chart-clock'+(diaryDetails&&diaryDetails!=='nutrition'?' diary-card-open':'')+'">'+diaryChartHead('Reloj de comidas',diaryEye('all','Ver diario completo'),'Comidas')+
  '<div class="diary-meal-arc" role="group" aria-label="Registros por momento del día">'+
  '<svg viewBox="0 0 200 104" aria-hidden="true"><g transform="translate(100 98)">'+arcs+trail+'</g></svg>'+
  '<div class="diary-meal-steps">'+diaryMeals.map((meal,i)=>{
   const n=counts[i],tone=' diary-segment-'+meal.tone,label=n?n+(n===1?' registro':' registros'):'';
   const copy='<span class="diary-meal-step-name">'+meal.label+'</span>'+(n?
    '<b class="diary-count-wide" aria-hidden="true">'+label+'</b><b class="diary-count-compact" aria-hidden="true">'+n+'</b>':'');
   return n?'<button type="button" class="diary-meal-step'+tone+' is-logged" data-action="diary-details" data-id="'+meal.id+'" aria-expanded="'+(diaryDetails===meal.id)+'" aria-controls="diary-details-panel" aria-label="'+meal.label+': '+label+'">'+copy+'</button>':
    '<span class="diary-meal-step'+tone+'" data-id="'+meal.id+'" aria-label="'+meal.label+': sin registros">'+copy+'</span>';
  }).join('')+'</div></div></article>';
}
function animateDiaryCharts(scope,active){
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const motion=globalThis.DinoChartMotion;
 if(active){
  const trace=scope.querySelector('.diary-meal-trail');
  if(trace)motion?.sweep(trace);
 }
 const flow=scope.querySelector('.diary-gauge-flow');
 if(flow)motion?.glow(flow);
}
// Same rounded-outline geometry as Kutun: the active card and overlay share one path.
function diaryJoinedOutline(points,radius){
 const clean=points.filter((p,i)=>i===0||p[0]!==points[i-1][0]||p[1]!==points[i-1][1]);
 if(clean.length>4&&clean.at(-1)[0]===clean[0][0]&&clean.at(-1)[1]===clean[0][1])clean.pop();
 for(let i=clean.length-1;i>=0&&clean.length>4;i--){
  const a=clean[(i+clean.length-1)%clean.length],b=clean[i],c=clean[(i+1)%clean.length];
  if(a[0]===b[0]&&b[0]===c[0]||a[1]===b[1]&&b[1]===c[1])clean.splice(i,1);
 }
 const coord=v=>Math.round(v*100)/100;
 return clean.map(([x,y],i)=>{
  const [ax,ay]=clean[(i+clean.length-1)%clean.length],[bx,by]=clean[(i+1)%clean.length];
  const before=Math.hypot(ax-x,ay-y),after=Math.hypot(bx-x,by-y),r=Math.min(radius,before/2,after/2);
  return (i?'L':'M')+[x+(ax-x)*r/before,y+(ay-y)*r/before].map(coord).join(' ')+
   'Q'+[x,y,x+(bx-x)*r/after,y+(by-y)*r/after].map(coord).join(' ');
 }).join(' ')+'Z';
}
let diarySurface=null;
const diaryPrefersStill=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
function focusDiaryTrigger(id){
 const buttons=$$('.diary-chart button[data-action="diary-details"]');
 (buttons.find(el=>el.dataset.id===id)||buttons.find(el=>el.dataset.id==='all'))?.focus({preventScroll:true});
}
function animateDiarySurface(surface,to,done){
 if(surface.frame!==null)cancelAnimationFrame(surface.frame);
 surface.frame=null;
 const from=surface.position;
 if(from===to||diaryPrefersStill()){surface.position=to;surface.draw(to);done?.();return;}
 // One timeline in both directions. Keep its uneased position when reversing.
 const duration=220*Math.abs(to-from);let start;
 const tick=now=>{
  if(diarySurface!==surface||!surface.grid.isConnected)return;
  const t=diaryPrefersStill()?1:Math.min(1,Math.max(0,(now-(start??=now))/duration));
  const position=t===1?to:from+(to-from)*t;
  surface.position=position;
  surface.draw(position*position*(3-2*position));
  surface.frame=t<1?requestAnimationFrame(tick):null;
  if(t===1)done?.();
 };
 surface.frame=requestAnimationFrame(tick);
}
function connectDiarySurface(animate=false){
 if(diarySurface?.frame!=null)cancelAnimationFrame(diarySurface.frame);
 diarySurface?.observer?.disconnect();
 diarySurface=null;
 const grid=$('.diary-chart-grid'),card=grid?.querySelector('.diary-card-open');
 const panel=grid?.querySelector('#diary-details-panel:not([hidden])'),svg=grid?.querySelector('.diary-joined-outline');
 if(!card||!panel||!svg)return;
 const path=svg.querySelector('path');
 let geometry;
 const measure=()=>{
  const g=grid.getBoundingClientRect(),a=card.getBoundingClientRect();
  const x=a.left-g.left,y=a.top-g.top,r=a.right-g.left,b=a.bottom-g.top;
  grid.style.setProperty('--diary-panel-top',b+'px');
  const p=panel.getBoundingClientRect();
  geometry={x,y,r,b,pl:p.left-g.left,pr:p.right-g.left,h:p.height,
   radius:parseFloat(getComputedStyle(card).borderTopLeftRadius)||14};
  svg.setAttribute('height',String(Math.ceil(b+p.height+2)));
 };
 const surface={grid,panel,detail:diaryDetails,position:0,progress:0,frame:null,closing:false,observer:null,draw(progress){
  if(!grid.isConnected)return;
  surface.progress=progress;
  const {x,y,r,b,pl,pr,h,radius}=geometry;
  const left=x+(pl-x)*progress,right=r+(pr-r)*progress,end=b+h*progress;
  const points=progress<.001?[[x,y],[r,y],[r,b],[x,b]]:
   [[x,y],[r,y],[r,b],[right,b],[right,end],[left,end],[left,b],[x,b]];
  path.setAttribute('d',diaryJoinedOutline(points,radius));
  panel.style.setProperty('--diary-reveal',((1-progress)*100)+'%');
  panel.style.setProperty('--diary-edge-left',Math.max(0,left-pl)+'px');
  panel.style.setProperty('--diary-edge-right',Math.max(0,pr-right)+'px');
 }};
 diarySurface=surface;
 measure();surface.position=animate&&!diaryPrefersStill()?0:1;surface.draw(surface.position);
 grid.classList.add('diary-outline-ready');
 if(surface.progress<1)animateDiarySurface(surface,1);
 if(typeof ResizeObserver!=='undefined'){
  surface.observer=new ResizeObserver(()=>{
   if(diarySurface===surface&&grid.isConnected){measure();surface.draw(surface.progress);}
  });
  surface.observer.observe(grid);surface.observer.observe(panel);
 }
}
function setDiaryDetails(next,{focusId=next||diaryDetails,restoreFocus=true}={}){
 const previous=diaryDetails,surface=diarySurface;
 if(surface?.grid.isConnected&&!diaryPrefersStill()){
  if(next===null&&previous&&!surface.closing){
   diaryDetails=null;
   surface.closing=true;surface.panel.inert=true;
   surface.grid.querySelectorAll('[data-action="diary-details"][aria-expanded="true"]')
    .forEach(el=>el.setAttribute('aria-expanded','false'));
   if(restoreFocus)focusDiaryTrigger(focusId);
   animateDiarySurface(surface,0,()=>{
    if(diarySurface!==surface||diaryDetails!==null)return;
    const restore=restoreFocus&&document.activeElement?.dataset.action==='diary-details';
    render();if(restore)focusDiaryTrigger(focusId);
   });
   return;
  }
  if(next&&surface.closing&&next===surface.detail){
   diaryDetails=next;
   surface.closing=false;surface.panel.inert=false;
   surface.grid.querySelectorAll('[data-action="diary-details"][aria-expanded]')
    .forEach(el=>el.setAttribute('aria-expanded',String(el.dataset.id===next)));
   surface.panel.focus({preventScroll:true});animateDiarySurface(surface,1);return;
  }
 }
 diaryDetails=next;
 render(Boolean(next)&&(!previous||(previous==='nutrition')!==(next==='nutrition')));
 if(next)$('#diary-details-panel')?.focus({preventScroll:true});
 else if(restoreFocus)focusDiaryTrigger(focusId);
}
function foodSummary(entries,complete){
 const total=entries.reduce((sum,l)=>sum+logTotal(l.parts||[]),0);
 return '<div class="diary-summary-head"><div class="diary-summary-title"><h2>Resumen del día</h2>'+
  '<label class="checkrow completed-toggle diary-complete"><input type="checkbox" id="dayComplete" '+(complete?'checked':'')+'>Día completo</label></div></div>'+
  '<div class="diary-chart-grid'+(diaryDetails==='nutrition'?' diary-expand-left':diaryDetails?' diary-expand-right':'')+'">'+
  diaryMacroChart(entries)+diaryEnergyChart(total)+diaryMealClock(entries)+
  (diaryDetails?'<svg class="diary-joined-outline" aria-hidden="true"><defs><linearGradient id="diary-joined-fill" x2="1" y2="1"><stop stop-color="#29485b"/><stop offset="1" stop-color="#17283c"/></linearGradient></defs><path fill="url(#diary-joined-fill)" stroke="#83b9aa" stroke-width="1.25"/></svg>':'')+
  foodDiaryDetails()+'</div>';
}
function currentDay(){
 let out='<h1 class="dino-sr-only">Mi día</h1>';
 if(notice)out+='<div class="notice section-gap">'+htmlSafe(notice)+'</div>';
 out+=dashboardCards()+'<div id="dashboard-panel" role="tabpanel" aria-labelledby="dashboard-tab-'+dashboardArea+'" class="dashboard-panel">';
 if(dashboardArea==='composition')out+=metricGrid();
 else if(dashboardArea==='goal')out+=goalDashboard()+dayRecords('activity');
 else if(dashboardArea==='nutrition')out+=dayRecords('food')+dinoRadialMenu();
 else out+='<div class="section-head quick-weights"><div><h2>Pesadas y proyección</h2><p>Tu evolución medida, con acceso a los modelos de seguimiento.</p></div><button type="button" class="click sm" data-action="weight-new">+ Registrar peso</button></div>'+weightGraph();
 return out+'</div>';
}
function quickFoods(groups=[]){
 const stocked=groups.filter(g=>g.choices.length);
 const button=r=>{
  const mock={title:r.name,parts:r.parts.map(([foodId,qty])=>({foodId,qty}))};
  const kcal=mock.parts.every(p=>isNumber(food(p.foodId)?.kcal))?
   '≈ '+locale(logTotal(mock.parts.map(p=>makePart(p.foodId,p.qty))),0)+' kcal':'';
  const title=r.variant?r.name+' · '+r.variant:r.name;
  const availability=r.stockLabel||(r.available?(r.available===1?'1 disponible':r.available+' disponibles'):'');
  const action=r.tupperId? 'data-action="pantry2-eat-tupper" data-id="'+htmlSafe(r.tupperId)+'" data-date="'+htmlSafe(selectedDate)+'"':
   r.foodId?'data-action="add-pantry-food" data-id="'+htmlSafe(r.foodId)+'"':
   'data-action="add-food" data-recipe="'+htmlSafe(r.id)+'"';
  return '<button class="food-button illustrated-quick" type="button" '+action+' aria-label="'+htmlSafe(['Añadir '+title,kcal,availability].filter(Boolean).join(' · '))+'">'+
   '<span class="food-top"><span class="quick-pictures">'+foodPicture(mock,'sticker')+
   (kcal?'<span class="quick-kcal">'+htmlSafe(kcal)+'</span>':'')+'</span><span class="quick-plus" aria-hidden="true">+</span></span>'+
   '<span class="quick-copy"><strong>'+htmlSafe(title)+'</strong>'+(availability?'<small class="quick-availability">'+htmlSafe(availability)+'</small>':'')+'</span></button>';
 };
 return '<section class="section quick-foods-section"><div class="section-head"><div><h2>¿Qué has comido?</h2></div></div>'+
  (stocked.length?stocked.map(g=>'<div class="quick-group food-group-'+g.id+'">'+
   '<div class="quick-group-title"><span class="quick-group-em" aria-hidden="true">'+g.emoji+'</span><div><h3>'+htmlSafe(g.title)+'</h3></div></div>'+
   '<div class="quick-grid">'+g.choices.map(button).join('')+'</div></div>').join(''):
   '<p class="empty">No hay platos preparados ni tentempiés o bebidas con existencias confirmadas para añadir.</p>')+'</section>';
}
function foodPartsCaption(entry){
 const parts=Array.isArray(entry.parts)?entry.parts:[];
 if(!parts.length)return 'Registro personalizado';
 if(parts.length>=3)return parts.length+' ingredientes';
 return parts.map(part=>{
  const f=food(part.foodId),name=f?.name||part.foodId;
  const unit=f?.unit==='g'?'g':f?.unit==='ml'?'ml':'ud';
  return name+' · '+locale(part.qty,part.qty%1===0?0:1)+' '+unit;
 }).join(' · ');
}
function foodDiaryDetails(){
 if(!diaryDetails)return '<section id="diary-details-panel" hidden></section>';
 const entries=dayLogs();
 if(diaryDetails==='nutrition'){
  const palette={fat:'#ffae82',saturated:'#ffd290',carbs:'#c1a8ff',sugars:'#ff9fb2',fibre:'#b5db82',protein:'#6ce3b9',salt:'#f8db95',calcium:'#b3dcff',magnesium:'#7bdde3',folate:'#d5d09a',vitaminD:'#e6b3ee'};
  const rows=dfNutritionSummary(entries.flatMap(e=>e.parts||[]),entries.filter(e=>!(e.parts||[]).length).length)
   .map(r=>({...r,color:palette[r.key]||'#b8c5d5'})).filter(r=>r.total!==null);
  return '<section id="diary-details-panel" tabindex="-1" aria-label="Información nutricional">'+
   '<div class="food-diary-heading"><h3>Información nutricional</h3>'+diaryDetailButton('nutrition','Ocultar detalle')+'</div>'+
   (rows.length?'<dl class="diary-nutrient-grid">'+rows.map(r=>'<div style="--nutrient-tone:'+r.color+'"><dt>'+htmlSafe(r.label)+'</dt><dd>'+
    htmlSafe(locale(r.total,2)+' '+r.unit)+(r.known<r.count?' <small>parcial</small>':'')+'</dd></div>').join('')+'</dl>':
    '<p class="helper">Todavía no hay datos nutricionales para este día.</p>')+'</section>';
 }
 const visible=diaryDetails==='all'?entries:entries.filter(e=>e.meal===diaryDetails);
 const foodRecords=(records)=>records.length?records.map(entry=>{
  const tone=foodTone(entry.meal),name=htmlSafe(entry.title||'Comida'),id=htmlSafe(entry.id);
  return '<article role="listitem" class="food-record-card tone-'+tone+'">'+
   '<div class="food-card-art">'+foodPicture(entry)+'<span class="food-art-spark" aria-hidden="true">✦</span></div>'+
   '<div class="food-card-content"><span class="food-meal-tag">'+mealIcon(entry.meal)+' '+htmlSafe(entry.meal||'Otro')+'</span>'+
    '<h3>'+name+'</h3><p>'+htmlSafe(foodPartsCaption(entry))+'</p></div>'+
   '<div class="food-card-bottom"><strong>'+locale(logTotal(entry.parts||[]),0)+' <small>kcal</small></strong>'+
    '<button type="button" class="food-delete-button" data-action="delete-food" data-id="'+id+'" aria-label="Eliminar '+name+'">Eliminar</button></div>'+
   '<button type="button" class="food-card-edit" data-action="edit-food" data-id="'+id+'" aria-label="Ver detalles y editar '+name+'"></button></article>';
 }).join(''):'<div class="empty">Sin registros para este momento del día.</div>';
 const title=diaryDetails==='all'?'Alimentos registrados':diaryMeals.find(m=>m.id===diaryDetails)?.label||'Alimentos registrados';
 const body='<div class="food-record-grid"'+(diaryDetails==='all'?' data-flat-diary':'')+' role="list">'+foodRecords(visible)+'</div>';
 return '<section id="diary-details-panel" data-detail="'+htmlSafe(diaryDetails)+'" tabindex="-1" class="section food-records-section" aria-label="'+htmlSafe(title)+'">'+
  '<div class="food-diary-heading"><div><h3>'+htmlSafe(title)+'</h3><p>Toca un registro para ver o editar los detalles.</p></div>'+
   diaryDetailButton(diaryDetails,'Ocultar detalle')+'</div>'+body+'</section>';
}
const dinoActivityTypes=[
 {name:'Beat Saber',icon:'🎮',color:'vr'},{name:'Pistol Whip',icon:'⚡',color:'arcade'},{name:'Caminar',icon:'👟',color:'walk'},{name:'Otra',icon:'✦',color:'other'}
];
function dinoActivityType(name){return dinoActivityTypes.find(x=>x.name===name)||dinoActivityTypes.at(-1);}
function dayRecords(kind='all'){
 const activities=getActivity(selectedDate);
 const sport=activities.length?activities.map(a=>{
  const type=dinoActivityType(a.type),name=htmlSafe(a.type||'Actividad');
  return '<article class="day-entry df-activity-row activity-'+type.color+'" data-activity-entry="'+htmlSafe(a.id)+'"><span class="df-activity-icon" aria-hidden="true">'+type.icon+'</span>'+
   '<div class="df-activity-copy"><strong>'+name+'</strong>'+(a.note?'<small>'+htmlSafe(a.note)+'</small>':'')+'</div><div class="df-activity-time"><strong>'+locale(a.minutes,1)+' <small>min</small></strong>'+
   (Number.isFinite(a.activeKcal)?'<small>'+locale(a.activeKcal,0)+' kcal activas</small>':'')+'</div><button type="button" class="click sm" data-action="delete-activity" data-id="'+htmlSafe(a.id)+'" aria-label="Eliminar '+name+'">Eliminar</button></article>';
 }).join(''):'<div class="df-record-empty"><span aria-hidden="true">👟</span><div><strong>Sin actividad registrada</strong><p>Cuando registres una sesión, aparecerá aquí.</p></div></div>';
 const complete=(state.completeDays||[]).includes(selectedDate);
 const foodSection='<section class="section nutrition-overview food-records-section">'+foodSummary(dayLogs(),complete)+'</section>';
 const activitySection='<section class="section df-activity-section"><div class="section-head"><div><h2>Actividad física</h2><p>Sesiones y minutos reales registrados.</p></div><button type="button" class="click sm" data-action="add-activity">+ Actividad</button></div>'+
  '<div class="day-entries">'+sport+'</div></section>';
 return kind==='food'?foodSection:kind==='activity'?activitySection:foodSection+activitySection;
}
let dinoHistoryLocal;
const dinoHistoryRanges=[['7','7 días'],['30','30 días'],['all','Todo']];
function dinoHistoryUI(){
 if(!dinoHistoryLocal||dinoHistoryLocal.owner!==account?.id)dinoHistoryLocal={owner:account?.id,query:'',range:'all',expanded:new Set()};
 return dinoHistoryLocal;
}
function dinoHistorySearch(value){
 return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
}
function dinoHistoryCurrent(tracking=trackingStart()){
 const ui=dinoHistoryUI(),query=dinoHistorySearch(ui.query);
 const eligible=sortedWeights().filter(w=>w.date>=tracking&&w.date<=selectedDate);
 const min=ui.range==='all'?tracking:addDays(selectedDate,1-Number(ui.range));
 const visible=eligible.filter(w=>w.date>=min&&(!query||dinoHistorySearch([w.date,readableDate(w.date),locale(w.weight,1),w.note].filter(Boolean).join(' ')).includes(query)));
 return {total:eligible.length,visible:visible.reverse(),filtered:ui.range!=='all'||Boolean(query)};
}
function dinoHistorySummary(view){
 const count=view.visible.length,word=count===1?'medición':'mediciones';
 return view.filtered?count+' de '+view.total+' '+word:count+' '+word;
}
function dinoHistoryRows({visible,filtered}){
 const expanded=dinoHistoryUI().expanded;
 if(!visible.length)return '<tr><td colspan="6"><div class="df-record-empty"><span aria-hidden="true">⌕</span><div><strong>'+(filtered?'No hay coincidencias':'Aún no hay mediciones')+'</strong><p>'+(filtered?'Prueba otra fecha o amplía el periodo.':'Tus pesadas aparecerán aquí.')+'</p></div></div></td></tr>';
 return visible.map(w=>{
  const id='alt-'+w.date,count=Array.isArray(w.alternates)?w.alternates.length:0,open=expanded.has(id);
  const label=count===1?'1 lectura adicional':count+' lecturas adicionales';
  const date=htmlSafe(w.date);
  return '<tr class="dfh-reading" data-history-date="'+date+'"><th scope="row"><time datetime="'+date+'">'+htmlSafe(readableDate(w.date))+'</time>'+
   (count?'<button id="dfh-control-'+id+'" class="dfh-disclosure" type="button" data-action="history-expand" data-id="'+id+'" aria-controls="dfh-room-'+id+'" aria-expanded="'+open+'"><span aria-hidden="true">›</span>'+label+'</button>':'')+
   '</th><td class="dfh-weight"><strong>'+locale(w.weight,1)+'</strong> <small>kg</small></td><td>'+(!isNumber(w.bodyFat)?'—':locale(w.bodyFat,1)+' %')+'</td><td>'+(!isNumber(w.muscleMass)?'—':locale(w.muscleMass,1)+' kg')+'</td><td>'+(!isNumber(w.bodyWater)?'—':locale(w.bodyWater,1)+' %')+'</td><td><button id="dfh-edit-'+date+'" type="button" class="click sm" data-action="weight-edit" data-date="'+date+'">Editar</button></td></tr>'+
   (count?'<tr class="dfh-alternate"><td colspan="6"><div id="dfh-room-'+id+'" class="dfh-reveal"'+(open?'':' hidden')+'><ul class="dfh-extra-list">'+w.alternates.map(a=>'<li><span>'+htmlSafe(a.time||'Sin hora')+'</span><strong>'+locale(a.weight,1)+' kg</strong>'+(isNumber(a.bodyFat)?'<span>Grasa '+locale(a.bodyFat,1)+' %</span>':'')+'</li>').join('')+'</ul></div></td></tr>':'');
 }).join('');
}
function updateDinoHistory(range=false){
 const ui=dinoHistoryUI(),data=dinoHistoryCurrent(),table=$('#dfh-body'),count=$('#dfh-count');
 if(!table||!count)return;
 table.innerHTML=dinoHistoryRows(data);
 count.textContent=dinoHistorySummary(data);
 for(const button of $$('.dfh-filters [data-action="history-range"]'))button.setAttribute('aria-pressed',String(ui.range===button.dataset.id));
 if(range)dinoSlide($('#dfh-results'),'history-range',0,7,{duration:205});
}
const dinoReveals=new WeakMap();
function dinoDisclosure(panel,open,key,settle){
 if(!panel)return;
 const previous=dinoReveals.get(panel);
 if(typeof panel.animate!=='function'||matchMedia('(prefers-reduced-motion: reduce)').matches||document.visibilityState==='hidden'){
  dinoReveals.delete(panel);previous?.animation?.cancel();
  panel.classList.remove('df-motion-reveal');panel.hidden=!open;panel.inert=!open;settle?.();return;
 }
 panel.hidden=false;panel.inert=!open;
 panel.classList.add('df-motion-reveal');
 let animation=previous?.animation;
 if(!animation){
  const vertical=['paddingBlockStart','paddingBlockEnd','marginBlockStart','marginBlockEnd','borderBlockStartWidth','borderBlockEndWidth'];
  const css=getComputedStyle(panel),height=settle?parseFloat(css.height):panel.getBoundingClientRect().height;
  const zero={height:'0px',opacity:0,...Object.fromEntries(vertical.map(key=>[key,'0px']))};
  const full={height:height+'px',opacity:css.opacity,...Object.fromEntries(vertical.map(key=>[key,css[key]]))};
  const duration=Math.min(245,Math.max(145,height*1.5));
  animation=dinoAnimate(panel,key,[zero,full],{duration,easing:'cubic-bezier(.45,0,.55,1)',fill:'both'});
  if(animation&&!open)animation.currentTime=duration;
 }
 const run={animation,open};
 dinoReveals.set(panel,run);
 const finish=()=>{
  if(dinoReveals.get(panel)!==run)return;
  dinoReveals.delete(panel);panel.hidden=!open;panel.classList.remove('df-motion-reveal');animation?.cancel();settle?.();
 };
 if(!animation){finish();return;}
 if(open!==(previous?.open??true))animation.reverse();
 animation.finished.then(finish,finish);
}
function expandDinoHistory(control){
 const id=control.dataset.id,panel=$('#dfh-room-'+id);if(!panel)return;
 const ui=dinoHistoryUI(),open=!ui.expanded.has(id);
 if(open)ui.expanded.add(id);else ui.expanded.delete(id);
 control.setAttribute('aria-expanded',String(open));
 dinoDisclosure(panel,open,'history-expand');
}
function currentHistory(){
 const tracking=trackingStart(),old=sortedWeights().filter(w=>w.date<tracking),ui=dinoHistoryUI(),data=dinoHistoryCurrent(tracking),archiveOpen=ui.expanded.has('archive');
 const archive=Array.isArray(state.history)?state.history:[];
 const archiveRows=old.map(w=>'<tr><th scope="row">'+htmlSafe(readableDate(w.date))+'</th><td>'+locale(w.weight,1)+' kg</td><td>Registro anterior</td></tr>')
  .concat(archive.flatMap(h=>([{date:h.startDate,weight:h.start},...(h.weights||[])]).filter(w=>dateValid(w.date)&&isNumber(w.weight)).map(w=>'<tr><th scope="row">'+htmlSafe(readableDate(w.date))+'</th><td>'+locale(w.weight,1)+' kg</td><td>'+htmlSafe(h.name||'Archivo')+'</td></tr>')));
 return '<div class="view-head"><h1>Historial de mediciones</h1><p>Tus pesadas actuales y las lecturas que guardaste antes del seguimiento.</p></div>'+weightGraph()+
  '<section class="section dfh-current"><div class="section-head"><div><h2>Mediciones actuales</h2><p>Desde '+htmlSafe(readableDate(tracking))+'</p></div><button id="dfh-new" type="button" class="click sm" data-action="weight-new">+ Medición</button></div>'+
  '<div class="dfh-toolbar"><div class="dfh-filters" role="group" aria-label="Periodo de mediciones">'+dinoHistoryRanges.map(([k,label])=>
   '<button id="dfh-range-'+k+'" class="pillbutton" type="button" data-action="history-range" data-id="'+k+'" aria-pressed="'+(k===ui.range)+'">'+label+'</button>').join('')+'</div>'+
  '<label class="dfh-search"><span class="dino-sr-only">Buscar mediciones por fecha, peso o nota</span><span aria-hidden="true">⌕</span><input id="dfh-search" type="search" value="'+htmlSafe(ui.query)+'" placeholder="Buscar mediciones" autocomplete="off"></label></div>'+
  '<p id="dfh-count" class="dfh-count" role="status">'+dinoHistorySummary(data)+'</p>'+
  '<div class="history-scroll" id="dfh-results" tabindex="0" role="region" aria-label="Tabla de mediciones actuales"><table class="history-table dfh-results"><thead><tr><th scope="col">Fecha</th><th scope="col">Peso</th><th scope="col">Grasa</th><th scope="col">Músculo</th><th scope="col">Agua</th><th scope="col"><span class="dino-sr-only">Acciones</span></th></tr></thead><tbody id="dfh-body">'+dinoHistoryRows(data)+'</tbody></table></div></section>'+
  '<section class="section dfh-archive"><div class="section-head"><div><h2>Archivo anterior</h2><p>Se conserva aparte de la curva actual.</p></div><span class="dfh-count">'+archiveRows.length+(archiveRows.length===1?' lectura':' lecturas')+'</span></div>'+
  (archiveRows.length?'<button id="dfh-control-archive" class="click dfh-disclosure" type="button" data-action="history-expand" data-id="archive" aria-controls="dfh-room-archive" aria-expanded="'+archiveOpen+'"><span aria-hidden="true">›</span>Lecturas archivadas</button>'+
   '<div id="dfh-room-archive" class="dfh-reveal"'+(archiveOpen?'':' hidden')+'><div class="history-scroll section-gap" id="dfh-archive-scroll" tabindex="0" role="region" aria-label="Tabla de lecturas archivadas"><table class="history-table"><thead><tr><th scope="col">Fecha</th><th scope="col">Peso</th><th scope="col">Origen</th></tr></thead><tbody>'+archiveRows.join('')+'</tbody></table></div></div>':
   '<div class="df-record-empty"><span aria-hidden="true">◇</span><div><strong>Sin lecturas archivadas</strong><p>El archivo no afecta a tus proyecciones.</p></div></div>')+'</section>';
}
function renderDinoHistory(content,markup){
 if(!content.querySelector?.('.dfh-current')){content.innerHTML=markup;return;}
 const focus=document.activeElement,focusId=focus&&content.contains?.(focus)&&/^dfh-/.test(focus.id)?focus.id:null;
 const selection=focusId==='dfh-search'?[focus.selectionStart,focus.selectionEnd]:null;
 const scrolls=['dfh-results','dfh-archive-scroll'].map(id=>[id,content.querySelector('#'+id)?.scrollTop,content.querySelector('#'+id)?.scrollLeft]);
 content.innerHTML=markup;
 for(const [id,top,left] of scrolls){const next=content.querySelector('#'+id);if(next&&Number.isFinite(top)){next.scrollTop=top;next.scrollLeft=left;}}
 const nextFocus=focusId?content.querySelector('#'+focusId):null;
 nextFocus?.focus?.({preventScroll:true});
 if(selection&&selection.every(Number.isFinite))nextFocus?.setSelectionRange?.(...selection);
}
function currentSettings(){
 const p=state.profile;
 return '<div class="view-head"><h1>Ajustes</h1><p>Objetivos, periodo de seguimiento, importación y exportación.</p></div>'+
 '<section class="section"><div class="section-head"><div><h2>Tu perfil</h2><p>Los cambios afectarán a tus proyecciones y gráficas.</p></div></div>'+
 '<form id="profileForm" class="df-settings-form">'+
 '<fieldset><legend>Datos personales</legend><label>Nombre visible<input name="profileName" maxlength="80" value="'+htmlSafe(p.name||'')+'" required></label>'+
 '<label>Altura (cm)<input name="height" type="number" min="100" max="250" step="0.1" inputmode="decimal" value="'+(isNumber(p.height)?p.height:'')+'"></label></fieldset>'+
 '<fieldset><legend>Seguimiento</legend><label>Peso objetivo (kg)<input name="targetWeight" type="number" min="20" max="500" step="0.1" inputmode="decimal" value="'+(isNumber(p.targetWeight)?p.targetWeight:'')+'"></label>'+
 '<label>Fecha de inicio<input name="trackingStartDate" type="date" value="'+trackingStart()+'"></label></fieldset>'+
 '<div><button type="submit" class="click primary">Guardar perfil</button></div></form></section>'+
 '<section class="section"><div class="section-head"><div><h2>Importar las mediciones de ChatGPT</h2><p>Incorpora varias fechas de golpe sin borrar registros anteriores.</p></div></div>'+
 '<p class="helper">Puedes abrir un enlace de importación preparado en esta conversación o pegar aquí un JSON. Solo se modifican los campos de las fechas incluidas.</p>'+
 '<textarea id="importJson" aria-label="JSON de mediciones" rows="6" class="section-gap" placeholder=\'{"type":"dinofit-chat-import-v1","weights":[{"date":"2026-01-15","weight":95.0}]}\'></textarea>'+
 '<div class="tools section-gap"><button type="button" class="click primary" data-action="import-paste">Importar ahora</button></div>'+
 (lastImportSummary?'<div class="notice success section-gap">'+htmlSafe(lastImportSummary)+'</div>':'')+'</section>'+
 '<section class="section"><h2>Copia de seguridad</h2><p class="helper section-gap">Exporta todas tus comidas, pesadas y actividad en un archivo JSON privado.</p><div class="tools section-gap"><button type="button" class="click" data-action="export">Descargar copia JSON</button></div></section>'+
 '<section class="section df-settings-session"><div class="section-head"><div><h2>Sesión</h2><p>Estás usando tu cuenta de DinoFit.</p></div><button type="button" class="click danger" data-action="logout">Cerrar sesión</button></div></section>';
}
let dinoNutritionRender=null;
function renderDinoContent(content,markup){
 const previous=dinoNutritionRender;
 if(activeView!=='today'||dashboardArea!=='nutrition'){
  dinoNutritionRender=null;
  if(activeView==='history')renderDinoHistory(content,markup);else content.innerHTML=markup;
  return false;
 }
 const next=document.createElement?.('template');
 if(!next?.content){content.innerHTML=markup;dinoNutritionRender=null;return true;}
 next.innerHTML=markup;
 const panel=next.content.querySelector('#dashboard-panel');
 const radial=panel?.querySelector(':scope > .df-radial-live');
 const signature=panel?.querySelector(':scope > .nutrition-overview')?.outerHTML||'';
 const inventory=JSON.stringify(dinoRadialInventory(selectedDate));
 const context={owner:account.id,date:selectedDate,radial,signature,inventory};
 if(!radial||!previous?.radial?.isConnected||previous.owner!==context.owner||previous.date!==context.date){
  content.replaceChildren(next.content);dinoNutritionRender=context;return true;
 }
 // Update siblings, not the live control. Focus, pending save and motion stay intact.
 const live=previous.radial, livePanel=live.parentNode;
 const isInert=radial.hasAttribute('inert'), chartChanged=previous.signature!==signature;
 const stage=live.querySelector('[data-radial-stage]');
 if(stage.dataset.level!=='closed'&&stage.dataset.transition!=='running'&&previous.inventory!==inventory){
  dinoRadialSet(live,'closed','out',undefined,false);
 }
 for(const node of [...content.childNodes])if(node!==livePanel)node.remove();
 livePanel.before(...[...next.content.childNodes].filter(node=>node!==panel));
 if(chartChanged){
  for(const node of [...livePanel.childNodes])if(node!==live)node.remove();
  live.before(...[...panel.childNodes].filter(node=>node!==radial));
 }
 if(live.hasAttribute('inert')!==isInert){
  live.toggleAttribute('inert',isInert);
  if(isInert)live.setAttribute('aria-hidden','true');
  else live.removeAttribute('aria-hidden');
 }
 dinoNutritionRender={...context,radial:live};
 return chartChanged;
}
function render(animateDiary=false){
 if(!state||!account)return;
 renderCalendar();setSaveUI();syncSidebarUI();
 for(const b of $$('button[data-view]')){
  const current=b.dataset.view===activeView;
  b.classList.toggle('selected',current);
  if(!b.closest('.nav'))continue;
  if(current)b.setAttribute('aria-current','page');
  else b.removeAttribute('aria-current');
 }
 syncDinoNav();
 const content=$('#content');if(!content)return;
 // Updating the calendar or sync status must not destroy an open purchase draft.
 if(activeView==='compra'&&content.querySelector('#compra-dialog[open]'))return;
 const chartChanged=renderDinoContent(content,activeView==='pantry'?currentPantry():activeView==='history'?currentHistory():activeView==='settings'?currentSettings():activeView==='compra'?(globalThis.renderDinoCompra?.()||'<section class="section">Cargando Compra…</section>'):currentDay());
 const hasCharts=Boolean(content.querySelector('.diary-chart-grid'));
 if(chartChanged||!hasCharts)connectDiarySurface(animateDiary===true);
 if(chartChanged&&hasCharts)animateDiaryCharts(content,Boolean(diaryDetails));
 if(activeView==='compra')globalThis.refreshDinoCompra?.();
}

/* DinoFit Compra: first-party public browser bundle. */
if(typeof window!=='undefined'&&window.document){(() => {
const SHOP_TZ='Europe/Madrid';
const dayMs=86400000;
const dayKey=/^\d{4}-\d{2}-\d{2}$/;
const clockKey=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
function validShopDate(d){
 if(typeof d!=='string'||!dayKey.test(d)||d<'2000-01-01'||d>'2099-12-31')return false;
 const t=Date.parse(d+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d;
}
function addShopDays(d,n){return new Date(Date.parse(d+'T00:00:00Z')+n*dayMs).toISOString().slice(0,10)}
function distance(a,b){return (Date.parse(a)-Date.parse(b))/dayMs}
const civil=new Intl.DateTimeFormat('en-CA',{timeZone:SHOP_TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function parts(t){return Object.fromEntries(civil.formatToParts(t).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]))}
function shopLocalDate(t=Date.now()){const p=parts(t);return p.year+'-'+p.month+'-'+p.day}
function madridTime(date,time){
 if(!validShopDate(date)||typeof time!=='string'||!clockKey.test(time))return null;
 const want=date+'T'+time,start=Date.parse(want+'Z');
 // Pick the first occurrence on a fall-back day. Move a skipped spring time
 // to the next real wall-clock minute rather than dropping the reminder.
 for(const h of [2,1]){const t=start-h*3600000,p=parts(t);if(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute===want)return t}
 for(let i=1;i<=60;i++){const t=start-7200000+i*60000,p=parts(t);if(p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute>want)return t}
 return null;
}
function cleanShopPlan(p){
 if(!p||![p.coverStart,p.orderDate,p.deliveryDate].every(validShopDate))return null;
 const weeks=Number(p.weeks),cadence=Number(p.cadence),lead=Number(p.lead);
 if(!Number.isInteger(weeks)||weeks<1||weeks>8||!Number.isInteger(cadence)||cadence<1||cadence>8||cadence<weeks||
 !Number.isInteger(lead)||lead<0||lead>21||typeof p.time!=='string'||!clockKey.test(p.time)||
 p.orderDate>p.deliveryDate||Math.abs(distance(p.coverStart,p.orderDate))>60||Math.abs(distance(p.deliveryDate,p.coverStart))>60)return null;
 const changes={};
 for(const [d,v] of Object.entries(p.changes||{}).slice(0,120)){
  if(!validShopDate(d)||!v||typeof v!=='object')continue;
  if([v.order,v.delivery].every(validShopDate)&&v.order<=v.delivery&&Math.abs(distance(d,v.order))<=60&&Math.abs(distance(d,v.delivery))<=60)
   changes[d]={order:v.order,delivery:v.delivery,skip:v.skip===true,...(validShopDate(v.remind)&&v.remind<=v.order&&distance(v.order,v.remind)<=21?{remind:v.remind}:{})};
 }
 return {coverStart:p.coverStart,orderDate:p.orderDate,deliveryDate:p.deliveryDate,weeks,cadence,lead,time:p.time,enabled:p.enabled===true,changes};
}
function shopOccurrence(p,index){
 if(!Number.isSafeInteger(index)||index<0||index>5300)return null;
 const shift=index*p.cadence*7,start=addShopDays(p.coverStart,shift),custom=p.changes[start];
 const order=custom?.order||addShopDays(p.orderDate,shift), delivery=custom?.delivery||addShopDays(p.deliveryDate,shift);
 const remind=custom?.remind||addShopDays(order,-p.lead);
 return {index,start,end:addShopDays(start,p.weeks*7),order,delivery,remind,skip:custom?.skip===true,custom:!!custom};
}
function shopUpcoming(p,now=Date.now(),count=4){
 const first=Math.max(0,Math.floor(distance(shopLocalDate(now),p.coverStart)/(p.cadence*7)));
 return Array.from({length:count},(_,j)=>shopOccurrence(p,first+j)).filter(Boolean);
}
function dueShopOccurrences(raw,now=Date.now()){
 const p=cleanShopPlan(raw);if(!p?.enabled)return [];
 const center=Math.floor(distance(shopLocalDate(now),p.coverStart)/(p.cadence*7));
 const first=Math.max(0,center-13),last=Math.min(5300,center+13),due=[];
 for(let i=first;i<=last;i++){
  const item=shopOccurrence(p,i);
  if(item.skip)continue;
  const when=madridTime(item.remind,p.time);
  if(when!==null&&when<=now&&now-when<12*3600000)due.push({...item,when});
 }
 return due;
}

const PURCHASE_REMINDER_TIME='11:30';
const purchaseId=/^[A-Za-z0-9_-]{1,80}$/;
const assetHosts=new Set(['prod-mercadona.imgix.net']);
function cleanPurchaseImage(value){
 if(typeof value!=='string'||value.length>1024)return '';
 let image;try{image=new URL(value);}catch{return '';}
 if(image.protocol!=='https:'||image.port||image.username||image.password||image.hash||!assetHosts.has(image.hostname)||
 !/^\/images\/[a-z0-9_-]+\.(?:png|webp|jpe?g)$/i.test(image.pathname))return '';
 image.search='';
 image.searchParams.set('fm','jpg');
 image.searchParams.set('fit','crop');
 image.searchParams.set('w','160');
 image.searchParams.set('h','160');
 return image.href;
}
function cleanPurchaseItem(item){
 const name=typeof item?.name==='string'?item.name.trim():'';
 if(!name||name.length>100||!Number.isInteger(item.qty)||item.qty<1||item.qty>999||
 (item.cents!=null&&(!Number.isInteger(item.cents)||item.cents<0||item.cents>100000)))return null;
 const inventory=item.inventory;
 return {...(typeof item.id==='string'&&purchaseId.test(item.id)?{id:item.id}:{}),name,...(typeof item.category==='string'&&item.category.trim()?{category:item.category.trim().slice(0,80)}:{}),...(/^[A-Za-z0-9_-]{1,80}$/.test(String(item.productId||''))?{productId:String(item.productId)}:{}),pack:typeof item.pack==='string'?item.pack.trim().slice(0,60):'',qty:item.qty,cents:item.cents??null,
  ...(cleanPurchaseImage(item.imageUrl)?{imageUrl:cleanPurchaseImage(item.imageUrl)}:{}),
  ...(/^[a-z0-9-]{1,80}$/.test(inventory?.foodId||'')&&typeof inventory.qty==='number'&&Number.isFinite(inventory.qty)&&inventory.qty>0&&inventory.qty<=100000?{
    inventory:{foodId:inventory.foodId,qty:inventory.qty,...Object.fromEntries(['pieces','grams']
     .filter(key=>typeof inventory[key]==='number'&&Number.isFinite(inventory[key])&&inventory[key]>0&&inventory[key]<=100000)
     .map(key=>[key,inventory[key]]))}
  }:{})};
}
function cleanPurchaseOrder(raw){
 if(!raw||!purchaseId.test(raw.id||'')||typeof raw.id!=='string'||![raw.orderDate,raw.coverStart,raw.coverEnd].every(validShopDate)||
 raw.coverEnd<=raw.coverStart||(raw.deliveryDate!=null&&(!validShopDate(raw.deliveryDate)||raw.deliveryDate<raw.orderDate))||
 (raw.reminderDate!=null&&!validShopDate(raw.reminderDate))||!Array.isArray(raw.items)||raw.items.length<1||raw.items.length>100)return null;
 const items=raw.items.map(cleanPurchaseItem);
 if(items.some(x=>!x))return null;
 return {id:raw.id,orderDate:raw.orderDate,deliveryDate:raw.deliveryDate??null,coverStart:raw.coverStart,coverEnd:raw.coverEnd,
  reminderDate:raw.reminderDate??null,purchased:raw.purchased===true,inventoryReceived:raw.inventoryReceived===true&&raw.purchased===true,items,
  ...(Number.isSafeInteger(raw.totalCents)&&raw.totalCents>=0?{totalCents:raw.totalCents}:{}),
  ...(Number.isSafeInteger(raw.feesCents)&&raw.feesCents>=0?{feesCents:raw.feesCents}:{}),
  ...(raw.inventoryReceived===true&&typeof raw.inventoryReceivedAt==='string'&&Number.isFinite(Date.parse(raw.inventoryReceivedAt))?{inventoryReceivedAt:new Date(raw.inventoryReceivedAt).toISOString()}:{})};
}
function cleanPurchaseOrders(raw){
 const result=[], seen=new Set();
 for(const item of Array.isArray(raw)?raw:[]){
  const order=cleanPurchaseOrder(item);
  if(!order||seen.has(order.id))continue;
  seen.add(order.id);result.push(order);
 }
 return result;
}
function usualPurchase(orders){
 // Newly registered orders are prepended; planned order dates do not define registration order.
 return cleanPurchaseOrders(Array.isArray(orders)?orders.filter(x=>!x?.cancelled&&!x?.canceled):[])[0]||null;
}
function purchaseEstimate(items){
 return items.reduce((s,x)=>({cents:s.cents+(x.cents==null?0:x.cents*x.qty),unknown:s.unknown+Number(x.cents==null)}),{cents:0,unknown:0});
}
function duePurchaseOrders(raw,now=Date.now()){
 const orders=cleanPurchaseOrders(raw),today=shopLocalDate(now);
 return orders.filter(o=>!o.purchased&&o.reminderDate===today).map(o=>({...o,when:madridTime(o.reminderDate,PURCHASE_REMINDER_TIME)}))
  .filter(o=>o.when!==null&&o.when<=now&&now-o.when<12*3600000);
}

function nextPurchaseDates(raw,today=shopLocalDate()){
 const fallback=addShopDays(today,3);
 const scheduled=cleanPurchaseOrders(Array.isArray(raw)?raw.filter(x=>!x?.cancelled&&!x?.canceled):[])
   .filter(x=>x.coverEnd>today).sort((a,b)=>a.coverStart.localeCompare(b.coverStart));
 // Follow the current or imminent purchase, filling the first gap before a later booking.
 let coverStart=scheduled[0]?.coverStart<=addShopDays(today,7)?scheduled[0].coverStart:fallback;
 for(const order of scheduled){
  if(order.coverStart>coverStart)break;
  if(order.coverEnd>coverStart)coverStart=order.coverEnd;
 }
 const next=scheduled.find(x=>x.coverStart>coverStart);
 const normalEnd=addShopDays(coverStart,14);
 const coverEnd=next&&next.coverStart<normalEnd?next.coverStart:normalEnd;
 return {coverStart,coverEnd,...purchaseLeadDates(coverStart)};
}

function purchaseLeadDates(coverStart){
 const weekday=new Date(coverStart+'T00:00:00Z').getUTCDay();
 const orderDate=addShopDays(coverStart,-(((weekday+3)%7)||7));
 const saturday=addShopDays(orderDate,2);
 return {orderDate,deliveryDate:saturday<coverStart?saturday:addShopDays(coverStart,-1),reminderDate:orderDate};
}

function applyPurchaseOrderChange(document,intended,expected,applyInventory=()=>undefined){
 const shopping=document.shoppingPlan||{};
 const rows=Array.isArray(shopping.orders)?shopping.orders:[];
 const found=rows.find(row=>row?.id===intended.id);
 const actual=found?cleanPurchaseOrder(found):null;
 const equivalent=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(actual&&equivalent(actual,intended))return {kind:'already'};
 if((found&&!actual)||!equivalent(actual,expected))return {kind:'changed'};
 const detail=applyInventory(intended);
 const next={...found,...intended};
 // An edit can intentionally remove a previously confirmed receipt total.
 for(const key of ['totalCents','feesCents','inventoryReceivedAt'])if(!Object.hasOwn(intended,key))delete next[key];
 document.shoppingPlan={...shopping,orders:found?rows.map(row=>row?.id===intended.id?next:row):[next,...rows]};
 return {kind:'apply',detail};
}


/* One key per operation avoids linear read/modify/write races between tabs. */
function makeCompraJournal(storage,owner){
 const prefix='dinofit-compra-outbox-v1:'+owner+':';
 function entry(raw,id){
  if(!raw||raw.id!==id||!purchaseId.test(id))return null;
  const item=cleanPurchaseOrder(raw.item),expected=raw.expected===null?null:cleanPurchaseOrder(raw.expected);
  if(!item||raw.expected!==null&&expected?.id!==item.id)return null;
  return {id,item,expected,at:Number(raw.at)||0,blocked:raw.blocked===true,
   draft:typeof raw.draft==='string'?raw.draft:'',message:typeof raw.message==='string'?raw.message.slice(0,250):''};
 }
 return {
  entries(){
   const result=[];
   for(let i=0;i<storage.length;i++){
    const key=storage.key(i);if(!key?.startsWith(prefix))continue;
    try{const op=entry(JSON.parse(storage.getItem(key)),key.slice(prefix.length));if(op)result.push(op);}catch{}
   }
   return result.sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
  },
  put(operation){
   const op=entry(operation,operation.id);if(!op)throw Error('Invalid purchase operation');
   storage.setItem(prefix+op.id,JSON.stringify(op));return op;
  },
  clear(id){if(purchaseId.test(id))storage.removeItem(prefix+id);}
 };
}


/* Catalog identity keeps the whole variant and sale format. We only infer a
   missing SKU when that exact label has one unambiguous saved SKU. */
const purchaseLabelPart=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('es')
 .replace(/[’‘]/g,"'").replace(/[‐‑‒–—]/g,'-').trim().replace(/\s+/g,' ');
const shelfLabel=item=>JSON.stringify([purchaseLabelPart(item?.name),purchaseLabelPart(item?.pack)]);
function purchaseCatalog(raw,officialCategories={}){
 const all=cleanPurchaseOrders(raw).sort((a,b)=>b.orderDate.localeCompare(a.orderDate));
 const labels=new Map(), groups=new Map();
 for(const order of all)for(const item of order.items){
  if(!item.productId)continue;
  const label=shelfLabel(item),known=labels.get(label)||new Set();
  known.add(item.productId);labels.set(label,known);
 }
 for(const order of all)for(const item of order.items){
  const label=shelfLabel(item),known=labels.get(label);
  const productId=item.productId||(known?.size===1?[...known][0]:null);
  const key=productId?'sku:'+productId:'label:'+label;
  let entry=groups.get(key);
  if(!entry){
   const {id,qty,...product}=item;
   entry={key,product:{...product,...(productId?{productId}:{}),qty:1},priceDate:item.cents===null?null:order.orderDate,labels:new Set()};
   groups.set(key,entry);
  }
  entry.labels.add(label);
  if(item.cents!==null&&entry.priceDate===null){entry.product.cents=item.cents;entry.priceDate=order.orderDate;}
  if(!entry.product.imageUrl&&item.imageUrl)entry.product.imageUrl=item.imageUrl;
  if(!entry.product.inventory&&item.inventory)entry.product.inventory=item.inventory;
  if(!entry.product.category&&item.category)entry.product.category=item.category;
 }
 return [...groups.values()].map(entry=>{
  const id=entry.product.productId;
  const category=id&&officialCategories&&typeof officialCategories==='object'&&Object.hasOwn(officialCategories,id)?officialCategories[id]:null;
  if(typeof category==='string'&&category.trim())entry.product.category=category.trim().slice(0,80);
  return {...entry,labels:[...entry.labels]};
 });
}
function findPurchaseCatalogDraftIndex(items,entry,catalog){
 const {product}=entry;
 const exact=product.productId?items.findIndex(item=>item.productId===product.productId):-1;
 if(exact>=0)return exact;
 return items.findIndex(item=>{
  if(item.productId&&product.productId)return false;
  const label=shelfLabel(item);
  if(!entry.labels.includes(label))return false;
  // Do not guess which SKU an indistinguishable legacy label refers to.
  return catalog.filter(x=>x.labels.includes(label)).length===1;
 });
}

const eur=new Intl.NumberFormat('es-ES',{style:'currency',currency:'EUR'});
const esc=x=>htmlSafe(String(x??''));
const day=x=>x?x.split('-').reverse().join('/'):'—';
const cents=x=>x===''?null:Math.round(Number(x)*100);
const tile=(shape)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shape+'</svg>';
const trash=tile('<path d="M4 7h16M10 10v7m4-7v7M9 7V4h6v3M6 7l1 13h10l1-13"/>');
const bell=tile('<path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9m-8 12a2 2 0 0 0 4 0"/>');
const bag=tile('<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/>');
const dates=(name,label,value,required=false)=>'<label>'+label+'<input type="date" name="'+name+'"'+(required?' required':'')+' value="'+esc(value)+'"></label>';
const number=(name,label,value,min,max)=>'<label>'+label+'<input type="number" name="'+name+'" required min="'+min+'" max="'+max+'" value="'+value+'"></label>';
const defaults=()=>{const today=shopLocalDate();return {coverStart:addShopDays(today,3),orderDate:today,deliveryDate:addShopDays(today,1),weeks:2,cadence:2,lead:0,time:PURCHASE_REMINDER_TIME,enabled:false,changes:{}}};
const sample={coverStart:'2026-12-01',orderDate:'2026-11-27',deliveryDate:'2026-11-28',weeks:2,cadence:2,lead:0,time:PURCHASE_REMINDER_TIME,enabled:false,changes:{}};
function currentShop(){return state?.shoppingPlan||{}}
const orders=()=>cleanPurchaseOrders(currentShop().orders);
let pushStatus='',pushAccount=null,deviceActive=false;
const priceText=({cents,unknown})=>eur.format(cents/100)+(unknown?' · '+unknown+' sin precio':'');
const promptStatus=()=>deviceActive?bell+'<span>Notificaciones activadas</span>':bell+'<span>Activar notificaciones</span>';
function legacyCalendar(){
 const plan=currentShop().plan,p=cleanShopPlan(plan)||defaults();
 if(!plan)return '';
 const entries=shopUpcoming(p),enabled=!!plan?.enabled;
 return  '<details class="compra-legacy"><summary>Calendario recurrente anterior</summary><p class="helper">Las fechas son orientativas; no reservan entregas. Puedes adelantar solo una compra si cae en festivo.</p>'+
 (!plan?'<p><button class="click sm" type="button" data-shop="sample">Usar el ejemplo de diciembre (sin activar avisos)</button></p>':'')+
 '<form class="compra-dates" id="compra-plan">'+dates('coverStart','Primer día que cubre',p.coverStart)+dates('orderDate','Hacer el primer pedido',p.orderDate)+dates('deliveryDate','Primera entrega prevista',p.deliveryDate)+
 number('weeks','Semanas que cubre',p.weeks,1,8)+number('cadence','Repetir cada (semanas)',p.cadence,1,8)+number('lead','Avisar días antes del pedido',p.lead,0,21)+
 '<label>Hora del aviso (España peninsular)<input name="time" type="time" required value="'+esc(p.time)+'"></label>'+
 '<label class="compra-check"><input name="enabled" type="checkbox"'+(enabled?' checked':'')+'> Programar avisos de compra</label>'+
 '<div class="tools"><button class="click primary">Guardar calendario</button></div></form>'+
 (entries.length?'<h3>Próximas compras</h3><p class="helper">La fecha final es el inicio de la semana siguiente.</p>'+entries.map(item=>'<details class="compra-occur"><summary>Cubre '+day(item.start)+' al '+day(item.end)+(item.skip?' · Sin aviso':item.custom?' · Ajuste puntual':'')+'</summary>'+
 '<form class="compra-dates compra-override" data-cover="'+esc(item.start)+'">'+dates('order','Pedido previsto',item.order)+dates('delivery','Entrega prevista',item.delivery)+
 dates('remind','Fecha de aviso',item.remind)+'<label class="compra-check"><input name="skip" type="checkbox"'+(item.skip?' checked':'')+'> Omitir aviso de esta compra</label>'+
 '<div class="tools"><button class="click primary">Guardar este ajuste</button>'+(item.custom?'<button class="click" type="button" data-shop="reset" data-cover="'+esc(item.start)+'">Volver a fechas habituales</button>':'')+'</div></form></details>').join(''):'')+'</details>';
}

let editorDraft=null,compraSaving=false;
const draftKey=()=>account?.id?'dinofit-purchase-draft-v1:'+account.id:null;
function readPurchaseDraft(){
 try{
  const key=draftKey(),draft=key?JSON.parse(sessionStorage.getItem(key)||'null'):null;
  if(!draft||typeof draft.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(draft.id)||!Array.isArray(draft.items)||draft.items.length>100||
   (draft.expected!==null&&cleanPurchaseOrder(draft.expected)?.id!==draft.id))return null;
  return {...draft,expected:draft.expected===null?null:cleanPurchaseOrder(draft.expected)};
 }catch{return null;}
}
function forgetPurchaseDraft(id){
 try{const key=draftKey();if(key&&readPurchaseDraft()?.id===id)sessionStorage.removeItem(key);}catch{}
}
function rememberPurchaseDraft(form){
 if(!editorDraft||!form||editorDraft.id!==form.dataset.id||compraSaving)return;
 const dates=Object.fromEntries(['orderDate','deliveryDate','coverStart','coverEnd','reminderDate'].map(k=>[k,form.elements[k].value]));
 const items=[...form.querySelectorAll('.compra-item')].map(el=>({...collected(el),draftQty:el.elements.cantidad.value,draftPrice:el.elements.precio.value}));
 try{const key=draftKey();if(key)sessionStorage.setItem(key,JSON.stringify({...editorDraft,dates,items}));}catch{}
}

function shopRender(){
 const pending=readPurchaseDraft(), queued=journalEntries();
 const saved=orders().sort((a,b)=>b.coverStart.localeCompare(a.coverStart)||b.orderDate.localeCompare(a.orderDate));
 if(pushAccount!==account?.id){pushAccount=account?.id;deviceActive=false;readyDevice=null;deviceLoading=null;pushStatus='';}
 void preparePushDevice().catch(()=>{});
 const rows=saved.map(x=>{
   const id=esc(x.id),n=x.items.length;
   const estimate=x.totalCents==null?priceText(purchaseEstimate(x.items)):eur.format(x.totalCents/100);
   const onList=x.purchased?'<span class="compra-stock-note">'+(x.inventoryReceived?'Recepción confirmada':x.deliveryDate?'Entrega prevista el '+day(x.deliveryDate):'Por añadir a Despensa')+'</span>':
     (x.reminderDate?'<span class="compra-stock-note">Aviso '+day(x.reminderDate)+' · 11:30</span>':'');
   return '<article class="compra-card"><div class="compra-card-main"><button type="button" class="compra-open" data-shop="edit" data-id="'+id+'">Compra del '+day(x.coverStart)+' al '+day(addShopDays(x.coverEnd,-1))+'</button>'+
    '<div class="compra-card-info"><span>Pedido del '+day(x.orderDate)+'</span><span>'+n+' '+(n===1?'producto':'productos')+'</span><span>'+esc(estimate)+' estimados</span></div>'+onList+'</div>'+
    '<div class="compra-card-actions"><button type="button" class="compra-state" data-shop="toggle" data-id="'+id+'" aria-pressed="'+x.purchased+'" title="'+(x.purchased?'Marcar pendiente':'Marcar comprado')+'">'+(x.purchased?'Comprado':'Pendiente')+'</button>'+
    (x.purchased&&!x.inventoryReceived?'<button type="button" class="compra-receive" data-shop="receive" data-id="'+id+'">Añadir a Despensa</button>':'')+'</div></article>';
 }).join('');
 return '<section class="section compra compra-home"><header class="compra-head"><div><h1>Compra</h1></div>'+
   '<div class="compra-notifs"><button type="button" id="compra-push-control" class="compra-squircle" data-shop="subscribe" '+(deviceActive?'disabled':'')+'>'+promptStatus()+'</button>'+
   '<details id="compra-push-options" class="compra-push-options" '+(deviceActive?'':'hidden')+'><summary>Opciones de aviso</summary><div><button type="button" class="click sm" data-shop="test">Enviar aviso de prueba</button><button type="button" class="click sm" data-shop="unsubscribe">Desactivar en este dispositivo</button></div></details></div></header>'+
   '<p id="compra-push-status" class="compra-push-status" role="status">'+esc(pushStatus)+'</p>'+
   '<div class="compra-board-head"><div><h2>Mis compras</h2><p class="helper">Organiza tus pedidos y el período que cubren.</p></div><button type="button" class="click primary compra-plan-button" data-shop="new"><span aria-hidden="true">+</span> Planificar compra</button></div>'+
   (queued.length?'<p class="compra-draft-bar" role="status">'+(queued.some(op=>op.blocked)?'Hay cambios pendientes que necesitan revisión.':'Hay compras pendientes de sincronizar.')+' <button type="button" class="click sm" data-shop="retry-outbox">Reintentar sincronización</button></p>'+queued.filter(o=>o.blocked).map(o=>
    '<p class="compra-draft-bar">Compra del '+day(o.item.orderDate)+' <button type="button" class="click sm" data-shop="discard-blocked" data-id="'+esc(o.id)+'">Descartar cambio rechazado</button></p>').join(''):'')+
   (pending?'<p class="compra-draft-bar"><button class="click sm" type="button" data-shop="continue-draft">Continuar borrador</button> <button class="click sm" type="button" data-shop="discard-draft">Descartar borrador</button></p>':'')+
   (rows?'<div class="compra-board">'+rows+'</div>':'<div class="compra-empty">'+bag+'<strong>Todavía no hay compras guardadas</strong><p>Prepara la próxima y añade un aviso si lo necesitas.</p></div>')+
   legacyCalendar()+'<dialog id="compra-dialog" class="compra-dialog" aria-labelledby="compra-dialog-title"></dialog><dialog id="compra-catalog-dialog" class="compra-dialog compra-catalog-dialog" aria-labelledby="compra-catalog-title"></dialog></section>';
}
globalThis.renderDinoCompra=shopRender;
globalThis.refreshDinoCompra=()=>totals();

function purchaseRow(item){
 const p=item||{id:crypto.randomUUID(),name:'',pack:'',qty:1,cents:null};
 const product=esc(p.name),image=esc(p.imageUrl);
 const thumb='<div class="compra-thumb" aria-hidden="true">'+bag+(image?'<img data-mercadona-image="'+image+'" alt="" width="48" height="48" hidden>':'')+'</div>';
 return '<fieldset class="compra-item" data-item="'+esc(p.id)+'" data-source-name="'+product+'" data-image="'+image+'"'+(p.inventory?' data-inventory="'+esc(JSON.stringify(p.inventory))+'"':'')+' data-product-id="'+esc(p.productId)+'" data-category="'+esc(p.category)+'">'+
  thumb+'<label class="compra-item-name">Producto<input name="producto" required maxlength="100" value="'+product+'"></label>'+
  '<label class="compra-item-qty">Cantidad<input name="cantidad" type="number" min="1" max="999" step="1" required value="'+esc(p.draftQty??p.qty)+'"></label>'+
  '<label class="compra-item-price">Precio (€)<input name="precio" type="number" min="0" max="1000" step="0.01" value="'+esc(p.draftPrice??(p.cents==null?'':p.cents/100))+'"></label>'+
  '<button class="compra-trash" type="button" data-shop="remove" aria-label="'+(p.name?'Quitar '+product:'Quitar producto')+'">'+trash+'</button>'+
  '<input type="hidden" name="formato" value="'+esc(p.pack)+'">'+
  '<output class="compra-line-total" aria-label="Subtotal de este producto"></output></fieldset>';
}
function moveReminderWithOrderDate(editor){
 const next=editor.elements.orderDate.value;if(!next)return;
 editor.elements.reminderDate.value=next;
 rememberPurchaseDraft(editor);
}
const dinoShopClosing=new WeakSet();
function animateShopDialog(dialog){
 dinoAnimate(dialog,'shop-open',[{opacity:.52,translate:'0px 10px',scale:'.98'},{opacity:1,translate:'0px 0px',scale:'1'}],{duration:245});
}
function closeShopDialog(dialog){
 if(!dialog?.open||dinoShopClosing.has(dialog))return;
 const style=getComputedStyle(dialog);
 const from={opacity:style.opacity,translate:style.translate,scale:style.scale};
 dinoShopClosing.add(dialog);
 dialog.dataset.dinoShopClosing='';
 dialog.inert=true;
 const finish=()=>{
  dinoShopClosing.delete(dialog);delete dialog.dataset.dinoShopClosing;dialog.inert=false;
  if(dialog.open)dialog.close();
 };
 const motion=dinoAnimate(dialog,'shop-close',[from,{opacity:0,translate:'0px 8px',scale:'.985'}],{duration:165,fill:'forwards'});
 if(motion)motion.finished.then(()=>{finish();motion.cancel();},finish);else finish();
}
function animateShopDisclosure(details){
 const summary=details.querySelector(':scope > summary'),panel=summary.nextElementSibling;
 summary.addEventListener('click',event=>{
  if(event.defaultPrevented)return;
  event.preventDefault();
  const open=!(dinoReveals.get(panel)?.open??details.open);
  if(!open&&panel.contains(document.activeElement))summary.focus({preventScroll:true});
  // Keep the native disclosure painted during exit, then let it hide its own content.
  if(open)details.open=true;
  summary.setAttribute('aria-expanded',String(open));
  dinoDisclosure(panel,open,'shop-disclosure',()=>{
   details.open=open;panel.hidden=false;panel.inert=false;
   summary.removeAttribute('aria-expanded');
  });
 });
}
function viewOrder(existing=null,draft=null){
 const d=document.querySelector('#compra-dialog');if(!d||d.open)return;
 const opener=document.activeElement,openerAction=opener?.dataset.shop,openerId=opener?.dataset.id;
 editorDraft={id:draft?.id||existing?.id||crypto.randomUUID(),expected:draft?draft.expected:existing};
 const savedDates=draft?.dates;
 const suggested=existing||nextPurchaseDates(currentShop().orders),start=suggested.coverStart,last=usualPurchase(currentShop().orders);
 const lastDay=addShopDays(suggested.coverEnd,-1);
 const oldList=!last&&Array.isArray(currentShop().items)&&currentShop().items.length>0;
 const legacyItems=oldList?'<button class="click" type="button" data-shop="previous-list">Recuperar lista anterior</button>':'';
 const hasReceipt=existing?.totalCents!=null;
 d.innerHTML='<form id="compra-order" data-id="'+esc(editorDraft.id)+'">'+
 '<header class="compra-modal-head"><div><h2 id="compra-dialog-title">'+(existing?'Compra del '+day(start):'Planificar compra')+'</h2></div><button class="compra-close" type="button" data-shop="close" aria-label="Cerrar">×</button></header>'+
 '<div class="compra-modal-body">'+
 '<details class="compra-period"><summary>Período que cubre <span id="compra-period-label">'+day(start)+' – '+day(lastDay)+'</span></summary><div class="compra-dates">'+dates('coverStart','Desde',savedDates?.coverStart??start,true)+dates('coverEnd','Hasta',savedDates?.coverEnd??lastDay,true)+'</div></details>'+
 '<div class="compra-dates compra-order-dates">'+dates('orderDate','Fecha del pedido',savedDates?.orderDate??suggested.orderDate,true)+dates('deliveryDate','Fecha de entrega (opcional)',savedDates?.deliveryDate??suggested.deliveryDate)+dates('reminderDate','Fecha del recordatorio (opcional)',savedDates?.reminderDate??suggested.reminderDate)+'</div>'+
 '<p class="helper compra-time">Los avisos se envían a las 11:30, hora peninsular.</p>'+
 '<div class="compra-products-head"><h3>Productos</h3><div class="compra-actions"><button class="click" type="button" data-shop="usual" '+(last?'':'disabled title="Todavía no hay una compra registrada"')+'>Cargar compra usual</button>'+
 '<button class="click" type="button" data-shop="add">Añadir producto</button><button class="click" type="button" data-shop="clear">Empezar de cero</button>'+legacyItems+'</div></div>'+
 '<div id="compra-products">'+(draft?.items||existing?.items||[]).filter(x=>x&&typeof x==='object').map(x=>purchaseRow({...x,id:x.id||crypto.randomUUID()})).join('')+'</div>'+
 '<p id="compra-products-empty" class="helper">Añade un producto o recupera los de tu última compra.</p>'+
 (hasReceipt?'<aside class="compra-receipt"><span>Total estimado del pedido</span><strong>'+eur.format(existing.totalCents/100)+'</strong>'+(existing.feesCents?'<small>Incluye '+eur.format(existing.feesCents/100)+' de preparación o envío.</small>':'')+'</aside>':'')+
 '<p id="compra-form-error" class="compra-form-error" role="alert" hidden></p></div>'+
 '<footer class="compra-modal-foot"><div class="compra-total"><span>Subtotal estimado de productos</span><output id="compra-total"></output></div><button class="click primary">Guardar compra</button></footer></form>';
 d.addEventListener('close',()=>{
  productObserver?.disconnect();editorDraft=null;
  if(activeView!=='compra')return;
  const returnFocus=document.activeElement===opener||document.activeElement===document.body;
  render();
  if(returnFocus&&openerAction){
   const controls=[...document.querySelectorAll('#content [data-shop]')];
   (controls.find(control=>control.dataset.shop===openerAction&&control.dataset.id===openerId)||
    controls.find(control=>control.dataset.shop==='new'))?.focus({preventScroll:true});
  }
 },{once:true});
 d.oncancel=e=>{e.preventDefault();if(!compraSaving&&!document.querySelector('#compra-catalog-dialog[open]'))closeShopDialog(d);};
 const editor=d.querySelector('#compra-order');
 let previousLead=purchaseLeadDates(savedDates?.coverStart||start);
 editor.elements.orderDate.addEventListener('change',()=>moveReminderWithOrderDate(editor));
 editor.elements.coverStart.addEventListener('change',()=>{
  const value=editor.elements.coverStart.value;if(!value)return;
  const nextLead=purchaseLeadDates(value);
  for(const key of ['orderDate','deliveryDate','reminderDate']){
   const field=editor.elements[key];
   if(field.value===previousLead[key])field.value=nextLead[key];
  }
  previousLead=nextLead;totals();rememberPurchaseDraft(editor);
 });
 animateShopDisclosure(d.querySelector('.compra-period'));
 d.showModal();animateShopDialog(d);totals();prepareProductImages(d);
}
function collected(el){
 const name=el.elements.producto.value.trim();
 const original=el.dataset.sourceName;
 const fromSource=original==null||purchaseLabelPart(name)===purchaseLabelPart(original);
 let inventory=null;
 if(fromSource)try{inventory=JSON.parse(el.dataset.inventory||'null')}catch{}
 return {id:el.dataset.item,name,pack:el.elements.formato.value.trim(),qty:Number(el.elements.cantidad.value),
  cents:cents(el.elements.precio.value),...(fromSource&&el.dataset.productId?{productId:el.dataset.productId}:{}),...(fromSource&&el.dataset.category?{category:el.dataset.category}:{}),...(fromSource&&el.dataset.image?{imageUrl:el.dataset.image}:{}),...(inventory?{inventory}:{})};
}

/* The top-level browser dialog stacks natively over the still-live editor.
   Closing it never calls render() or reconstructs the draft. */
let catalogSession=null;
function catalogScrollPositions(planner){
 return [planner,planner?.querySelector('.compra-modal-body')].filter(Boolean).map(el=>[el,el.scrollTop]);
}
function restoreCatalogScroll(scrolls){
 for(const [el,top] of scrolls)if(el.isConnected)el.scrollTop=Math.min(top,Math.max(0,el.scrollHeight-el.clientHeight));
}
const catalogSearchKey=value=>purchaseLabelPart(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function renderCatalogProducts(search=''){
 if(!catalogSession)return;
 const {dialog,entries,categories,categoryIndex}=catalogSession,list=dialog.querySelector('#compra-catalog-grid');
 for(const thumb of list.querySelectorAll('.compra-thumb'))productObserver?.unobserve(thumb);
 const query=catalogSearchKey(search);
 const category=categories[categoryIndex];
 const indexes=entries.map((entry,i)=>[entry,i]).filter(([entry])=>(category===null||(entry.product.category||'')===category)&&
  catalogSearchKey(entry.product.name+' '+entry.product.pack).includes(query));
 list.innerHTML=indexes.map(([entry,i])=>{
  const p=entry.product,price=p.cents===null?'Sin precio registrado':eur.format(p.cents/100);
  const image=esc(p.imageUrl);
  const photo='<div class="compra-thumb compra-catalog-photo">'+bag+(image?'<img data-mercadona-image="'+image+'" alt="" hidden>':'')+'</div>';
  return '<article class="compra-catalog-card">'+photo+'<div class="compra-catalog-copy"><h3>'+esc(p.name)+'</h3>'+
   (p.pack?'<p>'+esc(p.pack)+'</p>':'')+'<div class="compra-catalog-price"><strong>'+esc(price)+'</strong>'+
   (entry.priceDate?'<small>Por formato · registrado el '+day(entry.priceDate)+'</small>':'')+'</div></div>'+
   '<button type="button" class="click primary" data-shop="catalog-add" data-index="'+i+'" aria-label="Añadir '+esc(p.name)+'">Añadir</button></article>';
 }).join('')||'<p class="compra-catalog-empty">'+(entries.length?'No hay coincidencias.':'Todavía no hay productos en tus compras guardadas.')+'</p>';
 prepareProductImages(list);
}

function chooseCatalogCategory(index,focus=false){
 if(!catalogSession||!Number.isInteger(index)||index<0||index>=catalogSession.categories.length)return;
 const {dialog}=catalogSession,previous=catalogSession.categoryIndex;catalogSession.categoryIndex=index;
 for(const tab of dialog.querySelectorAll('[data-shop="catalog-category"]')){
  const active=Number(tab.dataset.index)===index;tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
  if(active&&focus)tab.focus({preventScroll:true});
 }
 dialog.querySelector('#compra-catalog-grid').setAttribute('aria-labelledby','compra-catalog-tab-'+index);
 renderCatalogProducts(dialog.querySelector('#compra-catalog-search')?.value||'');
 if(index!==previous){
  const cards=[...dialog.querySelectorAll('.compra-catalog-card')].slice(0,5);
  for(const [i,card] of cards.entries())dinoSlide(card,'catalog-card',index>previous?10:-10,4,{duration:215,delay:i*19,fill:'backwards'});
  if(!cards.length)dinoSlide(dialog.querySelector('.compra-catalog-empty'),'catalog-card',0,4);
 }
}
function openPurchaseCatalog(opener){
 const dialog=document.querySelector('#compra-catalog-dialog'),planner=document.querySelector('#compra-dialog[open]');
 if(!dialog||!planner||dialog.open)return;
 const form=planner.querySelector('#compra-order'),entries=purchaseCatalog(currentShop().orders,currentShop().catalogCategories);
 if(!form)return;
 const before=planner.getBoundingClientRect();
 dialog.style.setProperty('--compra-plan-width',Math.floor(before.width)+'px');
 dialog.style.setProperty('--compra-plan-height',Math.floor(before.height)+'px');
 const group=new Set(entries.map(entry=>entry.product.category||''));
 const categories=[null,...[...group].filter(Boolean).sort((a,b)=>a.localeCompare(b,'es')),...(group.has('')?['']:[])];
 const session={dialog,form,opener,entries,categories,categoryIndex:0,scrolls:catalogScrollPositions(planner)};
 const tabs='<div class="compra-catalog-tabs" role="tablist" aria-label="Categorías de productos">'+categories.map((category,i)=>
  '<button type="button" role="tab" id="compra-catalog-tab-'+i+'" data-shop="catalog-category" data-index="'+i+'" aria-controls="compra-catalog-grid" aria-selected="'+(i===0)+'" tabindex="'+(i===0?'0':'-1')+'">'+esc(category===null?'Todos':(category||'Sin clasificar'))+'</button>').join('')+'</div>';
 catalogSession=session;
 dialog.innerHTML='<header class="compra-modal-head"><div><h2 id="compra-catalog-title">Añadir producto</h2></div>'+
  '<button class="compra-close" type="button" data-shop="catalog-close" aria-label="Cerrar catálogo" autofocus>×</button></header>'+
  '<div class="compra-catalog-body"><p class="helper compra-catalog-note">Los precios son los últimos registrados, no los precios actuales de la tienda.</p>'+
  (entries.length?'<label class="compra-catalog-search">Buscar producto<input id="compra-catalog-search" type="search" placeholder="Nombre o formato" autocomplete="off"></label>':'')+
  (entries.length?tabs:'')+'<p class="compra-catalog-feedback" role="status" aria-live="polite"></p><div class="compra-catalog-grid" id="compra-catalog-grid"'+(entries.length?' role="tabpanel" aria-labelledby="compra-catalog-tab-0"':'')+'></div>'+
  '<details class="compra-catalog-manual"'+(entries.length?'':' open')+'><summary>Añadir un producto nuevo manualmente</summary>'+
  '<form id="compra-catalog-manual"><label>Nombre<input name="nombre" type="text" maxlength="100" required></label>'+
  '<label>Formato (opcional)<input name="formato" type="text" maxlength="60" placeholder="Pack, botella…"></label>'+
  '<label>Precio estimado (€)<input name="precio" type="number" min="0" max="1000" step="0.01"></label>'+
  '<button class="click" type="submit">Añadir a la lista</button></form></details></div>';
 dialog.addEventListener('close',()=>{
  if(catalogSession!==session)return;
  for(const el of dialog.querySelectorAll('.compra-thumb'))productObserver?.unobserve(el);
  catalogSession=null;
  if(planner.open&&opener.isConnected){opener.focus({preventScroll:true});restoreCatalogScroll(session.scrolls);}
 },{once:true});
 dialog.querySelector('[role="tablist"]')?.addEventListener('keydown',ev=>{
  const index=Number(ev.target.dataset?.index);if(!Number.isInteger(index))return;
  const n=categories.length;
  const next={ArrowLeft:(index+n-1)%n,ArrowRight:(index+1)%n,Home:0,End:n-1}[ev.key];
  if(next===undefined)return;ev.preventDefault();chooseCatalogCategory(next,true);
 });
 // Populate after opening so the photo observer observes the top layer.
 dialog.oncancel=e=>{e.preventDefault();closeShopDialog(dialog);};
 animateShopDisclosure(dialog.querySelector('.compra-catalog-manual'));
 dialog.showModal();animateShopDialog(dialog);renderCatalogProducts();
}
function catalogFeedback(text){
 const feedback=catalogSession?.dialog.querySelector('.compra-catalog-feedback');
 if(feedback){feedback.textContent=text;dinoSlide(feedback,'shop-feedback',0,4,{duration:180});}
}
function addCatalogSelection(entry){
 const session=catalogSession;if(!session?.form.isConnected||!entry?.product?.name)return false;
 const list=session.form.querySelector('#compra-products');
 const rows=[...list.querySelectorAll('.compra-item')],cur=rows.map(collected);
 const found=findPurchaseCatalogDraftIndex(cur,entry,session.entries.includes(entry)?session.entries:[...session.entries,entry]);
 if(found>=0){
  const qty=rows[found].elements.cantidad;
  const previous=Number.isInteger(Number(qty.value))?Math.max(0,Number(qty.value)):0;
  if(previous>=999){catalogFeedback('No puedes superar 999 unidades por producto.');return false;}
  qty.value=previous+1;
  catalogFeedback(entry.product.name+' · '+qty.value+' en tu lista.');
 }else{
  if(rows.length>=100){catalogFeedback('La lista admite hasta 100 productos.');return false;}
  list.insertAdjacentHTML('beforeend',purchaseRow({...entry.product,id:crypto.randomUUID(),qty:1}));
  const thumb=list.lastElementChild.querySelector('.compra-thumb');
  if(thumb)hydrateProductImage(thumb);
  catalogFeedback(entry.product.name+' · 1 en tu lista.');
 }
 totals();rememberPurchaseDraft(session.form);restoreCatalogScroll(session.scrolls);
 return true;
}
function addManualCatalogProduct(form){
 const name=form.elements.nombre.value.trim(),pack=form.elements.formato.value.trim(),price=cents(form.elements.precio.value);
 if(!name){catalogFeedback('Indica el nombre del producto antes de añadirlo.');form.elements.nombre.focus();return;}
 const known=catalogSession?.entries||[];
 const same=known.filter(entry=>purchaseLabelPart(entry.product.name)===purchaseLabelPart(name)&&purchaseLabelPart(entry.product.pack)===purchaseLabelPart(pack));
 // An explicit manual price stays explicit; do not silently substitute a
 // saved product or merge an ambiguous variant.
 const entry=same.length===1&&same[0].product.cents===price?same[0]:{product:{name,pack,cents:price},labels:[JSON.stringify([purchaseLabelPart(name),purchaseLabelPart(pack)])]};
 if(addCatalogSelection(entry))form.reset();
}

function totals(){
 const form=document.querySelector('#compra-order');if(!form)return;
 const rows=[...form.querySelectorAll('.compra-item')];
 const estimate=purchaseEstimate(rows.map(collected));
 form.querySelector('#compra-products-empty').hidden=rows.length>0;
 form.querySelector('#compra-total').textContent=priceText(estimate);
 form.querySelector('#compra-period-label').textContent=day(form.elements.coverStart.value)+' – '+day(form.elements.coverEnd.value);
 for(const el of rows){const x=collected(el);el.querySelector('output').textContent=x.cents===null?'Sin precio':eur.format((x.cents*x.qty)/100);}
}
function formError(form,text){
 const help=form.querySelector('#compra-form-error');help.hidden=!text;help.textContent=text;
}
function replaceProducts(list){
 const area=document.querySelector('#compra-products');if(!area)return;
 if(area.children.length&&!confirm('¿Sustituir los productos de esta compra?'))return;
 area.innerHTML=list.slice(0,100).map(x=>purchaseRow({...x,id:crypto.randomUUID()})).join('');
 totals();prepareProductImages(area);
 rememberPurchaseDraft(area.closest('form'));
 area.querySelector('input:not([type=hidden])')?.focus();
}
async function saveUpdate(patch,msg){
 if(!state||!account)return;
 state.shoppingPlan={...currentShop(),...patch};changed();
 toast(await persistNow()?msg:'No se pudo guardar en tu cuenta. Revisa el estado de sincronización.');
}


function journal(){
 const owner=account?.id;if(!owner)return null;
 try{return makeCompraJournal(localStorage,owner);}catch{return null;}
}
function journalEntries(){try{return journal()?.entries()||[];}catch{return [];}}
function draftMarker(draft){return draft?JSON.stringify([draft.dates,draft.items]):'';}
function stageCompraOperation(item,expected,message,keepDraft){
 const box=journal();if(!box)return {error:'El navegador no permite conservar cambios pendientes. El editor sigue abierto.'};
 try{
  const prior=box.entries().filter(o=>o.item.id===item.id);
  const existing=prior.find(o=>JSON.stringify(o.item)===JSON.stringify(item)&&JSON.stringify(o.expected)===JSON.stringify(expected));
  if(existing)return {box,op:existing};
  if(prior.length)return {error:'Ya hay cambios pendientes en esta compra. Revisa primero esa versión para no perder ninguno.'};
  const op=box.put({id:crypto.randomUUID(),item,expected,at:Date.now(),message,draft:keepDraft?draftMarker(readPurchaseDraft()):''});
  return {box,op};
 }catch{return {error:'El navegador no pudo conservar esta compra. El editor y sus datos siguen abiertos.'};}
}
async function applyJournalEntry(box,op){
 if(navigator.onLine===false)return {kind:'offline'};
 let result;
 try{result=await persistCompraMutation(document=>applyPurchaseOrderChange(document,op.item,op.expected,globalThis.syncDinoCompraInventory));}
 catch{result={kind:'offline'};}
 try{
  if(result.kind==='ok'||result.kind==='committed-with-local-edits')box.clear(op.id);
  else if(result.kind==='changed'||result.kind==='invalid')box.put({...op,blocked:true});
 }catch{/* Save acknowledgement is separate from cleanup; operation remains idempotent. */}
 return result;
}
let outboxTimer=null,outboxDelay=8000,outboxRunning=false;
function scheduleCompraReplay(){
 if(outboxTimer||!account||navigator.onLine===false)return;
 const owner=account.id;
 outboxTimer=setTimeout(()=>{
  outboxTimer=null;if(account?.id===owner)void resumeCompraOutbox();
 },outboxDelay);
 outboxDelay=Math.min(120000,outboxDelay*2);
}
async function resumeCompraOutbox(includeBlocked=false){
 if(outboxRunning||compraSaving||!state||!account||navigator.onLine===false)return;
 const owner=account.id,box=journal();if(!box)return;
 outboxRunning=true;
 let needsRetry=false,redraw=false;
 try{
  const list=journalEntries().filter(op=>includeBlocked||!op.blocked);
  for(const op of list){
   if(account?.id!==owner||compraSaving)break;
   const result=await applyJournalEntry(box,op);
   if(account?.id!==owner)return;
   redraw=true;
   if(result.kind==='ok'||result.kind==='committed-with-local-edits'){
    outboxDelay=8000;
    const draft=readPurchaseDraft();
    if(draft?.id===op.item.id&&op.draft&&draftMarker(draft)===op.draft)forgetPurchaseDraft(draft.id);
    if(activeView==='compra')toast('Compra sincronizada'+(result.kind==='committed-with-local-edits'?'. Hay otros cambios locales pendientes.':'.'));
   }else if(['offline','busy','retries'].includes(result.kind)){
    needsRetry=true;break;
   }else if(result.kind==='changed'&&activeView==='compra')toast('Otra sesión cambió una compra pendiente. No se ha sobrescrito.');
  }
 }finally{
  outboxRunning=false;
  if(needsRetry&&account?.id===owner)scheduleCompraReplay();
  if(redraw&&account?.id===owner&&activeView==='compra')render();
 }
}
globalThis.resumeDinoCompraSync=()=>{void resumeCompraOutbox();};
window.addEventListener('online',()=>{outboxDelay=8000;void resumeCompraOutbox();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void resumeCompraOutbox();});
window.addEventListener('storage',e=>{
 if(account?.id&&e.key?.startsWith('dinofit-compra-outbox-v1:'+account.id+':'))void resumeCompraOutbox();
});

async function saveOrder(item,expected,msg,form=null){
 if(!state||!account||compraSaving)return;
 const owner=account.id;
 if(form)rememberPurchaseDraft(form);
 const staged=stageCompraOperation(item,expected,msg,!!form);
 if(staged.error){if(form)formError(form,staged.error);else toast(staged.error);return;}
 compraSaving=true;
 if(form){formError(form,'');form.inert=true;form.setAttribute('aria-busy','true');}
 let result;
 try{result=await applyJournalEntry(staged.box,staged.op);}
 catch{result={kind:'offline'};}
 finally{compraSaving=false;if(form){form.inert=false;form.removeAttribute('aria-busy');}}
 if(account?.id!==owner)return;
 if(result.kind==='ok'||result.kind==='committed-with-local-edits'){
  forgetPurchaseDraft(item.id);
  const dialog=document.querySelector('#compra-dialog');
  if(form&&dialog?.open)closeShopDialog(dialog);
  const stock=result.detail;
  if(stock&&item.inventoryReceived&&stock.skipped&&stock.linked)msg+=' Los demás productos no estaban vinculados.';
  if(stock&&item.inventoryReceived&&!stock.linked)msg='Recepción guardada. No se añadieron existencias: no hay productos vinculados a Despensa.';
  if(result.kind==='committed-with-local-edits')msg+=' Hay otros cambios locales que siguen sin sincronizarse.';
  if(activeView==='compra')render();
  toast(msg);
  return;
 }
 const messages={
  changed:'Otra sesión cambió esta compra. No se ha sobrescrito. Puedes cerrar el editor y descartar este cambio pendiente para abrir la versión guardada.',
  local:'Hay otros cambios de esta pestaña sin sincronizar. La compra no se ha escrito y el borrador sigue guardado.',
  session:'Vuelve a entrar en tu cuenta para guardar la compra.',
  retries:'La cuenta está cambiando en otra sesión. El cambio queda pendiente y se reintentará automáticamente.',
  busy:'Hay un guardado en curso. Vuelve a intentarlo en un momento.',
  offline:'Sin confirmación del servidor. La compra queda pendiente y se guardará al recuperar la conexión.',
  invalid:'No se pudo guardar la compra. Revisa los datos.'
 };
 if(['offline','busy','retries'].includes(result.kind))scheduleCompraReplay();
 const problem=result.message||messages[result.kind]||messages.offline;
 if(form&&form.isConnected)formError(form,problem);else toast(problem);
}
document.addEventListener('input',e=>{
 if(e.target.id==='compra-catalog-search'){renderCatalogProducts(e.target.value);return;}
 const form=e.target.closest('#compra-order');if(form){totals();rememberPurchaseDraft(form);}
});
document.addEventListener('error',e=>{if(e.target.matches?.('.compra-thumb img'))e.target.hidden=true},true);
document.addEventListener('submit',e=>{
 const form=e.target;
 if(!form.matches('#compra-order,#compra-plan,.compra-override,#compra-catalog-manual'))return;
 e.preventDefault();e.stopImmediatePropagation();
 if(form.closest('[data-dino-shop-closing]'))return;
 if(form.id==='compra-catalog-manual'){addManualCatalogProduct(form);return;}
 const data=Object.fromEntries(new FormData(form));
 if(form.id==='compra-order'){
  if(compraSaving||!editorDraft||editorDraft.id!==form.dataset.id)return;
  const previous=editorDraft.expected;
  const items=[...form.querySelectorAll('.compra-item')].map(row=>{
   const item=collected(row),old=previous?.items.find(x=>x.id===item.id);
   if(old&&old.name!==item.name){delete item.inventory;delete item.imageUrl;delete item.productId;delete item.category;}
   if(!item.inventory)item.inventory=globalThis.suggestDinoCompraInventory?.(item)||undefined;
   return item;
  });
  if(!items.length){formError(form,'Añade al menos un producto.');return;}
  if(data.coverEnd<data.coverStart){formError(form,'El último día no puede ser anterior al inicio.');form.querySelector('.compra-period').open=true;return;}
  if(data.deliveryDate&&data.deliveryDate<data.orderDate){formError(form,'La entrega no puede ser anterior al pedido.');return;}
  if(!previous?.purchased&&data.reminderDate&&data.reminderDate!==previous?.reminderDate&&madridTime(data.reminderDate,PURCHASE_REMINDER_TIME)<=Date.now()){
   formError(form,'Elige una fecha cuyo aviso de las 11:30 todavía no haya pasado.');return;
  }
  const two=x=>x.map(z=>[z.name,z.pack,z.qty,z.cents]);
  const same=previous&&JSON.stringify(two(previous.items))===JSON.stringify(two(items));
  const item=cleanPurchaseOrder({...previous,...data,coverEnd:addShopDays(data.coverEnd,1),id:editorDraft.id,items,deliveryDate:data.deliveryDate||null,reminderDate:data.reminderDate||null,
   totalCents:same?previous.totalCents:undefined,feesCents:same?previous.feesCents:undefined});
  if(!item){formError(form,'Revisa el nombre, las cantidades, los precios y las fechas.');return;}
  void saveOrder(item,previous,item.reminderDate&&!item.purchased?'Compra guardada con aviso a las 11:30.':'Compra guardada.',form);
  return;
 }
 if(form.id==='compra-plan'){
  const old=currentShop().plan;
  const preserve=old?.coverStart===data.coverStart&&Number(old.cadence)===Number(data.cadence);
  if(!preserve&&Object.keys(old?.changes||{}).length&&!confirm('Al cambiar el inicio o la frecuencia se quitarán los ajustes puntuales anteriores. ¿Continuar?'))return;
  const plan=cleanShopPlan({...data,enabled:data.enabled==='on',changes:preserve?old.changes:{}});
  if(!plan){toast('Revisa las fechas y la frecuencia: no debe haber solapes.');return}
  void saveUpdate({plan},'Calendario guardado');return;
 }
 const plan=cleanShopPlan(currentShop().plan),key=form.dataset.cover;
 if(!plan||!shopUpcoming(plan).some(x=>x.start===key))return;
 const override={order:data.order,delivery:data.delivery,remind:data.remind,skip:data.skip==='on'};
 const next=cleanShopPlan({...plan,changes:{...plan.changes,[key]:override}});
 if(!next?.changes[key]||next.changes[key].remind!==data.remind){toast('Revisa las fechas: aviso antes del pedido y pedido antes de la entrega.');return}
 void saveUpdate({plan:next},'Ajuste puntual guardado');
},true);

function keyBytes(string){return Uint8Array.from(atob(string.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(string.length/4)*4,'=')),c=>c.charCodeAt(0))}
async function pushApi(action,body){
 const {data}=await db.auth.getSession();
 const token=data.session?.access_token;
 if(!token)throw Error('Entra en tu cuenta para gestionar avisos.');
 const r=await fetch(SUPABASE_URL+'/functions/v1/dinofit-push/'+action,{method:'POST',headers:{'Content-Type':'application/json',apikey:SUPABASE_KEY,Authorization:'Bearer '+token},body:JSON.stringify(body)});
 const result=await r.json().catch(()=>null);
 if(!r.ok||!result?.ok)throw Error(result?.message||'No se pudo conectar con el servicio de avisos.');
 return result;
}
let pushBusy=false,readyDevice=null,deviceLoading=null;
function preparePushDevice(){
 if(!('serviceWorker'in navigator)||!('Notification'in window)||!('PushManager'in window))return Promise.resolve(null);
 if(!deviceLoading){const owner=account?.id;deviceLoading=(async()=>{
  await navigator.serviceWorker.register('/dinofit/app-pantry.js?compra-worker=1',{scope:'/dinofit/'});
  const registration=await navigator.serviceWorker.ready;
  const {publicKey}=await pushApi('key',{});
  if(owner!==account?.id)return null;
  const subscription=await registration.pushManager.getSubscription();
  if(subscription&&Notification.permission==='granted'){
   const result=await pushApi('status',{endpoint:subscription.endpoint}).catch(()=>null);
   if(owner===account?.id)setDeviceActive(result?.active===true);
  }
  return owner===account?.id?(readyDevice={registration,applicationServerKey:keyBytes(publicKey)}):null;
 })().catch(e=>{if(owner===account?.id)deviceLoading=null;throw e});}
 return deviceLoading;
}
async function changePush(action){
 if(pushBusy)return;
 if(!('serviceWorker'in navigator)||!('Notification'in window)||!('PushManager'in window)){reportPush('Este navegador no permite avisos aquí. En iPhone, abre DinoFit desde la pantalla de inicio.');return}
 pushBusy=true;
 try{
  if(action==='subscribe'&&await Notification.requestPermission()!=='granted')throw Error('Los avisos no tienen permiso. Revisa los ajustes de notificaciones del dispositivo.');
  reportPush('Comprobando notificaciones…');
  if(!readyDevice){await preparePushDevice();if(action==='subscribe'){reportPush('Toca otra vez Activar notificaciones para vincular este dispositivo.');return}}
  if(!readyDevice)throw Error('No se pudo preparar este dispositivo.');
  const {registration,applicationServerKey}=readyDevice;
  let sub=await registration.pushManager.getSubscription();
  if(action==='subscribe'){
   if(!sub){
    sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
   }
   await pushApi('subscribe',{subscription:sub.toJSON()});
   setDeviceActive(true);
   reportPush('Avisos activados en este dispositivo. Ya puedes enviar una prueba.');
  }else if(action==='test'){
   if(!sub)throw Error('Activa primero los avisos en este dispositivo.');
   await pushApi('test',{endpoint:sub.endpoint});
   reportPush('Prueba enviada al servicio de notificaciones. Comprueba si te llega.');
  }else{
   if(sub){await pushApi('unsubscribe',{endpoint:sub.endpoint});await sub.unsubscribe();}
   setDeviceActive(false);
   reportPush('Avisos desactivados en este dispositivo.');
  }
 }catch(error){reportPush(error.message||'No se pudieron configurar los avisos.')}
 finally{pushBusy=false}
}


const imageCache=new Map(),imageQueue=[];
let imageInflight=0;
function drainProductImages(){
 while(imageInflight<4&&imageQueue.length){
  const {url,resolve}=imageQueue.shift();imageInflight++;
  void pushApi('image',{url}).then(r=>resolve(
   typeof r.image==='string'&&r.image.length<350000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(r.image)?r.image:null
  ),()=>resolve(null)).finally(()=>{imageInflight--;drainProductImages()});
 }
}
function productImage(url){
 if(!imageCache.has(url)){
  imageCache.set(url,new Promise(resolve=>{imageQueue.push({url,resolve});drainProductImages()}));
  if(imageCache.size>96)imageCache.delete(imageCache.keys().next().value);
 }
 const promise=imageCache.get(url);
 return promise.then(src=>{if(!src&&imageCache.get(url)===promise)imageCache.delete(url);return src});
}
function hydrateProductImage(thumb){
 const img=thumb.querySelector('img[data-mercadona-image]');if(!img)return;
 const url=img.dataset.mercadonaImage;
 if(!url)return;delete img.dataset.mercadonaImage;
 void productImage(url).then(src=>{if(src&&img.isConnected){img.addEventListener('load',()=>{img.hidden=false},{once:true});img.src=src}});
}
let productObserver;
function prepareProductImages(root){
 const thumbs=root.querySelectorAll('.compra-thumb:has(img[data-mercadona-image])');
 if(typeof IntersectionObserver==='undefined'){for(const el of thumbs)hydrateProductImage(el);return;}
 if(!productObserver)productObserver=new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){productObserver.unobserve(entry.target);hydrateProductImage(entry.target)}
 },{rootMargin:'120px'});
 for(const el of thumbs)productObserver.observe(el);
}

function setDeviceActive(value){
 deviceActive=value;
 const button=document.querySelector('#compra-push-control'),options=document.querySelector('#compra-push-options');
 if(button){button.disabled=value;button.innerHTML=promptStatus();}
 if(options)options.hidden=!value;
}
function removePurchaseProduct(button){
 const row=button.closest('.compra-item');if(!row)return;
 const dialog=row.closest('.compra-dialog');
 const scrolls=[dialog,dialog?.querySelector('.compra-modal-body')].filter(Boolean).map(el=>[el,el.scrollTop]);
 const nearest=row.nextElementSibling||row.previousElementSibling;
 const focus=nearest?.querySelector('[data-shop="remove"]')||dialog?.querySelector('[data-shop="add"]');
 row.remove();totals();
 focus?.focus({preventScroll:true});
 for(const [el,top] of scrolls)el.scrollTop=Math.min(top,Math.max(0,el.scrollHeight-el.clientHeight));
}
function reportPush(msg){pushStatus=msg;const el=document.querySelector('#compra-push-status');if(el)el.textContent=msg}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-shop]');if(!button)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(button.closest('[data-dino-shop-closing]'))return;
 const a=button.dataset.shop;
 if(a==='retry-outbox'){outboxDelay=8000;void resumeCompraOutbox(true);}
 else if(a==='discard-blocked'){
  const box=journal(),op=journalEntries().find(entry=>entry.id===button.dataset.id&&entry.blocked);
  if(!box||!op||!confirm('¿Descartar este cambio rechazado y su borrador? La compra guardada no se modificará.'))return;
  try{box.clear(op.id);forgetPurchaseDraft(op.item.id);render();}catch{toast('No se pudo retirar este cambio del dispositivo.');}
 }
 else if(a==='continue-draft'){const draft=readPurchaseDraft();if(draft?.id)viewOrder(draft.expected,draft);}
 else if(a==='discard-draft'){const draft=readPurchaseDraft();if(draft&&confirm('¿Descartar este borrador?')){forgetPurchaseDraft(draft.id);render();}}
 else if(a==='new'){if(readPurchaseDraft()&&!confirm('Hay un borrador sin guardar. ¿Quieres descartarlo y empezar otra compra?'))return;const draft=readPurchaseDraft();if(draft)forgetPurchaseDraft(draft.id);viewOrder();}
 else if(a==='close'){if(!compraSaving)closeShopDialog(button.closest('dialog'));}
 else if(a==='edit'){
  const existing=orders().find(o=>o.id===button.dataset.id),draft=readPurchaseDraft();if(!existing)return;
  if(draft?.id===existing.id){viewOrder(draft.expected,draft);return;}
  if(draft&&!confirm('Hay otro borrador sin guardar. ¿Quieres descartarlo antes de abrir esta compra?'))return;
  if(draft)forgetPurchaseDraft(draft.id);viewOrder(existing);
 }
 else if(a==='toggle'||a==='receive'){
  const previous=orders().find(o=>o.id===button.dataset.id);if(!previous)return;
  if(a==='receive'&&previous.deliveryDate>shopLocalDate()){toast('Aún no ha llegado la fecha de entrega. Confirma la entrada cuando recibas el pedido.');return;}
  const purchased=a==='receive'||!previous.purchased;
  const received=purchased&&(a==='receive'||!previous.deliveryDate);
  const item=cleanPurchaseOrder({...previous,purchased,inventoryReceived:received,inventoryReceivedAt:received?new Date().toISOString():null,
   reminderDate:!purchased&&previous.reminderDate&&madridTime(previous.reminderDate,PURCHASE_REMINDER_TIME)<=Date.now()?null:previous.reminderDate,
   items:previous.items.map(x=>({...x,id:x.id||crypto.randomUUID(),inventory:x.inventory||globalThis.suggestDinoCompraInventory?.(x)||undefined}))});
  if(item)void saveOrder(item,previous,received?'Recepción guardada. Los productos reconocidos se han añadido a Despensa.':purchased?'Compra marcada como comprada.':'Compra marcada como pendiente.');
 }else if(a==='add')openPurchaseCatalog(button);
 else if(a==='catalog-close')closeShopDialog(catalogSession?.dialog);
 else if(a==='catalog-category')chooseCatalogCategory(Number(button.dataset.index));
 else if(a==='catalog-add'){
  const i=Number(button.dataset.index);if(Number.isInteger(i)&&i>=0)addCatalogSelection(catalogSession?.entries[i]);
 }else if(a==='remove'){
  removePurchaseProduct(button);
 }else if(a==='usual'){const latest=usualPurchase(currentShop().orders);if(latest)replaceProducts(latest.items)}
 else if(a==='previous-list')replaceProducts(currentShop().items||[]);
 else if(a==='clear')replaceProducts([]);
 else if(a==='sample')void saveUpdate({plan:sample},'Ejemplo guardado sin avisos activados');
 else if(a==='reset'){
  const plan=cleanShopPlan(currentShop().plan);if(plan){delete plan.changes[button.dataset.cover];void saveUpdate({plan},'Fechas habituales restauradas')}
 }else void changePush(a);
},true);
window.addEventListener('hashchange',()=>{if(location.hash==='#compra'&&state&&account){activeView='compra';render()}});
if(typeof activeView!=='undefined'&&activeView==='compra')render();

})();}



function dinoRadialMenu(){
 return '<div class="df-radial-demo df-radial-live"'+(diaryDetails?' inert aria-hidden="true"':'')+' role="group" aria-label="Qué has comido"><div class="df-radial" data-radial-stage data-level="closed"><div class="df-radial-halo" aria-hidden="true"><i></i><i></i><i></i></div><div data-radial-options></div><button type="button" class="df-radial-center" data-radial-click="root" aria-label="Añadir alimento" aria-expanded="false">+</button></div><div class="dino-sr-only" role="status" data-radial-result></div></div>';
}
const dinoRadialLabels={root:'Categorías',drink:'Bebida',dessert:'Postre y lácteos',fruit:'Fruta',tupper:'Táper',plain:'Solo proteína',mixed:'Proteína y verdura',other:'Otros táperes'};
const dinoRadialIcons={drink:'🥛',dessert:'🍮',fruit:'🌿',tupper:'🍱',plain:'🍗',mixed:'🥦',other:'🍱'};
const dinoRadialTint={drink:'#8acfff',dessert:'#d7a4ff',fruit:'#a7e790',tupper:'#ffc38b',plain:'#ffc38b',mixed:'#a7e790',other:'#ffc38b'};
function dinoRadialTupperType(choice,tuppers){
 const t=tuppers.get(choice.tupperId);
 const groups=choice.parts.map(([id])=>pantryGroup(food(id)));
 if(groups.includes('veg')||choice.parts.some(([id])=>id==='corn'||id==='sweetcorn'))return 'mixed';
 const recipe=RECIPES.find(r=>r.id===t?.recipeId);
 if(recipe?.group==='mixed')return 'mixed';
 if(recipe?.group==='plain'||groups.includes('proteins')&&choice.parts.every(([id],i)=>groups[i]==='proteins'||id==='oil'))return 'plain';
 return 'other';
}
function dinoRadialInventory(date){
 const groups=Object.fromEntries(pantry2QuickGroups(date).map(g=>[g.id,g.choices]));
 const actual=new Map(pantry2DiaryTuppers(date).map(t=>[t.id,t]));
 const menu={drink:groups.drinks||[],dessert:groups.treats||[],fruit:groups.fruit||[],plain:[],mixed:[],other:[]};
 for(const choice of groups.tuppers||[])menu[dinoRadialTupperType(choice,actual)].push(choice);
 return menu;
}
function dinoRadialGajo(i,n){
 const a=-90+i*360/n, half=180/n, p=(r,t)=>[130+r*Math.cos(t*Math.PI/180),130+r*Math.sin(t*Math.PI/180)].map(v=>v.toFixed(2)).join(' ');
 if(n===1)return 'M 130 8 A 122 122 0 1 1 130 252 A 122 122 0 1 1 130 8 Z M 130 71 A 59 59 0 1 0 130 189 A 59 59 0 1 0 130 71 Z';
 return 'M '+p(122,a-half)+' A 122 122 0 0 1 '+p(122,a+half)+' L '+p(59,a+half)+' A 59 59 0 0 0 '+p(59,a-half)+' Z';
}
function dinoRadialCategory(key,label=dinoRadialLabels[key],icon=dinoRadialIcons[key],count=''){
 return {key,label,icon,count};
}
function dinoRadialFoodIcon(choice,level){
 const names=choice.parts.map(([id])=>food(id)?.name||id).join(' ');
 const clean=(choice.name+' '+names).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(level==='fruit'){
  const fruits=[[/\b(?:platano|banana)/,'🍌'],[/\bmanzana/,'🍎'],[/\bpera\b/,'🍐'],[/\b(?:naranja|mandarina)/,'🍊'],[/\bfresa/,'🍓'],[/\buva/,'🍇'],[/\bkiwi/,'🥝'],[/\bpina/,'🍍'],[/\bsandia/,'🍉'],[/\bmelon/,'🍈'],[/\bmango/,'🥭'],[/\bmelocoton/,'🍑'],[/\bcereza/,'🍒'],[/\barandano/,'🫐']];
  return fruits.find(([match])=>match.test(clean))?.[1]||dinoRadialIcons.fruit;
 }
 if(level==='drink'){
  if(/\bcafe\b/.test(clean))return '☕';
  if(/\bagua\b/.test(clean))return '💧';
  if(/\b(?:cacaolat|cacao|chocolate)\b/.test(clean))return '🥛';
  if(/\b(?:zumo|jugo)\b/.test(clean))return '🧃';
  if(/\b(?:cola|coca-cola|refresco)\b/.test(clean))return '🥤';
  return choice.emoji||dinoRadialIcons.drink;
 }
 const pictures=foodEmojis({title:choice.name,parts:choice.parts.map(([foodId,qty])=>({foodId,qty}))});
 return choice.emoji||pictures.find(icon=>icon!=='🍽️'&&icon!=='🍽')||dinoRadialIcons[level];
}

function dinoRadialItems(level,page){
 const menu=dinoRadialInventory(selectedDate);
 const types=['plain','mixed','other'].filter(id=>menu[id].length);
 const total=key=>menu[key].reduce((sum,c)=>sum+c.available,0);
 if(level==='root'){
  return [menu.drink.length&&dinoRadialCategory('drink'),menu.dessert.length&&dinoRadialCategory('dessert'),menu.fruit.length&&dinoRadialCategory('fruit',undefined,dinoRadialFoodIcon(menu.fruit[0],'fruit')),types.length&&dinoRadialCategory('tupper',undefined,undefined,types.reduce((sum,key)=>sum+total(key),0)+' disp.')].filter(Boolean);
 }
 if(level==='tupper')return types.map(id=>dinoRadialCategory(id,undefined,undefined,total(id)+' disp.'));
 const choices=(menu[level]||[]).map(choice=>({
  key:'item',label:choice.name,icon:dinoRadialFoodIcon(choice,level),
  count:choice.available?choice.available+' disp.'+(choice.variant?' · '+choice.variant:''):choice.stockLabel||'',
  ref:choice.tupperId||choice.foodId||choice.id
 }));
 if(choices.length<=5)return choices;
 const pages=Math.ceil(choices.length/4), p=page%pages;
 return [...choices.slice(p*4,p*4+4),dinoRadialCategory('more','Más','…',(p+1)+'/'+pages)];
}
function dinoRadialBack(level){
 return ['plain','mixed','other'].includes(level)?'tupper':level==='pour'?'drink':level==='root'?'closed':'root';
}
function dinoRadialPourParts(stage){
 const choice=dinoRadialInventory(selectedDate).drink.find(c=>(c.foodId||c.id)===stage.dataset.pour);
 const f=choice?.parts.length===1?food(choice.parts[0][0]):null;
 return drinkStockUnitsPerMl(f)?{choice,f,part:drinkPart(f,Number(stage.dataset.amount))}:null;
}
function dinoRadialPour(stage){
 const p=dinoRadialPourParts(stage);
 if(!p)return '<p class="df-radial-empty">Ya no queda esta bebida.</p>';
 const ml=Number(stage.dataset.amount), canSave=pantry2HasStock([p.part]);
 const glass='<svg viewBox="0 0 48 64" aria-hidden="true"><path d="M5 8h38l-5 47a5 5 0 0 1-5 4H15a5 5 0 0 1-5-4Z" fill="#263e52" stroke="currentColor"/>'+dinoDrinkLiquidMarkup(ml,'radial')+'<ellipse cx="24" cy="8" rx="19" ry="5" fill="#324c61" stroke="currentColor"/></svg>';
 return '<div class="df-radial-pour"><strong>'+htmlSafe(p.choice.name)+'</strong><div><button type="button" data-radial-click="less" aria-label="Restar 50 ml" aria-disabled="'+(ml<=DRINK_STEP_ML)+'">−</button><button type="button" class="df-radial-glass" data-radial-click="save-pour" aria-label="Registrar '+ml+' ml" aria-disabled="'+!canSave+'">'+glass+'<b>'+ml+' ml</b></button><button type="button" data-radial-click="plus" aria-label="Añadir 50 ml" aria-disabled="'+!pantry2HasStock([drinkPart(p.f,ml+DRINK_STEP_ML)])+'">+</button></div><small>'+htmlSafe(canSave?'Pulsa el vaso para añadir':'Quedan '+Math.floor((pantry2Stock(p.f.id).qty+1e-9)/drinkStockUnitsPerMl(p.f))+' ml')+'</small></div>';
}
function dinoRadialOptions(stage,level){
 if(level==='pour')return dinoRadialPour(stage);
 const rows=dinoRadialItems(level,Number(stage.dataset.page)||0);
 if(!rows.length)return '<p class="df-radial-empty">No hay existencias disponibles.</p>';
 return rows.map(({key,label,icon,count,ref},i)=>{
  const a=(-90+i*360/rows.length)*Math.PI/180;
  const x=(50+34*Math.cos(a)).toFixed(2),y=(50+34*Math.sin(a)).toFixed(2);
  const facet='df-radial-facet-'+i;
  const sheen='<defs><radialGradient id="'+facet+'" cx="'+x+'%" cy="'+y+'%" r="58%"><stop class="df-radial-facet-light"/><stop offset=".56" class="df-radial-facet-mid"/><stop offset="1" class="df-radial-facet-dark"/></radialGradient></defs>';
  return '<button type="button" class="df-radial-option" data-radial-click="'+key+'" data-ref="'+htmlSafe(ref||'')+'" data-icon="'+htmlSafe(icon||'')+'" aria-label="'+htmlSafe([label,count].filter(Boolean).join(', '))+'" style="--i:'+i+';--df-x:'+x+'%;--df-y:'+y+'%;--df-label-width:'+(rows.length>=4?'76px':'90px')+';--df-facet:url(#'+facet+');--df-gajo:'+(dinoRadialTint[key]||dinoRadialTint[level]||'#98f0bd')+'"><svg viewBox="0 0 260 260" aria-hidden="true">'+sheen+'<path d="'+dinoRadialGajo(i,rows.length)+'"/></svg><span class="df-radial-label"><i aria-hidden="true">'+htmlSafe(icon||'')+'</i><b>'+htmlSafe(label)+'</b>'+(count?'<small>'+htmlSafe(count)+'</small>':'')+'</span></button>';
 }).join('');
}

const dinoRadialReduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const dinoRadialCrossingMs=170;
const dinoRadialMoves=new WeakMap();
function cancelDinoRadialMove(stage){
 const run=dinoRadialMoves.get(stage);if(!run)return;
 dinoRadialMoves.delete(stage);run.animation.cancel();stage.dataset.transition='';stage.querySelector('[data-radial-options]').inert=false;
}
function dismissDinoRadial(card){
 const stage=card.querySelector('[data-radial-stage]'),center=stage.querySelector('.df-radial-center');
 if(stage.dataset.saving||stage.dataset.level==='confirm')return false;
 const run=dinoRadialMoves.get(stage);
 if(run?.key==='closed')return true;
 if(stage.dataset.level==='closed'){
  if(!run)return false;
  const opacity=getComputedStyle(center).opacity,transform=getComputedStyle(center).transform;
  cancelDinoRadialMove(stage);dinoRadialWave(stage,'out');
  dinoAnimate(center,'radial-interrupt',[{opacity,transform},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}],{duration:140});
  return true;
 }
 const restore=card.contains(document.activeElement);
 cancelDinoRadialMove(stage);
 dinoRadialMove(card,'closed','out',undefined,{restoreFocus:restore});
 return true;
}
function dinoRadialWave(stage,direction){
 if(dinoRadialReduce())return;
 const out=direction==='out', rings=stage.querySelectorAll('.df-radial-halo > i');
 rings.forEach((ring,i)=>{
  ring.getAnimations().forEach(a=>a.cancel());
  // The leading ring crosses the choice labels at the same moment they appear.
  const inward=[{transform:'scale(1.13)',opacity:i ? .08 : .36},
   {transform:'scale(.68)',opacity:i ? .26 : .48,offset:.34},{transform:'scale(.24)',opacity:0}];
  const outward=[{transform:'scale(.29)',opacity:i ? .04 : .24},
   {transform:'scale(.68)',opacity:i ? .18 : .36,offset:.34},{transform:'scale(1.11)',opacity:0}];
  ring.animate(out?outward:inward,{duration:500,delay:i*76,easing:'linear'});
 });
}
function dinoRadialSet(card,level,direction='in',tintOverride,playWave=true){
 const stage=card.querySelector('[data-radial-stage]'), opts=card.querySelector('[data-radial-options]'), center=card.querySelector('.df-radial-center');
 const open=level!=='closed', categories=level==='root', tint=tintOverride||dinoRadialTint[level]||'#98f0bd';
 stage.dataset.level=level;stage.dataset.ripple=direction;stage.style.setProperty('--df-choice',tint);
 center.textContent=open?'\u2190':'+';center.setAttribute('aria-label',open?(categories?'Cerrar men\u00fa':dinoRadialBack(level)==='root'?'Volver a categor\u00edas':'Volver a '+dinoRadialLabels[dinoRadialBack(level)]):'A\u00f1adir alimento');center.setAttribute('aria-expanded',String(open));
 center.dataset.radialClick=open?dinoRadialBack(level):'root';
 opts.innerHTML=open?dinoRadialOptions(stage,level):'';
 if(playWave)dinoRadialWave(stage,direction);
}
function dinoRadialMove(card,key,direction,from,{restoreFocus=true}={}){
 const stage=card.querySelector('[data-radial-stage]'), opts=card.querySelector('[data-radial-options]'), center=card.querySelector('.df-radial-center');
 if(stage.dataset.transition==='running'){
  if(!(from===center&&dinoRadialMoves.get(stage)?.key==='closed'))return;
  const opacity=getComputedStyle(opts).opacity,transform=getComputedStyle(opts).transform;
  cancelDinoRadialMove(stage);dinoRadialWave(stage,'in');
  dinoAnimate(opts,'radial-interrupt',[{opacity,transform},{opacity:1,transform:'none'}],{duration:145});
  return;
 }
 stage.dataset.page="0";
 const prevTint=dinoRadialTint[stage.dataset.level];
 const apply=()=>{
  if(!card.isConnected)return;
  stage.dataset.transition='';
  opts.inert=false;
  dinoRadialSet(card,key,direction,key==='closed'?prevTint:undefined,false);
  if(restoreFocus){
   if(key==='closed'||direction==='out')center.focus({preventScroll:true});
   else (opts.querySelector('.df-radial-glass')||opts.querySelector('button')||center).focus({preventScroll:true});
  }
 };
 if(dinoRadialReduce()||typeof center.animate!=='function'){
  stage.querySelectorAll('.df-radial-halo > i').forEach(ring=>ring.getAnimations?.().forEach(a=>a.cancel()));
  apply();return;
 }
 const opening=from===center&&key==='root'&&center.getAttribute('aria-expanded')==='false';
 if(from&&from!==center)from.dataset.chosen='true';
 if(dinoRadialTint[key])stage.style.setProperty('--df-choice',dinoRadialTint[key]);
 stage.dataset.transition='running';
 opts.inert=true;
 dinoRadialWave(stage,direction);
 const exitTarget=opening?center:opts;
 const position=opening?'translate(-50%,-50%) ':'';
 const scale=direction==='out'?'1.065':opening?'.72':'.83';
 dinoSurfaceAnimations.get(exitTarget)?.cancel();
 const initial={transform:position+'scale(1)',opacity:1};
 const leave=exitTarget.animate([initial,{transform:position+'scale('+scale+')',opacity:0}],
  {duration:dinoRadialCrossingMs,easing:'cubic-bezier(.45,0,.7,1)',fill:'forwards'});
 const run={animation:leave,key};
 dinoRadialMoves.set(stage,run);
 leave.onfinish=()=>{
  if(dinoRadialMoves.get(stage)!==run)return;
  dinoRadialMoves.delete(stage);apply();leave.cancel();
  if(opening&&card.isConnected)center.animate([{scale:'.84',opacity:0},{scale:'1',opacity:1}],
   {duration:245,easing:'cubic-bezier(.15,.82,.22,1)'});
 };
}
document.addEventListener('click',event=>{
 const button=event.target.closest?.('[data-radial-click]'),card=button?.closest('.df-radial-live');
 if(!card||card.hasAttribute('inert')||button.getAttribute('aria-disabled')==='true')return;
 const key=button.dataset.radialClick, result=card.querySelector('[data-radial-result]'), center=card.querySelector('.df-radial-center');
 const stage=card.querySelector('[data-radial-stage]'), opts=card.querySelector('[data-radial-options]');
 if(stage.dataset.transition==='running'){
  // A second centre tap can reverse a close; keep choices and saves locked.
  if(button===center&&dinoRadialMoves.get(stage)?.key==='closed')dinoRadialMove(card,key,'in',center);
  return;
 }
 try{
  if(key==='more'){
   stage.dataset.page=String((Number(stage.dataset.page)||0)+1);
   dinoRadialSet(card,stage.dataset.level,'in',undefined,false);opts.querySelector('button')?.focus();return;
  }
  if(key==='less'||key==='plus'){
   const pour=dinoRadialPourParts(stage), amount=Number(stage.dataset.amount)+(key==='plus'?DRINK_STEP_ML:-DRINK_STEP_ML);
   if(!pour||amount<DRINK_STEP_ML||key==='plus'&&!pantry2HasStock([drinkPart(pour.f,amount)]))return;
   stage.dataset.amount=String(amount);
   // Keep the glass and increment buttons mounted: no blink or focus loss.
   const glass=opts.querySelector('.df-radial-glass'), less=opts.querySelector('[data-radial-click="less"]'), plus=opts.querySelector('[data-radial-click="plus"]');
   const canSave=pantry2HasStock([drinkPart(pour.f,amount)]);
   glass.querySelector('b').textContent=amount+' ml';
   glass.setAttribute('aria-label','Registrar '+amount+' ml');glass.setAttribute('aria-disabled',String(!canSave));
   less.setAttribute('aria-disabled',String(amount<=DRINK_STEP_ML));
   plus.setAttribute('aria-disabled',String(!pantry2HasStock([drinkPart(pour.f,amount+DRINK_STEP_ML)])));
   opts.querySelector('small').textContent=canSave?'Pulsa el vaso para añadir':'Quedan '+Math.floor((pantry2Stock(pour.f.id).qty+1e-9)/drinkStockUnitsPerMl(pour.f))+' ml';
   setDinoDrinkLevel(glass,amount);
   if(button.getAttribute('aria-disabled')==='true')glass.focus({preventScroll:true});
   return;
  }
  if(key==='save-pour'){
   const pour=dinoRadialPourParts(stage);
   if(!pour||!pantry2HasStock([pour.part]))throw Error('No quedan existencias para ese vaso.');
   dinoRadialSave(pour.choice,dinoRadialFoodIcon(pour.choice,'drink'),[pour.part],button);return;
  }
  if(key==='item'){
   const choice=dinoRadialInventory(selectedDate)[stage.dataset.level]?.find(x=>(x.tupperId||x.foodId||x.id)===button.dataset.ref);
   if(!choice)throw Error('Ya no queda esa opción.');
   const f=choice.parts.length===1?food(choice.parts[0][0]):null;
   if(!choice.tupperId&&drinkStockUnitsPerMl(f)){
    stage.dataset.pour=button.dataset.ref;stage.dataset.amount=String(DRINK_DEFAULT_ML);
    dinoRadialMove(card,'pour','in',button);return;
   }
   dinoRadialSave(choice,button.dataset.icon,undefined,button);return;
  }
  if(key==='root'&&button===center&&center.getAttribute('aria-expanded')==='false'&&diaryDetails){
   diaryDetails=null;render();
   const fresh=document.querySelector('.df-radial-live');
   if(fresh)dinoRadialMove(fresh,'root','in',fresh.querySelector('.df-radial-center'));
   return;
  }
  result.textContent='';
  dinoRadialMove(card,key,button===center&&center.getAttribute('aria-expanded')==='true'?'out':'in',button);
 }catch(e){result.textContent=e.message;toast(e.message);}
});
function dinoRadialSave(choice,icon,override,button){
 const date=selectedDate,owner=account?.id;
 const radial=button?.closest('.df-radial-live');
 const stage=radial?.querySelector('[data-radial-stage]');
 if(stage)stage.dataset.transition='running';
 let entry;
 try{
 if(choice.tupperId){
  entry=pantry2EatTupper(choice.tupperId,date);
  changed();
 }else{
  const qty=override||choice.parts;
  if(!pantry2HasStock(qty))throw Error('No quedan existencias suficientes.');
  const parts=qty.map(p=>makePart(...p)),recipe=choice.id?RECIPES.find(r=>r.id===choice.id):null;
  entry=saveFoodEntry({date,parts,recipe,title:choice.name,meal:inferFoodMeal(date,parts,recipe),celebrate:false});
 }
 }catch(error){if(stage)stage.dataset.transition='';throw error;}
 const current=document.querySelector('.df-radial-live');
 if(!current)return;
 const activeStage=current.querySelector('[data-radial-stage]');
 activeStage.dataset.transition='running';
 const center=current.querySelector('.df-radial-center'), status=current.querySelector('[data-radial-result]');
 center.setAttribute('aria-disabled','true');activeStage.dataset.saving='true';
 button?.setAttribute('data-chosen','true');
 status.textContent='Guardando '+entry.title;
 void persistNow().then(saved=>{
  if(!current.isConnected||account?.id!==owner||selectedDate!==date)return;
  delete activeStage.dataset.saving;
  center.removeAttribute('aria-disabled');
  if(saved){dinoRadialConfirm(current,entry.title,icon||'🍽️');return;}
  activeStage.dataset.transition='';
  dinoRadialSet(current,'closed','out',undefined,false);
  status.textContent='Anotado en esta sesión; sincronización pendiente.';
  center.focus({preventScroll:true});
  toast('Anotado en esta sesión; sincronización pendiente.');
 });
}

document.addEventListener('click',event=>{
 const card=document.querySelector('.df-radial-live:not([inert])');
 // The Más handler may have replaced the clicked button already. The event's
 // original path still tells us whether that tap started inside the menu.
 if(!card||card.contains(event.target)||event.composedPath?.().includes(card)||
   event.target.closest?.('#modalMount'))return;
 dismissDinoRadial(card);
});
document.addEventListener('keydown',event=>{
 if(event.key!=='Escape')return;
 const card=event.target.closest?.('.df-radial-live');if(!card)return;
 const stage=card.querySelector('[data-radial-stage]'),level=stage.dataset.level;
 if(!level||level==='confirm'||stage.dataset.saving)return;
 if(level==='closed'&&!dinoRadialMoves.has(stage))return;
 event.preventDefault();event.stopImmediatePropagation();
 if(dinoRadialMoves.has(stage)||level==='root'){dismissDinoRadial(card);return;}
 dinoRadialMove(card,dinoRadialBack(level),'out');
},true);

function dinoRadialConfirm(card,title,icon){
 const stage=card.querySelector('[data-radial-stage]'), opts=card.querySelector('[data-radial-options]'), center=card.querySelector('.df-radial-center'), status=card.querySelector('[data-radial-result]');
 status.textContent='A\u00f1adido: '+title;
 status.classList.add('dino-sr-only');
 stage.dataset.level='confirm';stage.dataset.transition='running';center.setAttribute('aria-label','A\u00f1adido: '+title);
 const reset=()=>{
  if(!card.isConnected)return;
  stage.dataset.transition='';stage.querySelector('.df-radial-confirmation')?.remove();stage.querySelector('.df-radial-sparks')?.remove();
  dinoRadialSet(card,'closed','out',undefined,false);center.focus({preventScroll:true});
 };
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){
  center.textContent=icon;
  const note=document.createElement('span');note.className='df-radial-confirmation';note.textContent=title+' \u00b7 A\u00f1adido';stage.append(note);
  opts.replaceChildren();stage.dataset.level='confirm';stage.dataset.transition='running';
  setTimeout(reset,850);return;
 }
 stage.dataset.transition='running';
 const exit=opts.animate([{transform:'scale(1)',opacity:1},{transform:'scale(.64)',opacity:0}],{duration:285,easing:'cubic-bezier(.36,0,.4,1)',fill:'forwards'});
 exit.onfinish=()=>{
  if(!card.isConnected)return;
  opts.replaceChildren();exit.cancel();stage.dataset.level='confirm';stage.dataset.ripple='in';stage.style.setProperty('--df-choice','#a7ecc3');
  center.textContent=icon;
  const note=document.createElement('span');note.className='df-radial-confirmation';note.textContent=title+' \u00b7 A\u00f1adido';stage.append(note);
  const halo=stage.querySelector('.df-radial-halo');
  const layer=document.createElement('span');
  layer.className='df-radial-sparks';layer.setAttribute('aria-hidden','true');stage.append(layer);
  for(let i=0;i<18;i++){
   const spark=document.createElement('span'), outer=i>=10;
   const index=outer?i-10:i, count=outer?8:10;
   const angle=(index/count+(outer ? .055 : 0))*Math.PI*2;
   const radius=(outer?83:50)+(index%3)*9;
   spark.className='df-radial-spark '+((index+Number(outer))%3===0?'df-radial-spark-plus':'df-radial-spark-star');
   spark.style.setProperty('--sx',(Math.cos(angle)*radius).toFixed(1)+'px');
   spark.style.setProperty('--sy',(Math.sin(angle)*radius).toFixed(1)+'px');
   spark.style.setProperty('--sd',((outer?100:10)+(index%4)*24)+'ms');
   spark.style.setProperty('--size',(outer?25+(index%3)*4:20+(index%3)*3)+'px');
   layer.append(spark);
  }
  halo.querySelectorAll(':scope > i').forEach((ring,i)=>{ring.getAnimations().forEach(a=>a.cancel());ring.animate([{transform:'scale(.38)',opacity:0},{opacity:.44,offset:.35},{transform:'scale(.91)',opacity:0}],{duration:860,delay:i*100,easing:'ease-in-out'});});
  center.animate([{transform:'translate(-50%,-50%) scale(.83)',opacity:.46},{transform:'translate(-50%,-50%) scale(1.09)',opacity:1},{transform:'translate(-50%,-50%) scale(1)',opacity:1}],{duration:490,easing:'ease-out'});
  setTimeout(()=>{
   layer.remove();
   if(!card.isConnected)return;
   note.animate([{opacity:1},{opacity:0}],{duration:240,fill:'forwards'});
   const finish=center.animate([{scale:'1'},{scale:'.95'}],{duration:240,easing:'ease-in-out'});
   finish.onfinish=reset;
  },960);
 };
}
