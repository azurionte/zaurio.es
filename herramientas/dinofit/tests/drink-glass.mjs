import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
test('the shared glass starts at 250 ml, changes by 50 and saves original pantry units once', () => {
 const foods = JSON.parse(read('index.html').match(/id="catalog-data" type="application\/json">([^<]+)/)[1]).foods;
 const strawberry = {id:'mercadona-12753',name:'Bebida láctea sabor fresa y plátano',unit:'g',kcal:48.4};
 const byId = Object.fromEntries([...foods,strawberry].map(f => [f.id,f]));
 const el = {};
 let rendered, saved = [], stock = 1000;
 const ctx = vm.createContext({document:{readyState:'loading',addEventListener(){}},food:id=>byId[id],
  locale:String,$:id=>el[id]??= { setAttribute(key,val){this[key]=val} },$$:()=>[],
  selectedDate:'2026-12-03',pantry2Stock:()=>({known:true,qty:stock}),
  pantry2HasStock:parts=>parts.every(([,qty])=>qty<=stock),
  logTotal:parts=>parts.reduce((sum,p)=>sum+p.kcal,0),openModalType:'',
  makePart:(foodId,qty)=>({foodId,qty,kcal:byId[foodId].kcal*qty/100}),
  inferFoodMeal:()=> 'Merienda',formEntryId:null});
 vm.runInContext(read('app-events.js'),ctx);
 vm.runInContext('renderModal = (title, body) => capture(title,body); saveFoodEntry = payload => save(payload);',Object.assign(ctx,{capture:(title,body)=>{rendered={title,body}},save:p=>saved.push(p)}));
 const run = text => vm.runInContext(text,ctx);
 for(const id of ['cacaolat-0','cola','milk','yogurt-berries','mercadona-12753']){
  run('openDrinkGlass(food('+JSON.stringify(id)+'))');
  assert.match(rendered.body,/250 ml/);
  assert.match(rendered.body,/Restar 50 ml/);
  run('adjustDrinkGlass(50)');
  assert.equal(el['#drink-amount'].textContent,'300 ml');
  run('saveDrinkGlass(); saveDrinkGlass()');
  assert.equal(saved.at(-1).parts[0].foodId,id);
  assert.equal(saved.at(-1).parts[0].qty,300);
 }
 assert.equal(saved.length,5);
 assert.equal(run("drinkStockUnitsPerMl(food('coffee'))"),null);
 assert.equal(run("drinkStockUnitsPerMl(food('activia-cereales'))"),null);
 assert.equal(run("drinkStockUnitsPerMl({name:'Agua',category:'drinks',unit:'ml'})"),1);
 stock=150;
 run("openDrinkGlass(food('yogurt-berries')); saveDrinkGlass()");
 assert.equal(saved.length,5);
 assert.equal(el['#drink-glass']['aria-disabled'],'true');
 run('adjustDrinkGlass(-50); adjustDrinkGlass(-50); saveDrinkGlass()');
 assert.equal(saved.at(-1).parts[0].qty,150);
});
