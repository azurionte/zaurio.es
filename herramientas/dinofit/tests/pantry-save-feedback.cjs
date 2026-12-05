'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const pantry=fs.readFileSync(path.join(__dirname,'../app-pantry-v3.js'),'utf8');
assert.match(pantry,/closeModal\(\);announceDinoStockChange\(mode\)/);
const writes=[],notices=[];
const toast=message=>{notices.push(message);toast.token={}};
const ctx=vm.createContext({
 toast,structuredClone,validateState(){},render(){},$(){return null;},
 setTimeout(){return 1},clearTimeout(){},
 account:{id:'fixture'},state:{},activeView:'pantry',authEpoch:1,revision:0,
 saveTimeout:null,savePromise:null,saveError:'',dirty:false,saving:false,
 changeCount:0,conflict:false,purchaseWriteBusy:false,
 db:{from(){return {update(){return this},eq(){return this},select(){
  return new Promise(resolve=>writes.push(resolve));
 }}}}
});
const start=app.indexOf('let dinoStockNotice=null;');
const end=app.indexOf('/* Purchase saves are scoped mutations',start);
vm.runInContext(app.slice(start,end),ctx);
const success=revision=>({data:[{revision}]});
const assertMessage=pattern=>assert.match(notices.at(-1),pattern);
(async()=>{
 ctx.announceDinoStockChange('count');assertMessage(/Pendiente/);
 let first=ctx.persistNow();assertMessage(/Pendiente/);
 writes.shift()(success(1));assert.equal(await first,true);assertMessage(/Inventario guardado/);
 ctx.announceDinoStockChange('purchase');
 first=ctx.persistNow();
 ctx.announceDinoStockChange('count');
 writes.shift()(success(2));await first;assertMessage(/Pendiente/);
 first=ctx.persistNow();writes.shift()(success(3));await first;assertMessage(/Inventario guardado/);
 ctx.announceDinoStockChange('purchase');
 first=ctx.persistNow();writes.shift()({error:new Error('mock offline')});assert.equal(await first,false);assertMessage(/No se guardó/);
 ctx.announceDinoStockChange('purchase');
 first=ctx.persistNow();ctx.activeView='day';toast('Aviso de otra pantalla.');
 writes.shift()(success(4));await first;assertMessage(/otra pantalla/);
 ctx.activeView='pantry';ctx.announceDinoStockChange('purchase');
 first=ctx.persistNow();writes.shift()({data:[]});await first;assertMessage(/otro dispositivo/);
 ctx.conflict=false;ctx.announceDinoStockChange('purchase');
 first=ctx.persistNow();ctx.authEpoch++;toast('Otra sesión.');
 writes.shift()(success(5));assert.equal(await first,false);assertMessage(/Otra sesión/);
 console.log('PASS Despensa: confirmation waits for persistence, rapid edits, failure, conflict, navigation, account change');
})().catch(err=>{console.error(err);process.exit(1)});
