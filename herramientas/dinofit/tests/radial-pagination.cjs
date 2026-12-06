const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const source=fs.readFileSync(require.resolve('../app-ui.js'),'utf8');
const listener=source.match(/document\.addEventListener\('click',event=>\{\r?\n const card=document\.querySelector\('\.df-radial-live:not\(\[inert\]\)'\);[\s\S]*?\r?\n\}\);/)?.[0];
assert.ok(listener,'find the delegated outside radial click listener');

test('Más stays open even when its original button was removed during the click',()=>{
 let click,dismissed=0;
 const card={contains:()=>false};
 vm.runInNewContext(listener,{
  document:{querySelector:()=>card,addEventListener:(_type,fn)=>{click=fn}},
  dismissDinoRadial:node=>{assert.equal(node,card);dismissed++}
 });
 const detached={closest:()=>null};
 click({target:detached,composedPath:()=>[detached,card]});
 assert.equal(dismissed,0,'a tap on the original Más button does not dismiss the menu');
 click({target:detached,composedPath:()=>[detached]});
 assert.equal(dismissed,1,'an actual outside tap still dismisses it');
 const modalButton={closest:()=>({})};
 click({target:modalButton,composedPath:()=>[modalButton]});
 assert.equal(dismissed,1,'clicks in another modal keep the existing behavior');
});
