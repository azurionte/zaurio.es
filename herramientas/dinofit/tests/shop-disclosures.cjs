const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const chromium=require('playwright')[process.env.DINO_ENGINE||'chromium'];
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
 const port=await listen();
 const browser=await chromium.launch({executablePath:process.env.DINOFIT_CHROME||undefined,
  args:process.env.DINO_ENGINE==='webkit'?[]:['--no-sandbox']});
 try{
 for(const reducedMotion of ['no-preference','reduce']){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/cdn.jsdelivr.net/**',route=>route.fulfill({contentType:'application/javascript',body:
   "window.supabase={createClient:()=>({auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}})}})};"}));
  await page.goto('http://127.0.0.1:'+port+'/dinofit/',{waitUntil:'domcontentloaded'});
  await page.evaluate(()=>{
   account={id:'synthetic',user_metadata:{}};state=defaultDocument(account);
   state.shoppingPlan={orders:[{id:'sample',orderDate:'2026-04-15',coverStart:'2026-04-21',coverEnd:'2026-05-05',
    purchased:true,items:[{id:'item',name:'Avena de prueba',qty:1,cents:100}]}]};
   document.querySelector('#authGate').hidden=true;document.querySelector('#privatePage').hidden=false;
   activeView='compra';render();
  });
  await page.getByRole('button',{name:'Planificar compra'}).tap();
  const planner=page.locator('#compra-dialog');
  const period=planner.locator('.compra-period');
  const exercise=async details=>{
   assert.equal(await details.evaluate(el=>el.open),false);
   if(reducedMotion==='reduce'){
    await details.locator('summary').press('Enter');
    assert.equal(await details.evaluate(el=>el.open&&el.getAnimations({subtree:true}).length===0),true);
    await details.locator('summary').press('Space');
    assert.equal(await details.evaluate(el=>el.open),false);
    return;
   }
   await details.locator('summary').tap();
   await details.evaluate(async el=>{
    const child=el.querySelector('summary').nextElementSibling;
    const animation=child.getAnimations().find(a=>a.id==='dino-shop-disclosure');
    if(!animation)throw Error('Missing opening animation');
    await animation.finished;
   });
   const result=await details.evaluate(async el=>{
    const summary=el.querySelector('summary'),child=summary.nextElementSibling;
    const full=child.offsetHeight;
    child.querySelector('input').focus();summary.click();
    const animation=child.getAnimations()[0],duration=animation.effect.getTiming().duration;
    const focus=document.activeElement===summary,closingInert=child.inert;
    animation.currentTime=duration/2;
    const middle=child.offsetHeight;
    summary.click();
    const reverseIsSame=child.getAnimations()[0]===animation,delta=Math.abs(child.offsetHeight-middle);
    const reopenedInteractive=!child.inert;
    await animation.finished;
    return {full,middle,focus,closingInert,reverseIsSame,delta,reopenedInteractive,open:el.open};
   });
   assert.ok(result.middle>0&&result.middle<result.full,JSON.stringify(result));
   assert.ok(result.focus&&result.closingInert&&result.reverseIsSame&&result.delta<=1&&result.reopenedInteractive&&result.open,JSON.stringify(result));
   await details.locator('summary').press('Space');
   await details.locator('summary').evaluate(async el=>await el.nextElementSibling.getAnimations()[0].finished);
   assert.equal(await details.evaluate(el=>el.open),false);
   assert.ok(await details.locator('summary').isVisible());
  };
  await exercise(period);
  const oldDate=await planner.locator('input[name=coverStart]').inputValue();
  await planner.getByRole('button',{name:'Añadir producto',exact:true}).tap();
  const catalog=page.locator('#compra-catalog-dialog');
  const manual=catalog.locator('.compra-catalog-manual');
  await exercise(manual);
  await manual.locator('summary').press('Enter');
  await manual.locator('input[name=nombre]').fill('Borrador de catálogo');
  await manual.locator('summary').press('Space');
  await manual.locator('summary').press('Enter');
  assert.equal(await manual.locator('input[name=nombre]').inputValue(),'Borrador de catálogo');
  await page.keyboard.press('Escape');
  await catalog.waitFor({state:'hidden'});
  assert.equal(await planner.locator('input[name=coverStart]').inputValue(),oldDate);
  await page.waitForFunction(()=>document.activeElement?.dataset.shop==='add');
  // Empty catalogue retains its native initially-open manual section.
  await page.evaluate(()=>{state.shoppingPlan={orders:[]};document.querySelector('#compra-order [data-shop=add]').click()});
  assert.equal(await manual.evaluate(el=>el.open&&!el.querySelector('form').inert),true);
  assert.deepEqual(errors,[]);
  console.log('PASS Compra disclosures',process.env.DINO_ENGINE||'chromium',reducedMotion);
  await page.close();
 }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;server.close()});
