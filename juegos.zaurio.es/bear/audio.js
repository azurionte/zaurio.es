// Original, procedural Bear With Me soundscape. No audio downloads or service requests.
// One lazy Web Audio graph, shared by menu, solo and multiplayer; audio does not affect race rules.
const PREF='bear-with-me.sound-muted';
const HZ=n=>440*Math.pow(2,(n-69)/12);
const pick=(a,b)=>a+Math.random()*(b-a);
const lobbyBeat=60/88;
const raceBeat=60/116;
// Original 16-bar woodland theme: finger-plucked strings, mellow pads and a sparse celesta melody.
// Chords and melody are deliberately unhurried; no recognizable borrowed musical material.
const lobbyTheme=[
 {bass:50,ch:[62,66,69,76],mel:[[.5,81],[1.75,78],[3.25,76]]},
 {bass:47,ch:[59,62,66,73],mel:[[.25,78],[1.5,74],[3,73]]},
 {bass:43,ch:[55,62,67,71],mel:[[.75,74],[2,79],[3.4,78]]},
 {bass:45,ch:[57,64,69,74],mel:[[.5,76],[2.5,73]]},
 {bass:50,ch:[62,66,69,73],mel:[[.5,81],[1.25,83],[2.75,78]]},
 {bass:42,ch:[54,61,66,69],mel:[[.25,76],[1.7,73],[3.2,74]]},
 {bass:43,ch:[55,62,67,74],mel:[[.75,79],[2.25,78],[3.15,74]]},
 {bass:45,ch:[57,61,64,71],mel:[[.5,76],[2.2,73],[3.6,69]]},
 {bass:47,ch:[59,62,66,73],mel:[[.5,74],[1.75,78],[3.25,81]]},
 {bass:43,ch:[55,59,62,69],mel:[[.5,79],[2.5,76]]},
 {bass:50,ch:[62,66,69,74],mel:[[.2,78],[1.5,74],[3,76]]},
 {bass:45,ch:[57,61,69,73],mel:[[.75,81],[2.2,76],[3.2,73]]},
 {bass:43,ch:[55,62,67,71],mel:[[.5,74],[1.75,79],[3.25,81]]},
 {bass:42,ch:[54,61,66,74],mel:[[.5,78],[2,76],[3.5,74]]},
 {bass:45,ch:[57,64,69,74],mel:[[.75,73],[2.5,76]]},
 {bass:50,ch:[62,66,69,76],mel:[[.75,74],[2.25,69]]},
];
// Original second theme: an adventurous, buoyant E-centred pulse, differently paced and scored.
// Short plucked rhythms and warm rising motifs stand apart from the leisurely lobby music.
const raceTheme=[
 {bass:40,ch:[52,55,59,64],mel:[[.5,71],[1.5,74],[2.25,76],[3.25,79]]},
 {bass:43,ch:[55,59,62,69],mel:[[.25,78],[1.25,74],[2.5,71],[3.5,74]]},
 {bass:38,ch:[50,57,62,66],mel:[[.5,69],[1.5,74],[2.25,78],[3.25,76]]},
 {bass:45,ch:[57,61,64,69],mel:[[.25,73],[1.25,76],[2.75,81],[3.5,78]]},
 {bass:47,ch:[59,62,66,69],mel:[[.5,74],[1.25,78],[2,81],[3.25,78]]},
 {bass:36,ch:[48,55,60,67],mel:[[.25,76],[1,79],[2.25,83],[3.5,79]]},
 {bass:38,ch:[50,57,62,69],mel:[[.5,74],[1.5,76],[2.5,78],[3.25,81]]},
 {bass:40,ch:[52,59,64,67],mel:[[.25,79],[1.25,76],[2.5,71],[3.5,67]]},
 {bass:40,ch:[52,55,59,66],mel:[[.75,71],[1.75,76],[2.5,79],[3.25,83]]},
 {bass:43,ch:[55,59,62,69],mel:[[.25,81],[1.5,79],[2.25,74]]},
 {bass:45,ch:[57,61,64,69],mel:[[.5,73],[1.25,76],[2,81],[3.5,83]]},
 {bass:47,ch:[59,62,66,69],mel:[[.25,81],[1.5,78],[2.75,74],[3.5,76]]},
 {bass:36,ch:[48,55,60,67],mel:[[.5,79],[1.5,76],[2.25,72],[3.25,76]]},
 {bass:43,ch:[55,59,62,67],mel:[[.25,74],[1.75,79],[2.5,83],[3.25,81]]},
 {bass:38,ch:[50,57,62,66],mel:[[.5,78],[1.5,74],[2.5,69],[3.25,74]]},
 {bass:40,ch:[52,55,59,64],mel:[[.25,76],[1.5,79],[2.75,76],[3.5,71]]},
];
function readPref(){try{return localStorage.getItem(PREF)==='1'}catch{return false}}
function persist(value){try{localStorage.setItem(PREF,value?'1':'0')}catch{}}
function ease(param,value,at,seconds=.14){
 try{param.cancelScheduledValues(at);param.setTargetAtTime(value,at,Math.max(.01,seconds/3));}catch{param.value=value;}
}
export function createAudio(toggle){
 let ctx=null, master=null, ambience=null, music=null, effects=null, windGain=null, riverGain=null, windLow=null, windHigh=null, noise=null;
 let musicChannel=null,musicMode='lobby',cinematicIntro=false;
 let muted=readPref(), unavailable=false, disconnected=false, scene='menu', biome='forest', ticker=null,suspendTimer=null,
     nextMusic=0,musicBar=0,nextBird=0,previous=null,footDistance=0,lastFoot=0,lastCue={};
 let unlockPromise=null,sessionTypeBefore=null;
 const hidden=()=>document.hidden;
 const running=()=>!!ctx&&ctx.state==='running'&&!muted&&!hidden()&&!unavailable;
 const makeGain=(volume=1)=>{const g=ctx.createGain();g.gain.value=volume;return g;};
 const refreshToggle=()=>{
  if(!toggle)return;
  toggle.setAttribute('aria-pressed',String(muted));
  const needsActivation=!running();
  toggle.classList.toggle('is-muted',muted||unavailable||needsActivation);
  const label=unavailable?'Sonido no disponible':muted||needsActivation?'Activar sonido':'Silenciar sonido';
  toggle.title=label;toggle.setAttribute('aria-label',label);
  if(unavailable)toggle.disabled=true;
 };
 refreshToggle();
 const mix=()=>{
  if(!ctx)return;
  const t=ctx.currentTime, racing=scene==='hud', snow=biome==='snow', river=biome==='river', desert=biome==='desert';
  ease(master.gain,muted||hidden()?0:disconnected?.38:.93,t,.22);
  ease(music.gain,disconnected?.24:racing?(cinematicIntro?.58:.84):scene==='results'?.71:.84,t,.6);
  ease(ambience.gain,racing?.39:scene==='results'?.25:.36,t,.6);
  ease(effects.gain,disconnected?.20:.78,t,.25);
  // Dry air has less low rumble and a quieter, slightly brighter texture.
  ease(windGain.gain,desert?(racing?.105:.09):snow?.18:racing?.15:.12,t,.6);
  ease(windLow.frequency,desert?980:740,t,.6);
  ease(windHigh.frequency,desert?165:85,t,.6);
  ease(riverGain.gain,river?.16:0,t,.6);
 };
 function init(){
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC){unavailable=true;refreshToggle();return false;}
  try{
   ctx=new AC();
   master=makeGain(0);music=makeGain(.20);ambience=makeGain(.22);effects=makeGain(.40);
   music.connect(master);ambience.connect(master);effects.connect(master);
   musicChannel=newMusicChannel(1);
   const compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-16;compressor.knee.value=12;compressor.ratio.value=3;compressor.attack.value=.012;compressor.release.value=.15;
   master.connect(compressor).connect(ctx.destination);
   // One small looping noise sample. The wind has two broad filtered bands and a slow gust modulation.
   const n=Math.floor(ctx.sampleRate*3),data=new Float32Array(n);let drift=0;
   for(let i=0;i<n;i++){const w=Math.random()*2-1;drift=(drift+.065*w)/1.065;data[i]=w*.38+drift*2.35;}
   const cross=Math.min(2048,n/8)|0;
   for(let i=0;i<cross;i++){const a=i/(cross-1);data[n-cross+i]=data[n-cross+i]*(1-a)+data[cross-1-i]*a;}
   noise=ctx.createBuffer(1,n,ctx.sampleRate);noise.getChannelData(0).set(data);
   const src=ctx.createBufferSource(),low=windLow=ctx.createBiquadFilter(),low2=windHigh=ctx.createBiquadFilter();
   src.buffer=noise;src.loop=true;
   low.type='lowpass';low.frequency.value=740;low.Q.value=.42;
   low2.type='highpass';low2.frequency.value=85;low2.Q.value=.32;
   windGain=makeGain(.13);
   src.connect(low2).connect(low).connect(windGain).connect(ambience);
   // Slow, non-musical gusts. No frequency modulation near the listeners' ears.
   const gust=ctx.createOscillator(),gustAmount=makeGain(65);gust.type='sine';gust.frequency.value=.11;gust.connect(gustAmount).connect(low.frequency);gust.start();
   const stream=ctx.createBiquadFilter();stream.type='bandpass';stream.frequency.value=1550;stream.Q.value=.55;
   riverGain=makeGain(0);src.connect(stream).connect(riverGain).connect(ambience);src.start();
   ctx.onstatechange=()=>{if(ctx?.state==='running'&&!muted&&!hidden()){mix();startTicker();}else stopTicker();refreshToggle();};
   mix();return true;
  }catch{try{ctx?.close()?.catch(()=>{});}catch{}ctx=null;unavailable=true;refreshToggle();return false;}
 }
 function startTicker(){
  if(!running()||ticker!==null)return;
  if(!nextMusic||nextMusic<ctx.currentTime-.3)nextMusic=ctx.currentTime+.12;
  if(!nextBird||nextBird<ctx.currentTime-.5)nextBird=ctx.currentTime+(biome==='desert'?pick(10,18):pick(2,5));
  ticker=setInterval(schedule,120);schedule();
 }
 function stopTicker(){if(ticker!==null){clearInterval(ticker);ticker=null;}}
 function mediaPlayback(){
  // Safari's automatic/ambient Web Audio route respects the iPhone's silent switch.
  // This is intentional game media after a genuine tap, not a notification sound.
  try{const session=navigator.audioSession;if(session){if(sessionTypeBefore===null)sessionTypeBefore=session.type;session.type='playback';}}catch{}
 }
 function releaseMediaPlayback(){
  try{const session=navigator.audioSession;if(session&&sessionTypeBefore!==null&&session.type==='playback')session.type=sessionTypeBefore;}catch{}sessionTypeBefore=null;
 }
 async function unlock(fromGesture=false){
  if(muted||hidden()||unavailable)return false;
  clearTimeout(suspendTimer);suspendTimer=null;
  if(fromGesture)mediaPlayback();
  if(!ctx&&!init())return false;
  if(ctx.state==='running'){mix();startTicker();refreshToggle();return true;}
  // An early touch pointerdown, or a background resume, can hang forever in Safari.
  // Never let that promise prevent a later trusted touchend/pointerup/click from
  // calling resume directly during the actual transient user activation.
  if(unlockPromise&&!fromGesture)return unlockPromise;
  let attempt;
  try{
   const resumed=ctx.resume();
   attempt=Promise.race([Promise.resolve(resumed),new Promise(resolve=>setTimeout(resolve,900))]).then(()=>{if(running()){mix();startTicker();}refreshToggle();return running();},()=>{refreshToggle();return false;});
   unlockPromise=attempt;return await attempt;
  }catch{refreshToggle();return false;}finally{if(unlockPromise===attempt)unlockPromise=null;}
 }
 function quiet(suspend=true){
  if(!ctx)return;stopTicker();ease(master.gain,0,ctx.currentTime,.11);clearTimeout(suspendTimer);
  if(suspend)suspendTimer=setTimeout(()=>{if(ctx&&(muted||hidden())){if(ctx.state==='running')ctx.suspend().catch(()=>{});releaseMediaPlayback();refreshToggle();}},180);
 }
 function mute(value){
  muted=!!value;persist(muted);refreshToggle();
  if(muted)quiet();else unlock(true).then(ok=>{if(ok)cue('menu');});
 }
 function newMusicChannel(volume=0){
  const gain=makeGain(volume);gain.connect(music);return {gain,voices:new Set()};
 }
 function switchTheme(mode){
  if(mode===musicMode)return;musicMode=mode;musicBar=0;
  if(!ctx||!music)return;
  // Each transition has its own fading channel. Previously scheduled notes cannot reappear
  // if the player changes screens again while the old arrangement is fading out.
  const at=ctx.currentTime,old=musicChannel;
  if(old){ease(old.gain.gain,0,at,.13);for(const voice of old.voices){try{voice.stop(at+.29);}catch{}}
   setTimeout(()=>{try{old.gain.disconnect();}catch{}},420);
  }
  musicChannel=newMusicChannel(0);ease(musicChannel.gain.gain,1,at,.20);
  nextMusic=at+.08;if(running())schedule();
 }
 function setScene(value){if(value===scene)return;scene=value;switchTheme(value==='hud'?'race':'lobby');mix();}
 function setBiome(value){
  if(!['forest','river','snow','desert'].includes(value)||value===biome)return;
  const wasDesert=biome==='desert';biome=value;
  // Do not carry a dense woodland bird schedule across a desert boundary.
  if(ctx&&(wasDesert||biome==='desert'))nextBird=ctx.currentTime+(biome==='desert'?pick(10,18):pick(2,5));
  mix();
 }
 function setDisconnected(value){value=!!value;if(disconnected===value)return;disconnected=value;previous=null;footDistance=0;mix();}
 function resetState(){previous=null;footDistance=0;lastCue={};lastFoot=0;cinematicIntro=false;setDisconnected(false);mix();}
 function pan(destination,value=0){
  if(typeof ctx.createStereoPanner!=='function')return destination;
  const p=ctx.createStereoPanner();p.pan.value=value;p.connect(destination);return p;
 }
 // Safe voice lifetime: a single envelope with attack and release; ended sources disconnect themselves.
 function tone(bus,freq,t,duration,volume,type='sine',endFreq=freq,attack=.012,release=.11,panning=0){
  if(!ctx||ctx.state!=='running')return;
  const o=ctx.createOscillator(),g=makeGain(.0001),p=pan(bus,panning),owner=bus===musicChannel?.gain?musicChannel:null;
  if(owner)owner.voices.add(o);
  o.type=type;o.frequency.setValueAtTime(Math.max(28,freq),t);
  if(endFreq!==freq)o.frequency.exponentialRampToValueAtTime(Math.max(28,endFreq),t+Math.max(.018,duration*.82));
  const a=Math.max(.006,Math.min(attack,duration*.45)),r=Math.max(.015,Math.min(release,duration*.75));
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),t+a);
  g.gain.setValueAtTime(Math.max(.0002,volume),Math.max(t+a,t+duration-r));
  g.gain.exponentialRampToValueAtTime(.0001,t+duration);
  o.connect(g).connect(p);o.start(t);o.stop(t+duration+.018);
  o.onended=()=>{owner?.voices.delete(o);try{o.disconnect();g.disconnect();if(p!==bus)p.disconnect();}catch{}};
 }
 function pluck(bus,n,t,vol,side=0,length=.9){
  // Two very quiet partials create a mellow wooden / celesta-like attack.
  tone(bus,HZ(n),t,length,vol,'sine',HZ(n),.014,length*.94,side);
  tone(bus,HZ(n)*2.003,t,length*.56,vol*.16,'sine',HZ(n)*2.003,.009,length*.5,side);
 }
 function scheduleLobby(bus,t,bar){
  const beat=lobbyBeat,chord=lobbyTheme[bar%lobbyTheme.length],s=bar%2?.1:-.1;
  tone(bus,HZ(chord.bass),t,2.52*beat,.075,'sine',HZ(chord.bass),.17,.64,0);
  for(let i=0;i<chord.ch.length-1;i++){
   const n=chord.ch[i]-12;
   tone(bus,HZ(n),t+i*.035,3.8*beat,.031,'triangle',HZ(n),.48,.63,(i-1)*.20);
  }
  const pattern=bar%4===3?[0,2,1,3]:[0,1,2,1];
  [0,.9,1.9,2.9].forEach((b,i)=>pluck(bus,chord.ch[pattern[i]],t+b*beat,.062,i%2?s:-s,.76));
  chord.mel.forEach(([b,n],i)=>pluck(bus,n,t+b*beat,.049,i%2?.26:-.26,.98));
 }
 function scheduleRace(bus,t,bar){
  const beat=raceBeat,chord=raceTheme[bar%raceTheme.length],s=bar%2?.17:-.17;
  // A soft low pulse on two and four; no harsh percussion or extra noise.
  [0,2].forEach(b=>tone(bus,65,t+b*beat,.17,.028,'sine',48,.012,.14));
  [0,1.5,2.5,3.5].forEach((b,i)=>tone(bus,HZ(chord.bass+(i===2?12:0)),t+b*beat,.36*beat,.083,'sine',HZ(chord.bass+(i===2?12:0)),.016,.14,0));
  for(let i=0;i<chord.ch.length-1;i++)tone(bus,HZ(chord.ch[i]),t+i*.025,3.65*beat,.029,'triangle',HZ(chord.ch[i]),.25,.48,(i-1)*.19);
  const pattern=bar%2?[2,0,1,3,2,1]:[0,2,1,2,3,1];
  [0,.5,1.25,2,2.75,3.5].forEach((b,i)=>pluck(bus,chord.ch[pattern[i]]+12,t+b*beat,.079,i%2?s:-s,.31));
  chord.mel.forEach(([b,n],i)=>pluck(bus,n,t+b*beat,.083,i%2?.20:-.20,.69));
 }
 function bird(t){
  if(biome==='desert'){
   // An occasional distant, low dry-land bird call rather than forest chatter.
   const f=pick(1050,1580),side=pick(-.75,.75);
   tone(ambience,f,t,.12,.048,'sine',f*1.16,.025,.085,side);
   if(Math.random()<.30)tone(ambience,f*.95,t+.24,.105,.032,'sine',f*.88,.02,.07,side);
   return;
  }
  if(biome==='snow'&&Math.random()<.57)return;
  const base=pick(1500,2350),side=pick(-.75,.75),n=Math.random()<.65?2:3;
  for(let i=0;i<n;i++){
   const dt=i*pick(.14,.20),f=base*pick(.90,1.10);
   tone(ambience,f,t+dt,.085,.10,'sine',f*1.52,.012,.048,side);
   tone(ambience,f*1.58,t+dt+.065,.11,.053,'sine',f*.88,.013,.075,side);
  }
 }
 function schedule(){
  if(!running())return;
  const t=ctx.currentTime;
  // Schedule only a modest lookahead and skip stale slots after foregrounding.
  if(nextMusic<t-.3)nextMusic=t+.10;
  if(nextMusic<t+.25&&musicChannel){const isRace=musicMode==='race';(isRace?scheduleRace:scheduleLobby)(musicChannel.gain,nextMusic,musicBar++);nextMusic+=4*(isRace?raceBeat:lobbyBeat);}
  if(nextBird<t-.5)nextBird=t+(biome==='desert'?pick(10,18):.8);
  if(nextBird<t+.22){bird(nextBird);nextBird+=biome==='desert'?pick(14,24):pick(biome==='snow'?8:4.7,biome==='river'?12:10.5);}
 }
 function noiseHit(t,dur,volume,frequency=650,type='lowpass',side=0){
  if(!noise||!running())return;
  const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=makeGain(.0001),p=pan(effects,side);
  s.buffer=noise;f.type=type;f.frequency.value=frequency;f.Q.value=.45;
  g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.018);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
  s.connect(f).connect(g).connect(p);s.start(t,pick(0,1.8),dur+.025);
  s.onended=()=>{try{s.disconnect();f.disconnect();g.disconnect();if(p!==effects)p.disconnect();}catch{}};
 }
 const note=(n,t,d,v,side=0)=>tone(effects,HZ(n),t,d,v,'sine',HZ(n),.012,d*.82,side);
 function cue(name,side=0){
  if(!running())return;
  const t=ctx.currentTime+.005, throttle=name==='foot'?.16:name==='menu'?.10:.12;
  if(t-(lastCue[name]??-10)<throttle)return;lastCue[name]=t;
  switch(name){
   case 'menu':note(79,t,.085,.11);note(83,t+.025,.11,.06);break;
   case 'move':noiseHit(t,.14,.15,820,'bandpass',side);note(62,t,.09,.055,side);break;
   case 'foot':
    if(biome==='desert'){
     noiseHit(t,.15,.058,1250,'bandpass',side);tone(effects,84,t,.078,.026,'sine',62,.012,.048,side);
    }else{
     noiseHit(t,.12,.064,biome==='snow'?1400:biome==='river'?780:560,'bandpass',side);tone(effects,92,t,.085,.035,'sine',66,.012,.05,side);
    }
    break;
   case 'jump':noiseHit(t,.23,.09,1150,'bandpass');tone(effects,270,t,.22,.115,'sine',460,.02,.14);break;
   case 'land':noiseHit(t,.17,.10,510);tone(effects,112,t,.12,.065,'sine',70,.012,.07);break;
   case 'squirrelReady':note(86,t,.135,.11);note(90,t+.09,.15,.09);break;
   case 'squirrel':noiseHit(t,.19,.09,1600,'bandpass');tone(effects,870,t+.014,.095,.105,'sine',1280,.01,.065);tone(effects,1020,t+.12,.14,.085,'sine',560,.015,.095);break;
   case 'fish':note(83,t,.14,.085);note(86,t+.052,.18,.07);break;
   case 'bump':noiseHit(t,.19,.12,390);break;
   case 'count':note(69,t,.16,.09);break;
   case 'go':note(76,t,.18,.09);note(81,t+.10,.23,.07);break;
   case 'finish':note(74,t,.30,.075);note(78,t+.13,.34,.075);note(81,t+.28,.5,.065);break;
   case 'fall':tone(effects,195,t,.34,.09,'sine',105,.035,.23);break;
  }
 }
 function sync(state,me){
  if(!state||!me)return;setBiome(state.biome);
  const current={id:me.id,mapNumber:state.mapNumber??1,phase:state.phase,elapsed:state.elapsed||0,countdown:Math.ceil(state.countdown||0),lane:me.lane||0,y:me.y||0,dist:me.distance||0,score:me.score||0,inv:me.inventory||0,status:me.status};
  const old=previous;previous=current;
  // The camera introduction occupies the first three of the six countdown seconds.
  // Keep the existing race arrangement flowing, but let the forest breathe before 3-2-1.
  const intro=current.phase==='countdown'&&current.countdown>3;
  if(intro!==cinematicIntro){cinematicIntro=intro;mix();}
  // A new map is a new position/inventory baseline, never a pickup, penalty or fall.
  if(!old||old.id!==current.id||old.mapNumber!==current.mapNumber||current.elapsed<old.elapsed-.05||disconnected||hidden()){
   footDistance=0;return;
  }
  if(current.phase==='countdown'){
   if(current.countdown>=1&&current.countdown<=3&&(old.phase!=='countdown'||current.countdown<old.countdown))cue('count');
   footDistance=0;return;
  }
  if(current.phase==='racing'&&old.phase==='countdown'){
   if(current.status==='racing')cue('go');
   footDistance=0;return;
  }
  if(current.status!=='racing'&&old.status==='racing'){
   cue(current.status==='finished'?'finish':'fall');footDistance=0;return;
  }
  if(current.phase!=='racing'||current.status!=='racing')return;
  if(current.lane!==old.lane)cue('move',Math.sign(current.lane-old.lane)*.4);
  if(current.y>.12&&old.y<=.12)cue('jump');
  if(current.y<=.12&&old.y>.12)cue('land');
  if(current.inv>old.inv)cue('squirrelReady');
  if(current.inv<old.inv)cue('squirrel');
  if(current.score>old.score)cue('fish');else if(current.score<old.score)cue('bump');
  const moved=current.dist-old.dist;
  if(moved>0&&moved<8&&current.y<.12&&old.y<.12){
   footDistance+=moved;const now=ctx?.currentTime||0;
   if(footDistance>4.1&&now-lastFoot>.27){footDistance%=4.1;lastFoot=now;cue('foot',current.lane*.22);}
  }else footDistance=0;
 }
 function gesture(e){
  if(!e.isTrusted||e.target?.closest?.('#soundToggle')||e.repeat)return;
  if(e.type==='keydown'&&['Shift','Control','Meta','Alt','Escape'].includes(e.key))return;
  if(e.type==='pointerdown'&&e.pointerType!=='mouse')return;
  if(e.type==='pointerup'&&e.pointerType==='mouse')return;
  unlock(true);
 }
 document.addEventListener('pointerdown',gesture,{capture:true,passive:true});
 document.addEventListener('pointerup',gesture,{capture:true,passive:true});
 document.addEventListener('touchend',gesture,{capture:true,passive:true}); // iOS fallback, still a genuine gesture
 document.addEventListener('keydown',gesture,true);
 document.addEventListener('click',e=>{
  if(!e.isTrusted||e.target?.closest?.('#soundToggle'))return;
  const b=e.target?.closest?.('button,a');
  if(b?.disabled||!b||b.closest('#hud')){unlock(true);return;}
  unlock(true).then(ok=>{if(ok)cue('menu');});
 },true);
 document.addEventListener('change',e=>{if(e.isTrusted&&e.target?.matches?.('#menu select,#menu input[type=color]'))unlock(true).then(ok=>{if(ok)cue('menu');});});
 document.addEventListener('visibilitychange',()=>{
  previous=null;footDistance=0;
  if(hidden())quiet();else if(ctx&&!muted)unlock();
 });
 addEventListener('pagehide',()=>{if(ctx){quiet(false);ctx.suspend().catch(()=>{});releaseMediaPlayback();}});
 addEventListener('pageshow',()=>{if(ctx&&!muted&&!hidden())unlock();});
 if(toggle)toggle.addEventListener('click',e=>{if(!e.isTrusted)return;if(muted){mute(false);return;}if(!running()){unlock(true).then(ok=>{if(ok)cue('menu');});return;}mute(true);});
 return {setScene,setBiome,setDisconnected,resetState,sync,cue,unlock};
}
