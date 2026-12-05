
const DRINK_STEP_ML=50, DRINK_DEFAULT_ML=250;
let drinkPour=null, dinoConfirmPending=null, dinoModalOpener=null;
function dinoModalFrames(modal,opener){
 const a=opener?.isConnected?opener.getBoundingClientRect?.():null,b=modal?.getBoundingClientRect?.();
 const clampOffset=delta=>Math.max(-24,Math.min(24,delta*.12));
 const dx=a&&b?clampOffset(a.x+a.width/2-b.x-b.width/2):0;
 const dy=a&&b?clampOffset(a.y+a.height/2-b.y-b.height/2):12;
 return [{opacity:0,translate:dx+'px '+dy+'px',scale:.975},{opacity:1,translate:'0px 0px',scale:1}];
}
function closeModal(){
 const mount=$('#modalMount');if(!mount)return;
 const backdrop=mount.querySelector('.modal-backdrop');
 if(backdrop?.inert)return;
 const restore=drinkPour?.trigger||dinoModalOpener;
 const finish=()=>{
  if(backdrop&&mount.firstElementChild!==backdrop)return;
  mount.hidden=true;mount.innerHTML='';
 };
 drinkPour=null;dinoConfirmPending=null;dinoModalOpener=null;openModalType='';formEntryId=null;
 if(backdrop){backdrop.inert=true;backdrop.setAttribute('aria-hidden','true');}
 if(restore?.isConnected)restore.focus({preventScroll:true});
 const modal=backdrop?.querySelector('.modal');
 const shown=modal&&typeof getComputedStyle==='function'?getComputedStyle(modal):null;
 const veil=shown?getComputedStyle(backdrop).opacity:1;
 const [target]=dinoModalFrames(modal,restore);
 const entry=shown?{opacity:shown.opacity,translate:shown.translate,scale:shown.scale}:{opacity:1,translate:'0px 0px',scale:1};
 const exit=dinoAnimate(modal,'modal-close',[entry,target],{duration:160,fill:'both'});
 if(!exit){finish();return;}
 dinoAnimate(backdrop,'modal-backdrop-close',[{opacity:veil},{opacity:0}],{duration:155,fill:'both'});
 exit.finished.then(finish,finish);
}
function renderModal(title,body,footer=''){
 const mount=$('#modalMount'),focused=document.activeElement;
 const previous=mount.querySelector('.modal-backdrop[inert]'),exitPanel=previous?.querySelector('.modal');
 const showing=exitPanel?.getAttribute('aria-label')===title&&typeof getComputedStyle==='function'?getComputedStyle(exitPanel):null;
 const start=showing?{opacity:showing.opacity,translate:showing.translate,scale:showing.scale}:null;
 const veil=start?getComputedStyle(previous).opacity:0;
 if(!dinoModalOpener&&focused&&focused!==document.body&&!mount.contains?.(focused))dinoModalOpener=focused;
 mount.innerHTML='<div class="modal-backdrop" data-action="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-label="'+htmlSafe(title)+'">'+
 '<div class="modal-heading"><h2>'+htmlSafe(title)+'</h2><button type="button" class="modal-close" data-action="close-modal" aria-label="Cerrar">×</button></div>'+
 '<div class="modal-content">'+body+'</div>'+
 (footer?'<div class="modal-bottom">'+footer+'</div>':'')+'</div></div>';
 mount.hidden=false;
 mount.querySelector('input:not([type=hidden]),textarea,select,button')?.focus();
 const backdrop=mount.querySelector('.modal-backdrop'),modal=backdrop?.querySelector('.modal');
 const frames=dinoModalFrames(modal,dinoModalOpener);
 if(start)frames[0]=start;
 dinoAnimate(backdrop,'modal-backdrop-open',[{opacity:veil},{opacity:1}],{duration:start?155:195});
 dinoAnimate(modal,'modal-open',frames,{duration:start?175:265});
}
function confirmInDinoFit({title,message,accept='Eliminar',run}){
 dinoConfirmPending=run;
 openModalType='confirm';
 renderModal(title,'<p class="helper">'+htmlSafe(message)+'</p>',
  '<div class="tools df-destructive-tools"><button type="button" class="click" data-action="close-modal">Cancelar</button>'+
  '<button type="button" class="click danger" data-action="confirm-in-app">'+htmlSafe(accept)+'</button></div>');
 $('#modalMount')?.querySelector('[data-action="close-modal"]')?.focus?.();
}
function openDiaryReferenceModal(){
 const custom=state.profile.diaryReferenceKcal,base=diaryBasalReading()?.bmr;
 openModalType='diary-reference';
 renderModal('Referencia de calorías','<form id="diaryReferenceForm"><p class="helper">El arco compara las calorías que has registrado hoy con tu referencia.</p>'+
  '<div class="diary-reference-note"><strong>Metabolismo basal'+(base?' · '+htmlSafe(locale(base,0))+' kcal':'')+'</strong>'+
  '<p>'+(base?'Es lo que tu cuerpo gasta en reposo, según tu báscula. No incluye tu actividad ni es un límite de lo que deberías comer.':'Aún no hay una lectura de tu báscula. Puedes elegir una referencia para el gráfico.')+'</p></div>'+
  '<label class="diary-reference-label">Referencia personalizada<span class="diary-reference-field"><input type="number" name="referenceKcal" min="1" max="10000" step="1" inputmode="numeric" placeholder="'+htmlSafe(base||'2000')+'" value="'+htmlSafe(custom??'')+'"><span aria-hidden="true">kcal</span></span></label>'+
  '<div class="tools section-gap"><button type="button" class="click" data-action="diary-reference-reset">Usar la báscula</button>'+
  '<button type="submit" class="click primary">Guardar</button></div></form>');
}
function saveDiaryReference(input){
 const raw=String(input??'').trim(),value=raw?Number(raw):null;
 if(value!==null&&!validDiaryReference(value))throw Error('Introduce un número entero de kcal.');
 state.profile.diaryReferenceKcal=value;closeModal();changed('Referencia diaria actualizada.');
 $('#content [data-action="diary-reference-edit"]')?.focus?.();
}
function openWeightModal(date=selectedDate){
 const current=weightForDay(date);openModalType='weight';
 const fields=METRICS.filter(m=>m.id!=='weight').map(m=>{
  const val=isNumber(current?.[m.id])?String(current[m.id]):'';
  return '<label>'+htmlSafe(m.name)+(m.unit?' ('+htmlSafe(m.unit)+')':'')+
   '<input type="number" name="'+m.id+'" min="0" max="'+m.max+'" step="any" inputmode="decimal" value="'+htmlSafe(val)+'" placeholder="Sin medir"></label>';
 }).join('');
 renderModal(current?'Editar medición':'Nueva medición',
 '<form id="weightForm" class="input-grid df-weight-form">'+
 '<div class="df-weight-context"><span aria-hidden="true">◉</span><div><strong>'+(current?locale(current.weight,1)+' kg registrados':'Tu peso de referencia')+'</strong><p>'+(current?'Edita los datos de esta lectura.':'El peso es el único indicador obligatorio.')+'</p></div></div>'+
 '<label>Fecha<input type="date" name="date" value="'+htmlSafe(date)+'" required></label>'+
 '<label>Peso (kg)<input type="number" name="weight" min="20" max="500" step="any" value="'+(current?current.weight:'')+'" inputmode="decimal" required></label>'+
 '<label>Hora (opcional)<input type="time" name="time" value="'+htmlSafe(current?.time||'')+'"></label>'+
 '<div class="section-gap" style="grid-column:1/-1"><h3>Indicadores de la báscula</h3><p class="helper">Introduce solo los que hayas medido.</p></div>'+
 '<div class="metric-input-grid" style="grid-column:1/-1">'+fields+'</div>'+
 '<label style="grid-column:1/-1">Notas<textarea name="note" rows="2">'+htmlSafe(current?.note||'')+'</textarea></label>'+
 '<div class="tools" style="grid-column:1/-1;justify-content:flex-end"><button type="button" class="click" data-action="close-modal">Cancelar</button><button type="submit" class="click primary">Guardar medición</button></div></form>');
}
function readWeightForm(form){
 const data=new FormData(form),date=String(data.get('date')||''),kg=asNum(data.get('weight'));
 if(!dateValid(date)||!isNumber(kg)||kg<20||kg>500)throw Error('Revisa el peso y la fecha.');
 const previous=weightForDay(date);
 const next=previous?{...previous}:{id:uid(),date,approx:false,note:''};
 next.weight=kg;next.date=date;
 const t=String(data.get('time')||'');if(t)next.time=t;else delete next.time;
 const note=String(data.get('note')||'').trim();next.note=note.slice(0,500);
 for(const m of METRICS.filter(m=>m.id!=='weight')){
  const raw=String(data.get(m.id)||'').trim();
  if(!raw){delete next[m.id];continue;}
  const value=asNum(raw);
  if(!isNumber(value)||value<0||value>m.max)throw Error(m.name+': valor fuera del intervalo.');
  next[m.id]=value;
 }
 return next;
}
function saveWeightForm(form){
 const next=readWeightForm(form),old=weightForDay(next.date);
 const backup=state.weights;
 state.weights=backup.filter(w=>w.date!==next.date);
 state.weights.push(next);
 try{validateState(state)}catch(e){state.weights=backup;throw e}
 selectCalendarDay(next.date,false);closeModal();changed((old?'Medición actualizada.':'Medición añadida.')+' Pendiente de sincronizar.');
 const record=$('[data-history-date="'+next.date+'"]')||$('#dashboard-tab-weight');
 if(record)dinoAnimate(record,'weight-receipt',[{backgroundColor:'#346054'},{backgroundColor:''}],{duration:560});
}
function foodMealSelect(moment){
 return '<select name="meal" aria-label="Momento de la comida">'+
 ['Desayuno','Comida','Merienda','Cena','Otro'].map(x=>
 '<option value="'+x+'" '+(x===moment?'selected':'')+'>'+x+'</option>').join('')+'</select>';
}
function updateFoodMealPreview(){
 const form=$('#foodForm'),hint=$('#foodSuggestedMeal');
 if(!form||!hint||form.dataset.editId)return;
 const date=form.querySelector('[name="date"]')?.value||selectedDate;
 const recipe=RECIPES.find(x=>x.id===form.dataset.recipeId);
 const parts=[...form.querySelectorAll('[data-food-id]')].map(el=>({foodId:el.dataset.foodId,qty:asNum(el.value)}));
 const choice=form.querySelector('[name="meal"]');
 if(form.dataset.mealOverride==='true'){
  hint.textContent=choice?.value||'Otro';
 }else{
  const meal=inferFoodMeal(date,parts,recipe);
  hint.textContent=meal;
  if(choice)choice.value=meal;
 }
}
function openFoodModal(recipeId,entryId=null,pantryFoodId=null){
 const recipe=RECIPES.find(x=>x.id===recipeId);
 const existing=entryId?(state.logs||[]).find(x=>x.id===entryId):null;
 const choice=pantryFoodId?pantry2QuickProduct(pantryFoodId):recipe;
 if(!existing&&!choice)throw Error(pantryFoodId?'No quedan existencias suficientes.':'Alimento no encontrado.');
 const items=existing?existing.parts.map(x=>[x.foodId,x.qty]):choice.parts;
 const title=existing?existing.title:choice.name;
 const moment=existing?.meal||inferFoodMeal(existing?.date||selectedDate,items.map(([foodId,qty])=>({foodId,qty})),recipe,entryId);
 openModalType='food';formEntryId=entryId;
 const lines=items.map(([id,qty],i)=>{
  const f=food(id);return '<label>'+htmlSafe(f?.name||id)+' ('+htmlSafe(f?.unit||'unidades')+')'+
   '<input type="number" name="qty_'+i+'" data-food-id="'+htmlSafe(id)+'" min="0.01" step="any" inputmode="decimal" value="'+htmlSafe(qty)+'" required></label>';
 }).join('');
 const momentField=existing?
  '<label>Momento del día'+foodMealSelect(moment)+'</label>':
  '<div class="food-auto-block"><div class="food-auto-preview">Momento asignado automáticamente: <strong id="foodSuggestedMeal">'+htmlSafe(moment)+'</strong></div>'+
  '<details class="food-meal-adjust"><summary>Cambiar momento (opcional)</summary><label>Momento del día'+foodMealSelect(moment)+'</label></details></div>';
 renderModal(existing?'Editar comida':title,
  '<form id="foodForm" data-recipe-id="'+htmlSafe(recipe?.id||'')+'" data-pantry-food-id="'+htmlSafe(pantryFoodId||'')+'" data-edit-id="'+htmlSafe(existing?.id||'')+'">'+
  '<div class="input-grid food-modal-header">'+
  momentField+
  '<label>Fecha<input type="date" name="date" required value="'+htmlSafe(existing?.date||selectedDate)+'"></label>'+
  '</div><div class="input-grid section-gap">'+lines+'</div>'+
  '<div class="section-gap notice">Calorías estimadas: <strong id="foodEstimate">—</strong>. Puedes corregir las cantidades.</div>'+
  '<label class="section-gap">Observación (opcional)<textarea name="note" rows="2">'+htmlSafe(existing?.note||'')+'</textarea></label>'+
  '<div class="tools section-gap" style="justify-content:flex-end">'+
  (existing?'<button type="button" class="click danger" data-action="delete-food" data-id="'+htmlSafe(existing.id)+'">Eliminar</button>':'')+
  '<button type="button" class="click" data-action="close-modal">Cancelar</button><button type="submit" class="click primary">Guardar comida</button></div>'+
  '</form>');
 updateFoodEstimate();
 updateFoodMealPreview();
}
// A drink is recorded in its existing catalog/stock unit, never by rewriting the diary.
function drinkStockUnitsPerMl(f){
 if(!f||f.id==='coffee')return null;
 const name=String(f.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const named=/\b(?:bebida|bebible|batido|refresco|zumo|agua|kombucha|licuado|leche|horchata)\b|\byogur(?:t)?\s+liquido\b/.test(name);
 const drink=f.category==='drinks'||f.category==='beverages'||f.drink===true||named;
 if(f.unit==='ml')return 1;
 if(!drink)return null;
 if(f.unit==='g')return Number.isFinite(f.gramsPerMl)&&f.gramsPerMl>0?f.gramsPerMl:1;
 if(f.unit==='ud'){
  const volume=Number(f.volumeMl??f.mlPerUnit??f.factor);
  if(Number.isFinite(volume)&&volume>1)return 1/volume;
 }
 return null;
}
function drinkPart(f,ml){return [f.id,Math.round(ml*drinkStockUnitsPerMl(f)*1e9)/1e9]}
const DINO_DRINK_ART={
 modal:{depth:92,inside:'M12 17h108l-13 129q-1 5-6 5H31q-5 0-6-5Z',
  liquid:'<path d="M16 59c26-13 40 10 64 0 14-6 27-6 36-2l-9 89q-1 5-6 5H31q-5 0-6-5Z" fill="#844732"/>'+
   '<path d="M16 59c26-13 40 10 64 0 14-6 27-6 36-2" fill="none" stroke="#f2b488" stroke-width="3"/>'},
 radial:{depth:28,inside:'M6 9h36l-5 45q0 3-4 3H15q-4 0-4-3Z',
  liquid:'<path d="M8 28Q15 23 24 28T40 28l-3 26q0 3-4 3H15q-4 0-4-3Z" fill="#a96c49"/>'}
};
function dinoDrinkLevelTransform(amount,depth){
 // The drawn glass is a 250 ml reference, not a limit on the amount recorded.
 const level=Math.min(1,Math.max(0,Number(amount)/DRINK_DEFAULT_ML||0));
 return 'translateY('+Math.round((1-level)*depth*100)/100+'px)';
}
function dinoDrinkLiquidMarkup(amount,variant){
 const art=DINO_DRINK_ART[variant],clip='dino-drink-clip-'+variant;
 return '<defs><clipPath id="'+clip+'"><path d="'+art.inside+'"/></clipPath></defs>'+
  '<g clip-path="url(#'+clip+')"><g data-dino-liquid-depth="'+art.depth+'" style="transform:'+dinoDrinkLevelTransform(amount,art.depth)+'">'+art.liquid+'</g></g>';
}
function setDinoDrinkLevel(glass,amount){
 const liquid=glass?.querySelector?.('[data-dino-liquid-depth]');
 if(!liquid)return;
 const target=dinoDrinkLevelTransform(amount,Number(liquid.dataset.dinoLiquidDepth));
 if(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches){
  // WebKit can retain an in-flight transition briefly after the preference changes.
  liquid.getAnimations?.().forEach(animation=>animation.cancel());
 }
 if(liquid.style.transform!==target)liquid.style.transform=target;
}
function openDrinkGlass(f,trigger,{recipe=null,date=selectedDate}={}){
 const amount=DRINK_DEFAULT_ML,foodId=f.id,title=recipe?.name||f.name;
 drinkPour={recipe,f,foodId,title,amount,date,trigger};
 openModalType='drink-glass';
 renderModal(title,
  '<p id="drink-help" class="drink-help">Pulsa el vaso para registrar la cantidad elegida.</p>'+
  '<div class="drink-controls" role="group" aria-label="Cantidad de bebida">'+
  '<button type="button" id="drink-less" class="drink-step" data-action="drink-less" aria-label="Restar 50 ml">−</button>'+
  '<button type="button" id="drink-glass" class="drink-glass" data-action="drink-drink" aria-describedby="drink-help">'+
  '<svg viewBox="0 0 132 166" aria-hidden="true" focusable="false">'+
  '<path d="M9 16h114l-13 133a9 9 0 0 1-9 8H31a9 9 0 0 1-9-8Z" fill="#253d50" stroke="#cce7ec" stroke-width="3"/>'+
  dinoDrinkLiquidMarkup(amount,'modal')+
  '<path d="m23 30 4 20m8 89h62" fill="none" stroke="#d7edf2" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/>'+
  '<ellipse cx="66" cy="15" rx="57" ry="8" fill="#253d50" stroke="#cce7ec" stroke-width="3"/></svg>'+
  '<span id="drink-amount" class="drink-amount">'+locale(amount)+' ml</span></button>'+
  '<button type="button" id="drink-more" class="drink-step" data-action="drink-more" aria-label="Añadir 50 ml">+</button>'+
  '</div><p id="drink-summary" class="drink-summary" role="status"></p>');
 updateDrinkGlass();
}
function updateDrinkGlass(){
 const {f,foodId,amount,title}=drinkPour;
 const stock=pantry2Stock(foodId), perMl=drinkStockUnitsPerMl(f), part=drinkPart(f,amount);
 const serving=locale(amount)+' ml',canSave=pantry2HasStock([part]);
 const approximate=f.unit==='g'&&!(Number.isFinite(f.gramsPerMl)&&f.gramsPerMl>0)||
  f.unit==='ud'&&!(Number(f.volumeMl??f.mlPerUnit)>1);
 $('#drink-amount').textContent=serving;
 const glass=$('#drink-glass');
 glass.setAttribute('aria-label','Registrar '+serving+' de '+title);
 glass.setAttribute('aria-disabled',String(!canSave));
 setDinoDrinkLevel(glass,amount);
 $('#drink-less').setAttribute('aria-disabled',String(amount<=DRINK_STEP_ML));
 $('#drink-more').setAttribute('aria-disabled',String(!pantry2HasStock([drinkPart(f,amount+DRINK_STEP_ML)])));
 $('#drink-summary').textContent=serving+' · '+locale(logTotal([makePart(...part)]))+' kcal'+
  (stock.known?' · '+locale(Math.floor(stock.qty/perMl))+' ml disponibles':'')+
  (approximate?' · Conversión aproximada':'')+(!canSave?' · Reduce la cantidad para ajustarla a tus existencias.':'');
}
function adjustDrinkGlass(delta){
 if(!drinkPour)return;
 const next=drinkPour.amount+delta;
 if(next<DRINK_STEP_ML||(delta>0&&!pantry2HasStock([drinkPart(drinkPour.f,next)])))return;
 drinkPour.amount=next;updateDrinkGlass();
}
function saveDrinkGlass(){
 const pour=drinkPour;
 if(!pour)return;
 const {f,amount,date,recipe,title,trigger}=pour, part=drinkPart(f,amount);
 if(!pantry2HasStock([part]))return;
 const parts=[makePart(...part)];
 // Clear the pending glass synchronously, so repeated clicks cannot save twice.
 closeModal();
 saveFoodEntry({date,parts,recipe,title,meal:inferFoodMeal(date,parts,recipe)});
 const action=trigger?.dataset?.action,id=trigger?.dataset?.recipe??trigger?.dataset?.id;
 const next=action&&id?$$('[data-action]').find(b=>b.dataset.action===action&&(b.dataset.recipe??b.dataset.id)===id):null;
 (next||$('#dashboard-tab-nutrition'))?.focus?.();
}
function readFoodParts(form){
 const entries=[...form.querySelectorAll('[data-food-id]')];
 if(!entries.length)throw Error('No hay alimentos en esta entrada.');
 return entries.map(e=>{
  const qty=asNum(e.value);
  if(!isNumber(qty)||qty<=0||qty>100000)throw Error('Cantidad inválida.');
  return makePart(e.dataset.foodId,qty);
 });
}
function updateFoodEstimate(){
 const form=$('#foodForm'),el=$('#foodEstimate');if(!form||!el)return;
 try{el.textContent=locale(logTotal(readFoodParts(form)),0)+' kcal'}
 catch(e){el.textContent='Comprueba las cantidades';}
}
function saveFoodForm(form){
 const date=String(new FormData(form).get('date')||'');
 if(!dateValid(date))throw Error('Fecha no válida.');
 const parts=readFoodParts(form),values=new FormData(form);
 const recipe=RECIPES.find(x=>x.id===form.dataset.recipeId);
 const previous=formEntryId?state.logs.find(x=>x.id===formEntryId):null;
 const pantryFood=food(form.dataset.pantryFoodId);
 if(!previous&&(recipe||pantryFood)&&typeof pantry2HasStock==='function'&&!pantry2HasStock(parts))throw Error('No hay existencias suficientes para estas cantidades.');
 const inferred=inferFoodMeal(date,parts,recipe,previous?.id);
 const meal=previous?String(values.get('meal')||previous.meal||'Otro'):
  form.dataset.mealOverride==='true'?String(values.get('meal')||inferred):inferred;
 saveFoodEntry({date,parts,recipe,previous,meal,note:values.get('note'),title:pantryFood?.name});
}
let addSparkleTimer;
function showFoodAdded(entry){
 if(typeof document.createElement!=='function'||!document.body)return;
 let layer=$('#food-add-sparkle');
 if(!layer){
  layer=document.createElement('div');layer.id='food-add-sparkle';layer.className='food-add-sparkle';
  layer.hidden=true;layer.setAttribute('role','status');layer.setAttribute('aria-live','polite');
  document.body.append(layer);
 }
 const recipe=RECIPES.find(r=>r.name===entry.title);
 const drink=entry.parts.length===1&&drinkStockUnitsPerMl(food(entry.parts[0].foodId));
 const icon=recipe?.emoji||(drink?'🥛':foodEmojis(entry)[0])||'🍽️';
 const sparks=['✦','+','✧','+','✦','✧','+','✦','✧','+','✦','+','✧','✦','+','✧','+','✦','✧','+'];
 const arts=sparks.map((s,i)=>{
  const outer=i>=10, position=i%10, angle=position*36+(outer?15:-8);
  const radius=(outer?84:48)+(position%4)*7;
  const scale=(outer?0.76:0.92)+(position%3)*0.20;
  const delay=(outer?170:55)+((position*47)%133);
  return '<i style="--angle:'+angle+'deg;--radius:'+radius+'px;--size:'+scale+'em;--delay:'+delay+'ms">'+s+'</i>';
 }).join('');
 clearTimeout(addSparkleTimer);
 layer.classList.remove('play');layer.hidden=false;
 layer.innerHTML='<span class="food-add-orbit" aria-hidden="true">'+arts+
  '<span class="food-add-center"><b>+</b><span>'+htmlSafe(icon)+'</span></span></span>'+
  '<span class="food-add-sr">Añadido: '+htmlSafe(entry.title)+'</span>';
 void layer.offsetWidth;
 layer.classList.add('play');
 addSparkleTimer=setTimeout(()=>{layer.classList.remove('play');layer.hidden=true;layer.innerHTML=''},1580);
}
function addQuickServing({recipe=null,foodId=null,trigger=null}){
 const choice=recipe||(foodId?pantry2QuickProduct(foodId):null);
 if(!choice)throw Error('No quedan existencias suficientes.');
 const f=choice.parts.length===1?food(choice.parts[0][0]):null;
 if(drinkStockUnitsPerMl(f))return openDrinkGlass(f,trigger,{recipe});
 if(!pantry2HasStock(choice.parts))throw Error('No quedan existencias suficientes.');
 const parts=choice.parts.map(([id,qty])=>makePart(id,qty));
 return saveFoodEntry({date:selectedDate,parts,recipe,title:choice.name,meal:inferFoodMeal(selectedDate,parts,recipe)});
}
function saveFoodEntry({date,parts,recipe,previous,meal,note,title,celebrate=true}){
 const next={...(previous||{}),id:previous?.id||uid(),date,meal,title:previous?.title||recipe?.name||title||'Comida',note:String(note||'').trim().slice(0,500),parts};
 if(!['Desayuno','Comida','Merienda','Cena','Otro'].includes(next.meal))throw Error('Momento no válido.');
 state.logs=state.logs.filter(x=>x.id!==next.id).concat(next);
 selectCalendarDay(date,false);closeModal();changed(previous?'Comida actualizada.':undefined);
 if(!previous&&celebrate)showFoodAdded(next);
 return next;
}
const dinoActivityPresets=[10,20,30,45];
function openActivityModal(){
 openModalType='activity';
 renderModal('Registrar actividad',
 '<form id="activityForm" class="df-activity-form">'+
 '<fieldset class="df-activity-kind"><legend>Qué hiciste</legend><div class="df-activity-choices">'+dinoActivityTypes.map((x,i)=>
  '<label class="df-activity-choice activity-'+x.color+'"><input type="radio" name="type" value="'+x.name+'"'+(i===0?' checked':'')+'><span><i aria-hidden="true">'+x.icon+'</i>'+x.name+'</span></label>').join('')+'</div></fieldset>'+
 '<div class="input-grid"><label>Fecha<input type="date" name="date" value="'+htmlSafe(selectedDate)+'" required></label>'+
 '<label>Duración (min)<input type="number" name="minutes" step="0.5" min="0.5" max="240" inputmode="decimal" value="7.5" required></label></div>'+
 '<div class="df-activity-presets" role="group" aria-label="Duraciones rápidas">'+dinoActivityPresets.map(min=>'<button type="button" class="pillbutton" data-action="activity-duration" data-id="'+min+'" aria-pressed="false">'+min+' min</button>').join('')+'</div>'+
 '<label>Notas<textarea name="note" rows="2"></textarea></label>'+
 '<div class="tools df-form-actions"><button type="button" class="click" data-action="close-modal">Cancelar</button><button type="submit" class="click primary">Registrar actividad</button></div></form>');
}
function updateDinoActivityMinutes(input){
 for(const b of $$('#activityForm [data-action="activity-duration"]'))b.setAttribute('aria-pressed',String(Number(input.value)===Number(b.dataset.id)));
}
function saveActivity(form){
 const data=new FormData(form),date=String(data.get('date')),type=String(data.get('type')||''),minutes=asNum(data.get('minutes'));
 if(!dateValid(date)||!isNumber(minutes)||minutes<=0||minutes>240||!type)throw Error('Revisa los datos de la actividad.');
 if(!Array.isArray(state.activities))state.activities=[];
 const entry={id:uid(),date,type,minutes,note:String(data.get('note')||'').slice(0,500)};
 state.activities.push(entry);
 selectCalendarDay(date,false);closeModal();changed('Actividad anotada. Pendiente de sincronizar.');
 const row=$$('.df-activity-row').find(el=>el.dataset.activityEntry===entry.id);
 if(row)dinoAnimate(row,'activity-receipt',[{backgroundColor:'#346054',translate:'0px 6px'},{backgroundColor:'',translate:'0px 0px'}],{duration:540});
}
function saveProfile(form){
 const values=new FormData(form),name=String(values.get('profileName')||'').trim(),w=String(values.get('targetWeight')||'').trim();
 const h=String(values.get('height')||'').trim(),start=String(values.get('trackingStartDate')||'');

 if(!name||name.length>80)throw Error('Nombre inválido.');
 if(start&&!dateValid(start))throw Error('Fecha de inicio inválida.');
 if(w&&(!isNumber(asNum(w))||asNum(w)<20||asNum(w)>500))throw Error('Objetivo inválido.');
 if(h&&(!isNumber(asNum(h))||asNum(h)<100||asNum(h)>250))throw Error('Altura inválida.');

 state.profile.name=name;state.profile.targetWeight=w?asNum(w):null;
 state.profile.height=h?asNum(h):null;
 if(start)state.trackingStartDate=start;
 $('#identityName').textContent=name;$('#avatarLetter').textContent=name[0].toUpperCase();
 changed('Perfil actualizado.');
}
function exportJSON(){
 const file=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
 const a=document.createElement('a'),href=URL.createObjectURL(file);
 a.href=href;a.download='dinofit-copia-'+isoToday()+'.json';document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(href),20000);
}
async function importFromText(){
 const raw=$('#importJson')?.value.trim();
 if(!raw)return toast('Pega los datos JSON antes de importar.');
 try{
  const decoded=JSON.parse(raw),payload=Array.isArray(decoded)?{type:'dinofit-chat-import-v1',weights:decoded}:decoded;
  const parsed=normalizeImport(payload);
  if(!parsed)throw Error('Formato JSON no reconocido.');
  const count=mergeImport(parsed);
  render();const saved=await persistNow();
  if(saved){lastImportSummary=count+' fechas incorporadas y sincronizadas.';toast(lastImportSummary)}
  else toast('Los cambios siguen pendientes de sincronización; no cierres la página.');
 }catch(e){toast('Error de importación: '+e.message)}
}
async function logout(){
 if(dirty && !await persistNow()){toast('No se ha guardado: conserva la sesión abierta.');return;}
 const {error}=await db.auth.signOut({scope:'local'});
 if(error){toast('No se pudo cerrar la sesión.');return;}
 resetSession();saveMessage('Sesión cerrada.');$('#googleLogin').hidden=false;
}
let dinoViewMotion;
function navigateDinoView(next){
 const order=['today','pantry','compra','history','settings'];
 const previous=activeView,nextIndex=order.indexOf(next),currentIndex=order.indexOf(previous);
 if(nextIndex<0)return;
 const commit=()=>{
  activeView=next;
  if(next!=='compra'&&location.hash==='#compra')history.replaceState(history.state,'',location.pathname+location.search);
  // Keep the diary date on return; only the explicit Hoy action jumps to today.
  if(next!=='today'||!refreshCalendarDay())render();
 };
 const root=document.documentElement;
 if(dinoViewMotion){
  // Never queue a second page behind a snapshot, or let its older callback win.
  const interrupted=dinoViewMotion;
  dinoViewMotion=null;
  delete root.dataset.dinoViewMotion;
  interrupted.transition?.skipTransition();
  commit();
  return;
 }
 if(next===activeView||currentIndex<0||document.visibilityState!=='visible'||
    matchMedia('(prefers-reduced-motion: reduce)').matches||typeof document.startViewTransition!=='function'){
  commit();
  return;
 }
 const run={transition:null};
 dinoViewMotion=run;
 root.dataset.dinoViewMotion=nextIndex>currentIndex?'forward':'back';
 try{
  run.transition=document.startViewTransition(()=>{
   if(dinoViewMotion===run&&activeView===previous)commit();
  });
 }catch{
  dinoViewMotion=null;
  delete root.dataset.dinoViewMotion;
  commit();
  return;
 }
 run.transition.ready.catch(()=>{}); // Skipping an in-flight transition rejects ready.
 run.transition.updateCallbackDone.catch(error=>toast('No se completó: '+error.message));
 const finish=()=>{
  if(dinoViewMotion!==run)return;
  dinoViewMotion=null;
  delete root.dataset.dinoViewMotion;
 };
 run.transition.finished.then(finish,finish);
}
const DASHBOARD_TAB_ORDER=['weight','composition','goal','nutrition'];
function selectDashboardTab(id){
 const next=DASHBOARD_TAB_ORDER.indexOf(id),previous=DASHBOARD_TAB_ORDER.indexOf(dashboardArea);
 if(next<0||next===previous)return;
 dashboardArea=id;
 render();
 $('#dashboard-tab-'+id)?.focus?.({preventScroll:true});
 dinoSlide($('#dashboard-panel'),'day-tab',next>previous?15:-15,0,{duration:245});
}
function selectDinoDate(date,trigger){
 const previous=selectedDate,fromKey=trigger===document.activeElement;
 if(!selectCalendarDay(date)||date===previous)return;
 const direction=date>previous?1:-1;
 if(fromKey){
  const action=trigger.dataset.action;
  if(action)($('#calendarBar [data-action="'+action+'"]')||$('#calendarBar [data-action="date-next"]'))?.focus({preventScroll:true});
  else $('#globalDate')?.focus({preventScroll:true});
 }
 dinoSlide($('#calendarBar .date-info strong'),'date-label',0,direction*8,{duration:190});
 dinoSlide($('#dashboard-panel'),'date-panel',direction*6,0,{duration:190});
}
function changeDinoChart(button,apply){
 const focus=button===document.activeElement,{action,mode,id}=button.dataset;
 apply();render();
 if(focus)$$('#content [data-action]').find(control=>control.dataset.action===action&&control.dataset.mode===mode&&control.dataset.id===id)?.focus({preventScroll:true});
 dinoAnimate($('#content .chart-svg'),'chart-mode',[{opacity:.72,scale:'.985'},{opacity:1,scale:'1'}],{duration:230});
 if(action.startsWith('composition-'))dinoSlide($('#content .composition-heading strong'),'chart-caption',0,5,{duration:190});
}
async function actionHandler(event){
 const button=event.target.closest('[data-action]');
 if(!button)return;
 // Refresh the calendar before any click, including the first click after midnight.
 refreshCalendarDay();
 const action=button.dataset.action;
 if(action==='modal-backdrop'){if(event.target===button)closeModal();return;}
 try{
  if(pantryAction(button))return;
  switch(action){
   case 'view':navigateDinoView(button.dataset.view);break;
   case 'date-prev':selectDinoDate(addDays(selectedDate,-1),button);break;
   case 'date-next':selectDinoDate(addDays(selectedDate,1),button);break;
   case 'date-today':selectDinoDate(isoToday(),button);break;
   case 'dashboard-tab':
     selectDashboardTab(button.dataset.tab);
     break;
    case 'forecast-mode':
     if(['observed','active','both'].includes(button.dataset.mode)&&button.dataset.mode!==forecastMode)changeDinoChart(button,()=>{forecastMode=button.dataset.mode});
     break;
    case 'composition-all':if(compositionFocus!=='all')changeDinoChart(button,()=>{compositionFocus='all'});break;
    case 'composition-metric':
     changeDinoChart(button,()=>{compositionFocus=compositionFocus===button.dataset.id?'all':button.dataset.id});break;
    case 'chart-zoom':if(['short','full'].includes(button.dataset.mode)&&button.dataset.mode!==chartZoom)changeDinoChart(button,()=>{chartZoom=button.dataset.mode});break;
   case 'set-vr':vrMinutes=Number(button.dataset.minutes);render();break;
   case 'metric':selectedMetric=button.dataset.id;render();break;
   case 'history-range':{
    const ui=dinoHistoryUI(),id=button.dataset.id;
    if(dinoHistoryRanges.some(([k])=>k===id)&&ui.range!==id){ui.range=id;updateDinoHistory(true);}
    break;
   }
   case 'history-expand':expandDinoHistory(button);break;
   case 'weight-new':dinoModalOpener=button;openWeightModal(selectedDate);break;
   case 'weight-edit':dinoModalOpener=button;openWeightModal(button.dataset.date);break;
   case 'close-modal':closeModal();break;
   case 'diary-reference-edit':openDiaryReferenceModal();break;
   case 'diary-reference-reset':saveDiaryReference(null);break;
   case 'confirm-in-app':{
    const run=dinoConfirmPending;
    closeModal();
    if(run)await run();
    break;
   }
   case 'diary-macro-focus':selectDiaryMacro(button);break;
   case 'diary-details':{
    const id=button.dataset.id;
    if(!['all','nutrition','Desayuno','Comida','Merienda','Cena'].includes(id))break;
    setDiaryDetails(diaryDetails===id?null:id,{focusId:id});
    break;
   }
   case 'add-food':addQuickServing({recipe:RECIPES.find(x=>x.id===button.dataset.recipe),trigger:button});break;
   case 'add-pantry-food':addQuickServing({foodId:button.dataset.id,trigger:button});break;
   case 'drink-less':adjustDrinkGlass(-DRINK_STEP_ML);break;
   case 'drink-more':adjustDrinkGlass(DRINK_STEP_ML);break;
   case 'drink-drink':saveDrinkGlass();break;
   case 'edit-food':openFoodModal(null,button.dataset.id);break;
   case 'delete-food':{
    const id=button.dataset.id,entry=state.logs.find(x=>x.id===id);
    if(!entry)break;
    confirmInDinoFit({title:'Eliminar registro',message:'Se eliminará «'+(entry.title||'Comida')+'» del diario.',run:()=>{
     if(!state.logs.some(x=>x.id===id))return;
     state.logs=state.logs.filter(x=>x.id!==id);
     changed('Entrada eliminada.');
    }});
    break;
   }
   case 'activity-duration':{
    const input=$('#activityForm [name="minutes"]'),minutes=Number(button.dataset.id);
    if(input&&dinoActivityPresets.includes(minutes)){input.value=String(minutes);updateDinoActivityMinutes(input);dinoSlide(input,'activity-duration',0,-3,{duration:155});}
    break;
   }
   case 'add-activity':dinoModalOpener=button;openActivityModal();break;
   case 'delete-activity':{
    const id=button.dataset.id;dinoModalOpener=button;
    confirmInDinoFit({title:'Eliminar actividad',message:'La actividad dejará de aparecer en tu diario.',run:()=>{
     state.activities=(state.activities||[]).filter(x=>x.id!==id);changed('Actividad eliminada del diario. Pendiente de sincronizar.');
    }});
    break;
   }
   case 'save':await syncDinoAccount();break;
   case 'toggle-sidebar':toggleDinoSidebar();break;
   case 'import-paste':await importFromText();break;
   case 'export':exportJSON();break;
   case 'logout':await logout();break;
  }
 }catch(e){toast('No se completó: '+e.message)}
}
function formHandler(event){
 const form=event.target;if(!['weightForm','foodForm','activityForm','profileForm','pantryCountForm','pantryProductForm','pantryShopForm','pantryBatchForm','pantryConsumeForm','diaryReferenceForm'].includes(form.id))return;
 event.preventDefault();
 try{
  if(form.id==='weightForm')saveWeightForm(form);
  else if(form.id==='foodForm')saveFoodForm(form);
  else if(form.id==='activityForm')saveActivity(form);
  else if(form.id==='profileForm')saveProfile(form);
  else if(form.id==='diaryReferenceForm')saveDiaryReference(new FormData(form).get('referenceKcal'));
  else pantryForm(form);
 }catch(e){toast('No se guardó: '+e.message)}
}
function changeHandler(event){
 const form=event.target.closest?.('#foodForm');
 if(form){
  if(event.target.name==='meal')form.dataset.mealOverride='true';
  if(event.target.name==='meal'||event.target.name==='date')updateFoodMealPreview();
  return;
 }
 if(event.target.id==='globalDate'){
  const date=event.target.value;
  if(dateValid(date))selectDinoDate(date,event.target);return;
 }
 if(event.target.id==='dayComplete'){
  const dates=new Set(state.completeDays||[]);
  if(event.target.checked)dates.add(selectedDate);else dates.delete(selectedDate);
  state.completeDays=[...dates];changed('Estado del día actualizado.');
 }
}
function keyHandler(event){
 if(event.key==='Escape'&&!$('#modalMount').hidden&&!$('#modalMount').querySelector('.modal-backdrop[inert]')){event.preventDefault?.();closeModal();return;}
 if(event.key==='Escape'&&activeView==='pantry'&&pantry3Searching&&event.target?.closest?.('#pantry3SearchPanel,.pantry3-search-toggle')){
  event.preventDefault();pantry3SetSearch(false);return;
 }
 if(event.key==='Escape'&&diaryDetails&&$('#diary-details-panel:not([hidden])')){
  event.preventDefault();setDiaryDetails(null);return;
 }
 if(drinkPour&&event.key==='Tab'){
  const controls=[...$('#modalMount').querySelectorAll('button')],first=controls[0],last=controls.at(-1);
  if(event.shiftKey&&event.target===first){event.preventDefault();last?.focus();}
  else if(!event.shiftKey&&event.target===last){event.preventDefault();first?.focus();}
  return;
 }
 if((event.key==='Enter'||event.key===' ')&&event.target.matches?.('[data-action="diary-macro-focus"]')){
  event.preventDefault();selectDiaryMacro(event.target);return;
 }
 const pantryTab=event.target.closest?.('[data-action="pantry3-tab"]');
 if(pantryTab&&pantry3MoveTab(event.key,pantryTab.dataset.id)){event.preventDefault();return;}
 const tab=event.target.closest?.('[data-action="dashboard-tab"]');
 if(!tab)return;
 const index=DASHBOARD_TAB_ORDER.indexOf(tab.dataset.tab),last=DASHBOARD_TAB_ORDER.length-1;
 let next;
 switch(event.key){
  case 'ArrowRight':next=index===last?0:index+1;break;
  case 'ArrowLeft':next=index===0?last:index-1;break;
  case 'Home':next=0;break;
  case 'End':next=last;break;
  default:return;
 }
 event.preventDefault();
 selectDashboardTab(DASHBOARD_TAB_ORDER[next]);
}
async function boot(){
 const login=$('#googleLogin'),retry=$('#retryLoad');
 document.addEventListener('click',actionHandler);
 document.addEventListener('click',event=>{
  if(!diaryDetails||event.target.closest('.diary-chart-grid,.df-radial-live,#modalMount'))return;
  setDiaryDetails(null,{restoreFocus:false});
 });
 document.addEventListener('submit',formHandler);
 document.addEventListener('change',changeHandler);
 document.addEventListener('input',e=>{
  if(e.target.closest('#foodForm'))updateFoodEstimate();
  if(e.target.id==='dfh-search'){dinoHistoryUI().query=e.target.value;updateDinoHistory();}
  if(e.target.name==='minutes'&&e.target.closest('#activityForm'))updateDinoActivityMinutes(e.target);
  if(e.target.id==='pantrySearch'){pantryQuery=String(e.target.value||'').trim().toLocaleLowerCase('es');const cards=$('#pantryCatalog');if(cards)cards.innerHTML=pantryCards();}
 });
 document.addEventListener('keydown',keyHandler);
 window.addEventListener('online',()=>{if(dirty&&!conflict)persistNow()});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&dirty)persistNow();else if(document.visibilityState==='visible')refreshCalendarDay()});
 window.addEventListener('focus',()=>refreshCalendarDay());
 // A tab kept open across midnight must show the new day's empty diary immediately.
 window.setInterval(()=>refreshCalendarDay(),30000);
 try{capturePendingFromFragment()}catch(e){notice='No se pudo interpretar el enlace de importación.'}
 login.onclick=async()=>{
  if(!db)return saveMessage('No se ha cargado la conexión.');
  login.disabled=true;
  const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/dinofit/',scopes:'email profile'}});
  if(error){saveMessage('No se pudo abrir Google.');login.disabled=false}
 };
 retry.onclick=async()=>{
  if(!db)return;const {data,error}=await db.auth.getSession();
  if(error)return saveMessage('No se pudo recuperar la sesión.');
  if(data?.session)await loadAccount(data.session.user);else login.hidden=false;
 };
 if(!window.supabase){saveMessage('No se ha podido cargar Supabase. Comprueba tu conexión.');login.hidden=false;return;}
 db=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 db.auth.onAuthStateChange((event,session)=>setTimeout(()=>{
  if(session)loadAccount(session.user);
  else if(event==='SIGNED_OUT'){resetSession();login.hidden=false;saveMessage('Inicia sesión con Google.')}
 },0));
 try{
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  if(data?.session)await loadAccount(data.session.user);
  else{login.hidden=false;saveMessage(notice||'Entra con Google para consultar tu seguimiento.')}
 }catch(e){login.hidden=false;saveMessage('No se pudo recuperar tu sesión. Inténtalo de nuevo.')}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
else boot();
