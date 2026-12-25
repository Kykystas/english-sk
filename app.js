'use strict';
const $=id=>document.getElementById(id);
const creditToggle=$('site-credit-toggle'),creditArt=$('site-credit-art');
creditToggle?.addEventListener('click',()=>{
  if(!creditArt)return;
  const show=creditArt.hidden;
  creditArt.hidden=!show;
  creditToggle.setAttribute('aria-expanded',String(show));
});
const brand=document.querySelector('a.brand');
brand?.addEventListener('click',e=>{
  if(e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  if(location.hash==='#main')history.replaceState(history.state,'',location.pathname+location.search);
  const main=$('main');main.focus({preventScroll:true});window.scrollTo(0,0);
});

function fitSceneTitle(){
  const title=$('clip-title');if(!title)return;
  titleObserver.disconnect();
  try{
    const text=title.textContent;
    if(title.classList.contains('split-title'))title.replaceChildren(document.createTextNode(text));
    title.classList.remove('split-title');title.style.fontSize='';title.style.minHeight='';
    if(!title.clientWidth)return;
    const wide=matchMedia('(min-width:1000px)').matches;
    const computed=getComputedStyle(title),base=parseFloat(computed.fontSize),lineHeight=computed.lineHeight;
    title.style.whiteSpace='nowrap';
    const required=title.scrollWidth;
    title.style.whiteSpace='';
    const separator=text.indexOf(' · ');
    if(separator>0&&separator<text.length-3&&required>title.clientWidth*1.18){
      title.classList.add('split-title');
      title.replaceChildren(node('span',text.slice(0,separator),'scene-work'),node('span',' · ','sr'),node('span',text.slice(separator+3),'scene-name'));
      return;
    }
    if(wide){
      title.style.minHeight=lineHeight;
      if(required>title.clientWidth)title.style.fontSize=Math.max(24,Math.floor(base*(title.clientWidth-4)/required))+'px';
    }
  }finally{titleObserver.observe(title,{childList:true,characterData:true,subtree:true});}
}
const sourceCredit=$('source-credit'),sourceMore=$('source-credit-more'),sourceCreditWrap=$('source-credit-wrap');
function refreshSourceCredit(reset=false){
  if(!sourceCredit||!sourceMore||!sourceCreditWrap)return;
  sourceCreditWrap.hidden=sourceCredit.hidden;
  const wide=matchMedia('(min-width:1000px)').matches;
  if(reset||!wide||sourceCredit.hidden){sourceCreditWrap.classList.remove('expanded');sourceMore.setAttribute('aria-expanded','false');sourceMore.textContent='Подробнее';}
  if(!wide||sourceCredit.hidden){sourceMore.hidden=true;return;}
  if(sourceCreditWrap.classList.contains('expanded')){sourceMore.hidden=false;return;}
  sourceMore.hidden=true;
  if(sourceCredit.scrollWidth>sourceCredit.clientWidth+1)sourceMore.hidden=false;
}
sourceMore?.addEventListener('click',()=>{
  const expanded=sourceCreditWrap.classList.toggle('expanded');sourceMore.setAttribute('aria-expanded',String(expanded));sourceMore.textContent=expanded?'Свернуть':'Подробнее';
  if(!expanded)refreshSourceCredit();
});
sourceCredit?.addEventListener('focusin',()=>{
  if(!sourceMore.hidden&&!sourceCreditWrap.classList.contains('expanded')){
    sourceCreditWrap.classList.add('expanded');sourceMore.setAttribute('aria-expanded','true');sourceMore.textContent='Свернуть';
  }
});
let compactRaf=0;
function refreshTrainerText(){if(compactRaf)return;compactRaf=requestAnimationFrame(()=>{compactRaf=0;fitSceneTitle();refreshSourceCredit();});}
const titleObserver=new MutationObserver(refreshTrainerText);titleObserver.observe($('clip-title'),{childList:true,characterData:true,subtree:true});
window.addEventListener('resize',refreshTrainerText);document.fonts?.ready.then(refreshTrainerText);refreshTrainerText();

const levels=['A1','A2','B1','B2','C1'];
const safeStore={get(k,d){try{return JSON.parse(localStorage.getItem('english-sk.public.1.'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('english-sk.public.1.'+k,JSON.stringify(v))}catch{}}};
let videos=[],shortCollections=new Map(),video=null,active=null,group=[],level='',category='popular',index=0,drafts=new Map(),cleared=new Set(safeStore.get('done',[])),checked=false;
let heardCurrent=false;
let spell=null,yt=null,ready=false,playing=false,captionReset=false,watchTimer=0,controlsTimer=0,apiTimer=0,initTime=0,spanEnded=false;
let sound=safeStore.get('sound',true),audioCtx=null,notes=0,gradeSound=null;
const key=c=>[c.level,c.id,c.originalStart??c.start,c.originalEnd??c.end].join(':');
const sec=n=>Math.floor(Math.max(0,n)/60)+':'+String(Math.floor(Math.max(0,n)%60)).padStart(2,'0');
const wordsText=n=>n+' '+((n%100>=11&&n%100<=14)?'слов':n%10===1?'слово':n%10>=2&&n%10<=4?'слова':'слов');
const btn=(label,cls)=>{let b=document.createElement('button');b.type='button';b.textContent=label;if(cls)b.className=cls;return b};
function node(tag,s,cls){let n=document.createElement(tag);if(s!==undefined)n.textContent=s;if(cls)n.className=cls;return n}
const baseRates=[.5,.75,1],requestedRates=[.5,.6,.7,.8,.9,1];
const legacyRate=Number(safeStore.get('playback-rate',1));
const storedRates=safeStore.get('playback-rate-by-level',{});
const levelRates=storedRates&&typeof storedRates==='object'&&!Array.isArray(storedRates)?storedRates:{};
const isTrainerRate=r=>Number.isFinite(r)&&r>=.5&&r<=1;
let rateList=requestedRates,playerRates=baseRates,wantedRate=1,rateRequest=null,rateCheck=0,cueTimer=0,playTask=null,seekHold=null,seekDrag=false,pendingCue=null,playWhenReady=null;
const duration=()=>active?Math.max(0,active.end-active.start):0;
const bounded=(n,a,b)=>Math.max(a,Math.min(b,n));
const decSec=n=>Math.max(0,n).toFixed(1).replace('.',',');
const savedVideoVolume=Number(safeStore.get('video-volume',100));
let videoVolume=Number.isFinite(savedVideoVolume)?bounded(Math.round(savedVideoVolume),0,100):100;
let volumeSyncAfter=0;
function bindPlayerControls(){
  const scale=$('clip-seek'),rate=$('clip-rate'),volume=$('clip-volume');
  showRate(wantedRate,false);showVideoVolume();
  const small=matchMedia('(max-width:740px)');
  function orientSliders(){for(const el of [rate,volume])el.setAttribute('aria-orientation',small.matches?'horizontal':'vertical')}
  orientSliders();small.addEventListener('change',orientSliders);
  const adjustRate=()=>{
    const r=rateList[Number(rate.value)];if(!isTrainerRate(r)||!active)return;
    wantedRate=r;levelRates[active.level]=r;safeStore.set('playback-rate-by-level',levelRates);showRate(r);applyRate();
  };
  const adjustVolume=()=>{
    videoVolume=bounded(Math.round(Number(volume.value)),0,100);safeStore.set('video-volume',videoVolume);
    showVideoVolume();applyVideoVolume();
  };
  rate.addEventListener('input',adjustRate);volume.addEventListener('input',adjustVolume);
  const preview=()=>showPosition(Number(scale.value),true);
  scale.addEventListener('pointerdown',()=>{seekDrag=true});
  scale.addEventListener('input',preview);
  scale.addEventListener('change',()=>{seekDrag=false;seekClip(Number(scale.value))});
  scale.addEventListener('pointerup',()=>{seekDrag=false});
  scale.addEventListener('pointercancel',()=>{seekDrag=false;updatePosition()});
  scale.addEventListener('blur',()=>{seekDrag=false});
  scale.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();const step=e.shiftKey?1:.25;
    const pos=e.key==='Home'?0:e.key==='End'?duration():Number(scale.value)+(['ArrowLeft','ArrowDown'].includes(e.key)?-step:step);
    seekClip(pos);
  });
}
function cueArrived(player){
  const q=pendingCue;if(!q||q.player!==player||q.clip!==active)return;
  const time=Number(player.getCurrentTime?.());if(Number.isFinite(time)&&Math.abs(time-q.start)>.65)return;
  clearTimeout(cueTimer);pendingCue=null;refreshRates();applyRate();if(q.play)playAtRate();
}
function makeScale(){
  const n=duration(),scale=$('clip-seek'),bars=active?.peaks;
  scale.max=n.toFixed(3);scale.disabled=true;seekHold=null;seekDrag=false;pendingCue=null;
  $('seek-strip').title=Array.isArray(bars)&&bars.length>1?'Звуковая волна. Нажми или перетащи, чтобы перемотать.':'Шкала времени (не громкость записи). Нажми или перетащи, чтобы перемотать.';
  const count=78,pts=[];
  for(let i=0;i<count;i++){
    const x=(i+.5)*300/count;
    const height=Array.isArray(bars)&&bars.length>1?1+9*bounded(Number(bars[Math.floor(i*bars.length/count)])||0,0,1):(i%10===0?9:i%5===0?6.5:i%2===0?4.5:2.5);
    pts.push('M'+x.toFixed(2)+' '+(12-height).toFixed(2)+'v'+(height*2).toFixed(2));
  }
  $('seek-line').setAttribute('d',pts.join(''));showPosition(0,true);
  clearTimeout(rateCheck);clearTimeout(cueTimer);rateCheck=0;rateRequest=null;playTask=null;refreshRates(false);showVideoVolume();
  $('clip-rate').disabled=$('clip-volume').disabled=true;
}
function closestRate(wanted,list){
  return list.reduce((a,b)=>Math.abs(a-wanted)<=Math.abs(b-wanted)?a:b);
}
function refreshRates(usePlayer=true){
  let offered=[];if(usePlayer){try{offered=yt?.getAvailablePlaybackRates?.()||[]}catch{}}
  playerRates=offered.filter(isTrainerRate);
  if(!playerRates.length)playerRates=baseRates;
  rateList=[...new Set([...requestedRates,...playerRates])].sort((a,b)=>a-b);
  const input=$('clip-rate'),ticks=$('rate-ticks');
  input.max=String(rateList.length-1);
  ticks.replaceChildren(...rateList.map(()=>node('i')));
  showRate(closestRate(wantedRate,playerRates));
}
function showRate(r,confirmed=false){
  if(!Number.isFinite(r)||r<=0)return;
  const input=$('clip-rate'),label=String(r).replace('.',',')+'×',thumb=rateList.indexOf(closestRate(r,rateList));
  const explanation=confirmed&&Math.abs(r-wantedRate)>.005?'Скорость YouTube: '+label+' вместо '+String(wantedRate).replace('.',',')+'×':label;
  input.value=String(thumb);input.setAttribute('aria-valuetext',explanation);$('clip-rate-value').textContent=label;
  input.style.setProperty('--dial-fill',(100*thumb/Math.max(1,rateList.length-1))+'%');
  input.title=explanation===label?'Скорость воспроизведения':explanation;
}
function getRate(p){try{return Number(p.getPlaybackRate?.())}catch{return NaN}}
function applyRate(){
  if(!ready||!yt||pendingCue)return;
  const p=yt,clip=active,target=wantedRate;
  if(rateRequest?.player===p&&rateRequest?.clip===clip&&rateRequest?.target===target)return;
  clearTimeout(rateCheck);rateCheck=0;
  const request={player:p,clip,target,done:false};rateRequest=request;
  const live=()=>ready&&yt===p&&active===clip&&!pendingCue&&rateRequest===request;
  const finish=()=>{rateCheck=0;if(live()){request.done=true;showRate(getRate(p),true)}};
  if(Math.abs(getRate(p)-target)<.002){finish();return}
  try{p.setPlaybackRate?.(target)}catch{}
  const fallback=closestRate(target,playerRates);
  rateCheck=setTimeout(()=>{
    if(!live())return;
    if(Math.abs(getRate(p)-target)<.002||Math.abs(getRate(p)-fallback)<.002){finish();return}
    try{p.setPlaybackRate?.(fallback)}catch{}
    rateCheck=setTimeout(finish,260);
  },playerRates.includes(target)?230:140);
}
function stopPlayRequest(){playTask=null}
function playAtRate(){
  if(!ready||!yt||!active||pendingCue)return;
  const task={player:yt,clip:active};playTask=task;
  const p=yt,expires=performance.now()+700;
  applyRate();$('play').textContent='Ⅱ Пауза';
  const commit=()=>{
    if(playTask!==task||p!==yt||active!==task.clip||!ready||pendingCue)return;
    if(!rateRequest?.done&&performance.now()<expires){setTimeout(commit,25);return;}
    playTask=null;showRate(getRate(p),true);watchStart();p.playVideo();
  };
  commit();
}
function queuePlayerCue(spec,play=false){
  stopPlayRequest();clearTimeout(cueTimer);
  const cue={player:yt,clip:active,start:spec.startSeconds,play};pendingCue=cue;
  $('play').textContent=play?'Ⅱ Пауза':'▶ Слушать';yt.cueVideoById(spec);
  cueTimer=setTimeout(()=>{
    if(pendingCue!==cue)return;
    try{if(cue.player.getPlayerState()===5)cueArrived(cue.player)}catch{}
    if(pendingCue!==cue)return;
    pendingCue=null;$('play').textContent='▶ Слушать';$('retry').hidden=false;
    $('player-status').textContent='Не удалось подготовить фрагмент на YouTube. Попробуй перезагрузить плеер.';
  },4500);
}
function showVideoVolume(){
  const el=$('clip-volume'),label=videoVolume+'%';
  el.value=String(videoVolume);el.setAttribute('aria-valuetext',label);el.style.setProperty('--dial-fill',label);
  el.closest('.video-dial').toggleAttribute('data-muted',videoVolume===0);
  $('clip-volume-value').textContent=label;
}
function applyVideoVolume(){
  if(!ready||!yt)return;
  volumeSyncAfter=performance.now()+360;
  try{
    if(videoVolume>0){yt.unMute();yt.setVolume(videoVolume)}
    else {yt.setVolume(0);yt.mute()}
  }catch{}
}
function syncVideoVolume(){
  const now=performance.now();if(now<volumeSyncAfter)return;volumeSyncAfter=now+320;
  const source=yt.getVolume();if(typeof source!=='number'||!Number.isFinite(source))return;
  const reported=yt.isMuted()?0:bounded(Math.round(source),0,100);
  if(reported!==videoVolume){videoVolume=reported;safeStore.set('video-volume',videoVolume);showVideoVolume()}
}
function showPosition(s,force=false){
  if(seekDrag&&!force)return;
  const n=duration(),value=bounded(Number(s)||0,0,n),el=$('clip-seek'),prop=n?100*value/n:0;
  if(!el)return;el.value=String(value);el.setAttribute('aria-valuetext',decSec(value)+' из '+decSec(n)+' секунд');
  $('seek-strip').style.setProperty('--pos',prop.toFixed(3)+'%');
  $('time').textContent=decSec(value)+' / '+decSec(n);
}
function updatePosition(){
  if(!active||!ready||seekDrag)return;
  if(seekHold){
    const t=Number(yt.getCurrentTime());
    if(performance.now()<seekHold.until&&(!playing||!Number.isFinite(t)||Math.abs(t-(active.start+seekHold.pos))>.55)||pendingCue||spanEnded&&seekHold.pos>=duration()-.012){showPosition(seekHold.pos);return;}
    seekHold=null;
  }
  const pos=yt.getCurrentTime();showPosition(spanEnded?duration():pos-active.start);
}
function seekClip(relative){
  if(!ready||!active||!yt)return;const d=duration(),pos=bounded(Number(relative)||0,0,d),abs=active.start+pos;
  const state=yt.getPlayerState();const wasPlaying=!!pendingCue?.play||!!playTask||playing||state===1||state===3&&seekHold?.resume===true;
  showPosition(pos,true);seekHold={pos,until:performance.now()+900,resume:wasPlaying};spanEnded=pos>=d-.012;
  if(spanEnded){pendingCue=null;stopPlayRequest();yt.pauseVideo();playing=false;$('play').textContent=heardCurrent?'▶ Ещё раз':'▶ Слушать';return;}
  if(pendingCue||playTask||state==null||state===5||state===0||state===-1){
    const spec={videoId:active.id,startSeconds:abs,endSeconds:active.end};
    queuePlayerCue(spec,wasPlaying);
  }else{
    yt.seekTo(abs,true);
    if(wasPlaying){playAtRate()}
    else {yt.pauseVideo();$('play').textContent='▶ Слушать';}
  }
}
function soundUI(){const button=$('sound');button.setAttribute('aria-pressed',String(!!sound));button.title=sound?'Выключить звук клавиш':'Включить звук клавиш';$('sound-waves').toggleAttribute('hidden',!sound);$('sound-off').toggleAttribute('hidden',!!sound);}
function chime(){if(!sound)return;try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;audioCtx||=new AC();if(audioCtx.state==='suspended')audioCtx.resume().catch(()=>{});if(audioCtx.state!=='running')return;const t=audioCtx.currentTime;const tick=(f,dur,v,to)=>{let o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type='sine';o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+dur);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(audioCtx.destination);o.start(t);o.stop(t+dur+.001);o.onended=()=>{o.disconnect();g.disconnect()}};notes++;const tune=2**((Math.random()+Math.random()-1)*2.1/12),freq=725*tune;tick(freq,.038,.055,freq*.55);tick(1450*tune,.012,.0133,990*tune)}catch{}}
function playGradeSound(){
  if(!sound)return;
  try{
    gradeSound??=new Audio('./sounds/perfect-answer.wav');
    gradeSound.currentTime=0;
    gradeSound.play().catch(()=>{});
  }catch{}
}
$('sound').onclick=()=>{sound=!sound;safeStore.set('sound',sound);soundUI();if(sound)chime();else gradeSound?.pause()};
const wordRE=/[\p{L}\p{N}]+(?:['’‘ʼ][\p{L}\p{N}]+)*/gu;
const normalize=s=>s.toLowerCase().replace(/[‘’ʼ]/g,"'");
function tokenize(s){
  let end=0;
  return [...s.matchAll(wordRE)].map(m=>{
    const raw=m[0],at=m.index,to=at+raw.length,joined=/^\s+$/.test(s.slice(end,at));
    end=to;
    return {raw,v:normalize(raw),at,to,joined};
  });
}
const fullForms=new Map([
  ["i'm",['i','am']],["you're",['you','are']],["we're",['we','are']],["they're",['they','are']],
  ["i've",['i','have']],["you've",['you','have']],["we've",['we','have']],["they've",['they','have']],
  ...['is','are','was','were','do','does','did','would','should','could','must','need','has','have','had','might']
    .map(verb=>[verb+"n't",[verb,'not']]),
  ["won't",['will','not']],["shan't",['shall','not']]
]);
function isExpansion(short,first,second){
  const pair=fullForms.get(short.v);
  return pair&&first?.v===pair[0]&&second?.joined&&second.v===pair[1];
}
function elephantSpeechVariant(clip,got,words){
  if(clip.sourceVideo?.id!=='elephants-dream-escape'||
     (clip.originalStart??clip.start)!==15||(clip.originalEnd??clip.end)!==21.98||
     words.map(word=>word.v).join(' ')!=='at the left we can see at the right we can see the head snarlers')return words;
  const left=words.slice(0,6),right=words.slice(6);
  if(!left.every((word,i)=>word.v===got[i]?.v))return words;
  let cursor=left.length;
  const filler=/^(?:a+h+|u+h+)$/.test(got[cursor]?.v??'')?got[cursor++].v:'';
  let restart='';
  if(['we','can','see'].every((word,i)=>word===got[cursor+i]?.v)){
    cursor+=3;
    restart='we can see';
    if(got[cursor]?.v==='the'){restart+=' the';cursor++;}
  }
  if(cursor===left.length||got.length!==cursor+right.length||
     !right.every((word,i)=>word.v===got[cursor+i]?.v))return words;
  const spoken=[filler,restart].filter(Boolean).join(', ');
  const second=clip.text.slice(words[6].at);
  const reference=tokenize(clip.text.slice(0,words[5].to)+'… '+spoken+'… '+second);
  reference.spokenText=clip.text.slice(0,words[5].to)+'… '+spoken+'… '+second;
  return reference;
}
function referenceWords(clip,got){
  const words=tokenize(clip.text);
  // YouTube seek at this caption boundary can clip the first conjunction.
  if(clip.sourceVideo?.videoId==='3HnHQXWIFd4'&&clip.start===1101.45&&clip.end===1105.21&&
     words[0]?.v==='but'&&words[1]?.v==='what'&&got?.[0]?.v==='what'){
    const text=clip.text.slice(words[1].at).replace(/^what/i,'What'),heard=tokenize(text);heard.spokenText=text;return heard;
  }
  if(clip.sourceVideo?.id==='popular-c1-coriolanus-banished'&&clip.start===4.67&&clip.end===9.03&&
     normalize(clip.text)==="whose breath i hate as reek o' the rotten fens,"){
    const word=words[6];
    word.raw=clip.text.slice(word.at,++word.to);
    word.accept='of';
  }
  return got?elephantSpeechVariant(clip,got,words):words;
}
function distance(a,b){let rows=Array.from({length:a.length+1},(_,i)=>[i]);rows[0]=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){let v=Math.min(rows[i-1][j]+1,rows[i][j-1]+1,rows[i-1][j-1]+(a[i-1]!==b[j-1]));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,rows[i-2][j-2]+1);rows[i][j]=v}return rows[a.length][b.length]}
function near(a,b){if(a===b||Math.min(a.length,b.length)<2||Math.max(a.length,b.length)>45)return false;let limit=Math.max(a.length,b.length)>=7?2:1;return Math.abs(a.length-b.length)<=limit&&distance(a,b)<=limit}
function sameWord(typed,expected){
  if(typed===expected)return true;
  if(typed.length>=expected.length||!expected.includes("'"))return false;
  let i=0;
  for(const ch of expected){
    if(typed.startsWith(ch,i))i+=ch.length;
    else if(ch!=="'")return false;
  }
  return i===typed.length;
}
// Prefer actual word matches, then the least costly edits, then the earliest matching typed tokens.
function align(got,ref,live=false){
  const count=got.length, width=ref.length+1, end=width-1;
  const back=new Uint8Array((count+1)*width);
  const matchWeight=100*(count+end)+1;
  let next=Float64Array.from({length:width},(_,j)=>live?0:100*(end-j)), row=new Float64Array(width),far=new Float64Array(width);
  let nextMatches=Array(width).fill(null), rowMatches=Array(width).fill(null), farMatches=Array(width).fill(null);
  function earlier(a,b){
    while(a!==b&&a&&b){
      if(a.i!==b.i)return a.i<b.i;
      a=a.next;b=b.next;
    }
    return false;
  }
  for(let i=count-1;i>=0;i--){
    row[end]=100*(count-i);
    rowMatches[end]=null;
    for(let j=end-1;j>=0;j--){
      const a=got[i].v,b=ref[j].v,matched=sameWord(a,b)||a===ref[j].accept||
        a==="can't"&&b==='cannot'||a==='cannot'&&b==="can't";
      let value=next[j+1]+(matched?-matchWeight:near(a,b)?54:96);
      let matches=matched?{i,next:nextMatches[j+1]}:nextMatches[j+1], step=matched?1:2;
      const missing=row[j+1]+100, extra=next[j]+100;
      if(missing<value||(missing===value&&earlier(rowMatches[j+1],matches))){
        value=missing;matches=rowMatches[j+1];step=3;
      }
      if(extra<value||(extra===value&&earlier(nextMatches[j],matches))){
        value=extra;matches=nextMatches[j];step=4;
      }
      if(isExpansion(ref[j],got[i],got[i+1])){
        const score=far[j+1]-matchWeight;
        const group={i,next:{i:i+1,next:farMatches[j+1]}};
        if(score<value||(score===value&&earlier(group,matches))){
          value=score;matches=group;step=5;
        }
      }
      if(isExpansion(got[i],ref[j],ref[j+1])){
        const score=next[j+2]-2*matchWeight;
        const group={i,next:nextMatches[j+2]};
        if(score<value||(score===value&&earlier(group,matches))){
          value=score;matches=group;step=6;
        }
      }
      row[j]=value;rowMatches[j]=matches;back[i*width+j]=step;
    }
    [row,next,far]=[far,row,next];
    [rowMatches,nextMatches,farMatches]=[farMatches,rowMatches,nextMatches];
  }
  const path=[];
  let i=0,j=0;
  while(i<count||(!live&&j<end)){
    const step=i===count?3:j===end?4:back[i*width+j];
    if(step<=2)path.push({i:i++,j:j++,kind:step===1?'ok':'wrong'});
    else if(step===3)path.push({j:j++,kind:'missing'});
    else if(step===4)path.push({i:i++,kind:'extra'});
    else if(step===5){
      path.push({i:i++,j,kind:'ok',credit:1},{i:i++,j:j++,kind:'ok',credit:0});
    }else{
      path.push({i:i++,j,kind:'ok',credit:2});j+=2;
    }
  }
  return path;
}
const spellDelay=1000;
let displayedMarks=[],closeTimer=0,spellTimer=0;
function closeTip(){
  clearTimeout(closeTimer); spell=null;
  const tip=$('suggest'); tip.hidden=true; tip.replaceChildren();
}
function syncMirror(){const ta=$('answer'),mirror=$('marked');mirror.scrollTop=ta.scrollTop;mirror.scrollLeft=ta.scrollLeft;}
function paintMarks(marks){
  const ta=$('answer'),box=$('marked'),s=ta.value,frag=document.createDocumentFragment();let pos=0;
  displayedMarks=marks;
  for(const entry of marks){
    const el=node('mark',s.slice(entry.at,entry.to),entry.replace?'under-miss under-near':'under-miss');
    frag.append(s.slice(pos,entry.at),el); entry.el=el;pos=entry.to;
  }
  frag.append(s.slice(pos)+(s.endsWith('\n')?'\u200b':''));box.replaceChildren(frag);syncMirror();
}
function clearSpelling(){
  clearTimeout(spellTimer);spellTimer=0;closeTip();
  if(!checked)paintMarks([]);
}
function scheduleSpell(){
  clearSpelling();
  const ta=$('answer'),s=ta.value,clip=active;
  if(checked||composing||!clip||!s.trim()||!$('hints').checked)return;
  spellTimer=setTimeout(()=>{
    spellTimer=0;
    if(checked||composing||active!==clip||ta.value!==s||!$('hints').checked)return;
    showSpelling(s,clip,ta.selectionStart);
  },spellDelay);
}
function showSpelling(s,clip,caret){
  const got=tokenize(s),ref=referenceWords(clip,got),marks=[];
  for(const edit of align(got,ref,true)){
    if(edit.kind!=='wrong'&&edit.kind!=='extra')continue;
    const g=got[edit.i],r=ref[edit.j];
    if(edit.i===got.length-1&&caret===s.length&&
      (g.to===s.length&&r?.v.startsWith(g.v)||r&&fullForms.get(r.v)?.[0]===g.v))continue;
    const similar=r&&near(g.v,r.v)&&(Math.max(g.v.length,r.v.length)>2||g.v===r.v[1]+r.v[0]);
    const replace=edit.kind==='extra'?'':similar?r.raw:null;
    marks.push({at:g.at,to:g.to,replace,raw:g.raw,key:JSON.stringify([g.at,g.raw,replace])});
  }
  paintMarks(marks);
}
function tooltipAt(entry,rect,keyboard=false){
  if(!entry||!rect||entry.replace===null){closeTip();return;}
  clearTimeout(closeTimer);
  const tip=$('suggest'),ta=$('answer');
  if(spell?.key!==entry.key || tip.hidden){
    spell=entry;tip.hidden=false;
    const suggestion=entry.replace?btn(entry.replace,'spell-action'):btn('Убрать слово','spell-action');
    suggestion.setAttribute('aria-label',entry.replace?'Заменить «'+entry.raw+'» на «'+entry.replace+'»':'Убрать лишнее слово «'+entry.raw+'»');
    suggestion.onpointerdown=e=>{if(e.pointerType==='mouse')e.preventDefault()};
    suggestion.onclick=()=>{
      if(ta.value.slice(entry.at,entry.to)!==entry.raw)return closeTip();
      let end=entry.to,start=entry.at;
      if(!entry.replace){if(ta.value[end]===' ')end++;else if(start>0&&ta.value[start-1]===' ')start--;}
      ta.setRangeText(entry.replace,start,end,'end');ta.focus({preventScroll:true});onInput(null);
    };
    tip.replaceChildren(node('span',entry.replace?'Возможно, здесь: ':'Лишнее слово: '),suggestion);
  }
  tip.style.position='fixed';tip.style.zIndex='100';tip.style.left='0px';tip.style.top='0px';
  const w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(6,Math.min(innerWidth-w-6,rect.left))+'px';
  tip.style.top=Math.max(6,rect.bottom+h+8<innerHeight?rect.bottom+3:rect.top-h-3)+'px';
  if(keyboard)tip.querySelector('button').focus({preventScroll:true});
}
function hintAt(x,y){
  const bound=$('answer').getBoundingClientRect();
  if(y>=bound.top&&y<=bound.bottom&&x>=bound.left&&x<=bound.right){
    for(const entry of displayedMarks){
      for(const r of entry.el.getClientRects())if(x>=r.left&&x<=r.right&&y>=r.top-2&&y<=r.bottom+2)return {entry,r};
    }
  }
  return null;
}
function hoverAt(e){
  const hit=hintAt(e.clientX,e.clientY);
  if(hit){tooltipAt(hit.entry,hit.r);}
  else if(spell)queueClose();
}
function queueClose(){clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(!$('suggest').matches(':hover,:focus-within'))closeTip()},110);}
$('answer').addEventListener('pointermove',e=>{if(e.pointerType!=='touch')hoverAt(e)});
$('answer').addEventListener('pointerup',e=>{if(e.pointerType==='touch')hoverAt(e)});
$('answer').addEventListener('pointerleave',queueClose);
$('suggest').addEventListener('pointerenter',()=>clearTimeout(closeTimer));
$('suggest').addEventListener('pointerleave',queueClose);
$('suggest').addEventListener('focusout',queueClose);
$('suggest').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeTip();$('answer').focus({preventScroll:true})}});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#suggest')&&!(e.target===$('answer')&&hintAt(e.clientX,e.clientY)))closeTip()});
window.addEventListener('resize',closeTip);
document.addEventListener('scroll',()=>{if(spell)closeTip()},true);
const editor=$('answer'),editorMirror=$('marked'),nextKeyHint=$('next-key-hint');
nextKeyHint.parentElement.addEventListener('click',e=>{
  if(e.target===e.currentTarget&&!nextKeyHint.hidden&&!editor.disabled)editor.focus({preventScroll:true});
});
function showNextKeyHint(show){
  nextKeyHint.hidden=!show;
  editor.setAttribute('aria-describedby',show?'hint-desc next-key-hint':'hint-desc');
}
const ruKeys='ёйцукенгшщзхъфывапролджэячсмитьбю';
const enKeys=String.fromCharCode(96)+"qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const enShifted='~QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>';
const ruMap=new Map([...ruKeys].flatMap((key,i)=>[[key,enKeys[i]],[key.toUpperCase(),enShifted[i]]]));
function englishTyping(value){
  let clean='';
  for(const char of value){
    const mapped=ruMap.get(char);
    if(mapped!==undefined){clean+=mapped;continue;}
    if(/^[\x20-\x7e\n\t‘’“”–—…\u00a0]$/u.test(char)){clean+=char==='\u00a0'?' ':char;continue;}
    const plain=char.normalize('NFD').replace(/\p{M}/gu,'');
    if(/^[A-Za-z]$/.test(plain))clean+=plain;
  }
  return clean;
}
function cleanEditor(){
  const raw=editor.value,clean=englishTyping(raw);
  if(raw===clean)return;
  const start=englishTyping(raw.slice(0,editor.selectionStart)).length,end=englishTyping(raw.slice(0,editor.selectionEnd)).length,dir=editor.selectionDirection;
  editor.value=clean;
  editor.setSelectionRange(start,end,dir);
}
function fitWriting(){
  const font=size=>{editor.style.fontSize=editorMirror.style.fontSize=size;};
  const height=size=>{editor.style.height=editorMirror.style.height=size;};
  font('');height('');
  if(editor.scrollHeight>editor.clientHeight){
    let high=parseFloat(getComputedStyle(editor).fontSize),low=16;
    font(low+'px');
    if(editor.scrollHeight>editor.clientHeight)height((editor.scrollHeight+2)+'px');
    else{
      for(let i=0;i<6&&high-low>.24;i++){
        const mid=(low+high)/2; font(mid+'px');
        if(editor.scrollHeight>editor.clientHeight)high=mid; else low=mid;
      }
      font(low+'px');
    }
  }
  if(editor.scrollTop!==0)editor.scrollTop=0;
  syncMirror();
}
function glyphsAt(start,inserted){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||!inserted)return;
  const items=[],walk=document.createTreeWalker(editorMirror,NodeFilter.SHOW_TEXT);
  let t,at=0;
  while((t=walk.nextNode())&&at<start+inserted.length){items.push({t,at});at+=t.length;}
  const bound=editor.getBoundingClientRect(),range=document.createRange(),particles=document.createDocumentFragment(),created=[];
  let i=0;
  for(const char of inserted){
    const pos=start+i;i+=char.length;
    if(!/[A-Za-z]/.test(char)||created.length>=24)continue;
    const run=items.find(r=>pos>=r.at&&pos<r.at+r.t.length);
    if(!run)continue;
    range.setStart(run.t,pos-run.at);range.setEnd(run.t,pos-run.at+1);
    const rect=range.getBoundingClientRect();
    if(!rect.width||rect.bottom<bound.top||rect.top>bound.bottom)continue;
    const g=node('span',char,'glyph');g.setAttribute('aria-hidden','true');
    g.style.left=(rect.left+rect.width/2)+'px';g.style.top=(rect.top-2)+'px';
    particles.append(g);created.push(g);
  }
  if(created.length){document.body.append(particles);setTimeout(()=>created.forEach(g=>g.remove()),360);}
}
let composing=false,translated=null;
function onInput(e){
  if(!active)return;
  if(composing||e?.isComposing){if(checked)resetFeedback();clearSpelling();fitWriting();return;}
  const replacement=translated;
  translated=null;
  cleanEditor();
  drafts.set(key(active),editor.value);
  $('counter').textContent=wordsText(tokenize(editor.value).length);
  resetFeedback();fitWriting();scheduleSpell();
  if(replacement ? replacement.sound : e?.isTrusted&&e.inputType==='insertText'){
    const text=replacement?.text??englishTyping(e?.data??'');
    if(text){chime();const start=replacement?.start??Math.max(0,editor.selectionStart-text.length);glyphsAt(start,text);}
  }
}
editor.addEventListener('beforeinput',e=>{
  if(!e.cancelable||composing||e.isComposing||!e.inputType.startsWith('insert')||e.inputType==='insertCompositionText')return;
  const data=e.data??e.dataTransfer?.getData('text/plain');
  if(typeof data!=='string')return;
  let text=englishTyping(data);
  if(text===data)return;
  e.preventDefault();
  const start=editor.selectionStart,end=editor.selectionEnd;
  if(editor.maxLength>=0)text=text.slice(0,Math.max(0,editor.maxLength-editor.value.length+end-start));
  if(!text)return;
  translated={text,start,sound:e.isTrusted&&e.inputType==='insertText'};
  try{if(document.execCommand('insertText',false,text))return;}
  catch{}
  editor.setRangeText(text,start,end,'end');
  onInput(null);
});
editor.addEventListener('compositionstart',()=>{composing=true;clearSpelling()});
editor.addEventListener('compositionend',e=>{
  composing=false;
  queueMicrotask(()=>{
    if(composing)return;
    const text=englishTyping(e.data??'');
    cleanEditor();
    if(text&&e.isTrusted)translated={text,start:Math.max(0,editor.selectionStart-text.length),sound:true};
    onInput(null);
  });
});
editor.addEventListener('input',onInput);
editor.addEventListener('scroll',syncMirror);
window.addEventListener('resize',()=>{fitWriting()});
function answerEnter(e){
  if(e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229||composing)return false;
  e.preventDefault();
  if(!e.repeat){
    if(!checked)check();
    else if(group[index+1]){
      chooseClip(index+1,true);
      editor.focus({preventScroll:true});
    }
  }
  return true;
}
$('answer').addEventListener('keydown',e=>{
  if(answerEnter(e))return;
  if(e.key==='Escape'){closeTip();return;}
  if(e.key==='ArrowDown'&&e.altKey&&!e.isComposing){
    const pos=$('answer').selectionStart,entry=displayedMarks.find(m=>pos>=m.at&&pos<=m.to);
    if(entry){e.preventDefault();tooltipAt(entry,entry.el.getBoundingClientRect(),true);}
  }
});
$('hints').checked=safeStore.get('hints',true);
$('hints').onchange=()=>{safeStore.set('hints',$('hints').checked);scheduleSpell()};
function resetFeedback(){
  if(checked){editorMirror.classList.remove('user-answer');paintMarks([]);}
  showNextKeyHint(false);
  checked=false;$('result').replaceChildren();$('result').className='';
}
function paintGrade(text,got,edits){
  const frag=document.createDocumentFragment();let pos=0;
  for(const edit of edits){
    if(edit.kind==='missing')continue;
    const w=got[edit.i],part=node('span',w.raw,edit.kind==='ok'?'word-ok':'word-wrong');
    if(edit.kind==='extra'){part.classList.add('word-extra');part.title='Лишнее слово';}
    else if(edit.kind==='wrong')part.title='Не совпало';
    frag.append(text.slice(pos,w.at),part);pos=w.to;
  }
  frag.append(text.slice(pos));editorMirror.replaceChildren(frag);
  editorMirror.classList.add('user-answer');syncMirror();
}
function renderReference(original,text,missing,entries=[]){
  const fragment=document.createDocumentFragment();
  function appendRange(parent,start,end){
    if(start>=end)return;
    let pos=start;
    for(const word of missing){
      if(word.to<=pos)continue;
      if(word.at>=end)break;
      const from=Math.max(pos,word.at),to=Math.min(end,word.to);
      const omission=node('span',text.slice(from,to),'word-missing');omission.title='Пропущено слово';
      parent.append(text.slice(pos,from),omission);pos=to;
    }
    parent.append(text.slice(pos,end));
  }
  let pos=0;
  for(const {entry,start,end} of entries){
    const link=node('a',undefined,'vocabulary-link'),url=new URL('https://www.multitran.com/m.exe');
    url.search=new URLSearchParams({s:entry,l1:'1',l2:'2'});
    link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';link.title='Мультитран (откроется в новой вкладке)';
    appendRange(fragment,pos,start);appendRange(link,start,end);fragment.append(link);pos=end;
  }
  appendRange(fragment,pos,text.length);
  original.replaceChildren(fragment);
}
const vocabCache=new Map();
function vocabularyFor(source){
  if(vocabCache.has(source))return vocabCache.get(source);
  const pending=(async()=>{
    try{
      const response=await fetch('./data/vocabulary-'+source+'.json',{signal:AbortSignal.timeout(4000)});
      if(!response.ok)throw Error();
      const rows=await response.json();
      if(!Array.isArray(rows))throw Error();
      return rows;
    }catch{vocabCache.delete(source);return []}
  })();
  vocabCache.set(source,pending);
  return pending;
}
function matchVocabulary(text,rows,level,withOffsets=false){
  const words=tokenize(text),rank=levels.indexOf(level),found=[];
  for(const row of rows){
    if(typeof row?.entry!=='string')continue;
    const entry=row.entry.trim();
    if(!entry||entry.length>100)continue;
    const min=row.minLevel==null?0:levels.indexOf(row.minLevel),max=row.maxLevel==null?levels.length-1:levels.indexOf(row.maxLevel);
    if(min<0||max<min||rank>=0&&(rank<min||rank>max))continue;
    const forms=[entry,...(Array.isArray(row.forms)?row.forms:[])];
    for(const form of new Set(forms)){
      if(typeof form!=='string'||form.length>160)continue;
      const keys=tokenize(form).map(w=>w.v);
      if(!keys.length)continue;
      for(let i=0;i+keys.length<=words.length;i++){
        if(keys.every((v,n)=>v===words[i+n].v&&(n===0||/^[\s\-‐‑]+$/.test(text.slice(words[i+n-1].to,words[i+n].at))))){
          found.push({entry,key:normalize(entry),i,end:i+keys.length,size:keys.length,priority:Number.isFinite(row.priority)?row.priority:0});
        }
      }
    }
  }
  found.sort((a,b)=>b.size-a.size||b.priority-a.priority||a.i-b.i);
  const chosen=[];
  for(const item of found){
    if(chosen.some(x=>x.key===item.key||x.i<item.end&&item.i<x.end))continue;
    chosen.push(item);if(chosen.length===3)break;
  }
  return chosen.sort((a,b)=>a.i-b.i).map(x=>withOffsets?{entry:x.entry,start:words[x.i].at,end:words[x.end-1].to}:x.entry);
}
async function showVocabulary(clip,original,missing,referenceText=clip.text){
  const category=clip.sourceVideo.category;
  const sources=category==='custom'?['misc','cinema']:[category==='misc'?'misc':'cinema'];
  const rows=(await Promise.all(sources.map(vocabularyFor))).flat();
  if(clip!==active||!checked||!original.isConnected)return;
  const entries=matchVocabulary(referenceText,rows,clip.level,true);
  if(entries.length)renderReference(original,referenceText,missing,entries);
}
function gradeIcon(name,viewBox){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.classList.add(name);svg.setAttribute('viewBox',viewBox);
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  return svg;
}
function gradeCheck(){
  const svg=gradeIcon('grade-check','0 0 16 16'),path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M3.3 8.2l3.1 3.1 6.3-6.3');
  path.setAttribute('pathLength','1');
  svg.append(path);
  return svg;
}
function check(){
  if(!active)return;resetFeedback();clearSpelling();
  gradeSound?.pause();
  const result=$('result'),s=$('answer').value,got=tokenize(s),ref=referenceWords(active,got);
  if(!got.length){result.textContent='Сначала запиши хотя бы одно слово.';$('answer').focus();return;}
  measureScene('scene_started',video);
  checked=true;const edits=align(got,ref),n=edits.reduce((score,e)=>score+(e.kind==='ok'?(e.credit??1):0),0);
  paintGrade(s,got,edits);
  const ok=edits.every(e=>e.kind==='ok'),missing=edits.filter(e=>e.kind==='missing').map(e=>ref[e.j]);
  const original=node('p',undefined,'correct-answer');original.lang='en';
  const referenceText=ref.spokenText??active.text;
  renderReference(original,referenceText,missing);
  result.className=ok?'good':'compared';
  const summary=ok?'Всё совпало':('Совпало: '+n+' из '+ref.length+(missing.length?' · Пропущено: '+missing.length:''));
  const passed = n * 100 > ref.length * 30;
  const verdict = passed ? 'Часть засчитана' : 'Нужно больше 30% совпадений';
  const status=node('strong',ok?undefined:summary+' · ','comparison-summary');
  if(ok){
    status.classList.add('passed-verdict');
    status.append(node('span',summary,'perfect-phrase'),gradeCheck());
  }else if(passed){
    const success=node('span',verdict,'passed-verdict');
    status.append(success);success.append(gradeCheck());
  }else status.append(verdict);
  result.append(status);
  const issues=edits.filter(e=>e.kind==='wrong'||e.kind==='extra').map(e=>(e.kind==='extra'?'Лишнее':'Не совпало')+': '+got[e.i].raw);
  if(issues.length)result.append(node('span','. '+issues.join('; '),'sr'));
  result.append(node('div','В оригинале','answer-label'),original);
  showNextKeyHint(!!group[index+1]);
  void showVocabulary(active,original,missing,referenceText);
  if(n>0)playGradeSound();
  if(passed && !cleared.has(key(active))){
    cleared.add(key(active));safeStore.set('done',Array.from(cleared));renderList();renderParts();
    if(video&&completed(video)===video.segments.length)measureScene('scene_completed',video);
  }
}
$('check').onclick=check;
$('check').addEventListener('keydown',answerEnter);
const categoryNames={popular:'Фильмы и сериалы',misc:'Разное',cinema:'Старые фильмы',custom:'Свои видео'};
const categoryAvailable=id=>Object.hasOwn(categoryNames,id)&&(videos.some(v=>v.category===id));
function chooseCategory(id){
  category=id;
  safeStore.set('library-category',category);
}
function buildShortCollections(){
  for(const l of levels){
    const sources=videos.filter(v=>v.category==='popular'&&v.level===l&&v.segments.length===1);
    if(!sources.length)continue;
    shortCollections.set(l,{level:l,category:'popular',title:'Одиночные фрагменты',sources,
      segments:sources.map(sourceVideo=>({...sourceVideo.segments[0],sourceVideo}))});
  }
}
function listedAt(l,id){
  const rows=videos.filter(v=>v.category===id&&(id==='custom'||v.level===l));
  const collection=id==='popular'&&shortCollections.get(l);
  return collection?[...rows.filter(v=>v.segments.length!==1),collection]:rows;
}
const inView=()=>listedAt(level,category);
const firstIn=rows=>rows.find(v=>v.segments.length>=10&&!v.sources)||rows[0];
const hasParts=v=>v.segments.length>0;
const sceneId=v=>v.mediaUrl&&!v.retainYouTubeProgress?v.id:v.videoId||v.id;
const partKey=(v,s)=>key({...s,level:v.level||'custom',id:sceneId(s.sourceVideo||v)});
const completed=v=>v.segments.reduce((n,s)=>n+Number(cleared.has(partKey(v,s))),0);
const vidKey=v=>v.sources?JSON.stringify([v.category,v.level,'single-fragments',true]):JSON.stringify([v.category,v.level,v.id]);
const measuredStarts=new Set(),measuredFinishes=new Set();
function measureScene(goal,scene){
  if(!scene||scene.sources||scene.segments.length<10||scene.category==='custom'||!window.englishSKAnalytics?.allowed()||typeof window.ym!=='function')return;
  const seen=goal==='scene_started'?measuredStarts:measuredFinishes,id=vidKey(scene);
  if(seen.has(id))return;
  try{window.ym(115424269,'reachGoal',goal);seen.add(id)}catch{}
}
function renderLevels(){
  const row=$('levels');row.replaceChildren();
  for(const l of levels){
    const b=btn(l);b.setAttribute('aria-pressed',String(level===l&&video?.category!=='custom'));
    b.setAttribute('aria-label','Уровень '+l);b.disabled=!videos.some(v=>v.level===l);
    b.onclick=()=>chooseLevel(l);row.append(b);
  }
}
function renderParts(){
  const strip=$('parts'),bar=$('scene-progress'),n=group.length,done=video?completed(video):0;
  $('fragment-position').hidden=!n;strip.replaceChildren();if(!n)return;
  strip.style.setProperty('--parts',n);strip.classList.toggle('long-sequence',n>10);
  group.forEach((s,i)=>{
    const passed=cleared.has(key(s)),button=btn('','part-tick'),name=video.sources?' · '+s.title:'';
    button.setAttribute('aria-label','Фрагмент '+(i+1)+' из '+n+name+(passed?', засчитан':''));
    button.setAttribute('aria-current',i===index?'step':'false');
    button.title='Фрагмент '+(i+1)+name+' · '+sec(s.start)+(passed?' · засчитан':'');
    button.classList.toggle('passed',passed);
    button.onclick=()=>{chooseClip(i);strip.children[i]?.focus({preventScroll:true})};
    strip.append(button);
  });
  if(n>10){
    const current=strip.children[index],s=strip.scrollLeft,left=current.offsetLeft,right=left+current.offsetWidth;
    if(left<s)strip.scrollLeft=left;else if(right>s+strip.clientWidth)strip.scrollLeft=right-strip.clientWidth;
  }
  const count=$('part-count');count.textContent=(index+1)+' / '+n;count.title='Часть '+(index+1)+' из '+n+' · Засчитано: '+done;
  bar.max=n;bar.value=done;bar.setAttribute('aria-valuetext',done+' из '+n);
  $('step-prev').disabled=index===0;$('step-next').disabled=index===n-1;
}
function sourceKind(v){
  if(v.sources){
    const labels=[...new Set(v.sources.map(sourceKind))];
    return labels.length===1?labels[0]:'Несколько источников';
  }
  if(v.localFile)return 'Файл на устройстве';
  if(v.mediaUrl)return localCatalogMediaPath.test(v.mediaUrl)?'Видео из репозитория':'Внешний видеофайл';
  return 'YouTube';
}
function sceneSourceBadge(source){
  const paths=source==='YouTube'?'M9 6.5 14 9l-5 2.5z':source==='Видео из репозитория'?'M5 6h3l1.5 1.5H16v5H5z':source==='Несколько источников'?'M4 5h9v6H4z M7 13h9V8':'M6 4.5h5.5L15 8v5.5H6z';
  const badge=node('span',undefined,'source-badge'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  badge.title=source;badge.setAttribute('aria-hidden','true');svg.setAttribute('viewBox','0 0 20 18');svg.setAttribute('focusable','false');
  if(source==='YouTube'){const body=document.createElementNS(svg.namespaceURI,'rect');body.setAttribute('x','1');body.setAttribute('y','3');body.setAttribute('width','18');body.setAttribute('height','12');body.setAttribute('rx','3');body.setAttribute('fill','currentColor');svg.append(body)}
  const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths);
  if(source==='YouTube')path.setAttribute('fill','var(--badge-cutout, var(--field))');else{path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.6');path.setAttribute('fill','none')}
  svg.append(path);badge.append(svg);return badge;
}
function renderList(){
  $('delete-custom-video').hidden=category!=='custom'||video?.category!=='custom';
  const tabs=$('categories');tabs.replaceChildren();
  for(const [id,label] of Object.entries(categoryNames)){
    if(!categoryAvailable(id))continue;
    const b=btn(label);b.dataset.category=id;b.setAttribute('aria-pressed',String(category===id));
    b.onclick=()=>{chooseCategory(id);renderList();$('cliplist').scrollTop=0;$('categories').querySelector('[aria-pressed="true"]')?.focus()};
    tabs.append(b);
  }
  const visible=inView(),list=$('cliplist'),select=$('mobile-clips'),offset=list.scrollTop;
  for(const el of [list,select]){el.classList.toggle('ym-hide-content',category==='custom');el.classList.toggle('ym-disable-clickmap',category==='custom')}
  list.replaceChildren();select.replaceChildren();
  visible.forEach((v,i)=>{
    const ix=String(i+1).padStart(2,'0'),done=completed(v),n=v.segments.length;
    const source=sourceKind(v),finished=n>0&&done===n;
    const b=btn('','cliprow');b.setAttribute('aria-current',String(video===v));b.classList.toggle('scene-complete',finished);
    b.setAttribute('aria-label',ix+'. '+v.title+'. '+source+'. '+(finished?'Сцена пройдена. ':'')+'Засчитано: '+done+' из '+n+(v.onScreenText?'. В видео встречается текст на экране.':''));
    if(v.onScreenText)b.title='В видео встречается текст на экране';
    const marker=node('span',undefined,'scene-index');marker.append(node('span',ix,'ix'),sceneSourceBadge(source));
    b.append(marker,node('span',v.title,'name'),node('span',(finished?'✓ ':'')+done+'/'+n,'flag'));
    b.onclick=()=>{selectVideo(v,firstOpen(v));closeLibraryAfterSelection()};
    list.append(b);let op=new Option(ix+' · '+v.title+' · '+source+' ('+done+'/'+n+')'+(finished?' ✓':''),String(i));
    op.selected=v===video;select.add(op);
  });
  if(!visible.length){
    list.append(node('p',['cinema','popular'].includes(category)?'Для '+level+' пока нет готовых сцен.':'В этом разделе пока нет видео.','empty-list'));
    if(['cinema','popular'].includes(category)){
      const nearest=levels.filter(l=>videos.some(v=>v.category===category&&v.level===l)).sort((a,b)=>Math.abs(levels.indexOf(a)-levels.indexOf(level))-Math.abs(levels.indexOf(b)-levels.indexOf(level)))[0];
      if(nearest){
        const jump=btn('Кино на уровне '+nearest,'secondary');
        jump.onclick=()=>{
          const first=firstIn(listedAt(nearest,category));
          if(first){selectVideo(first,firstOpen(first));closeLibraryAfterSelection()}
        };
        list.append(jump);
      }
    }
  }
  list.scrollTop=offset;select.disabled=!visible.length;select.selectedIndex=visible.indexOf(video);
  let count=0,total=0;for(const v of visible){count+=completed(v);total+=v.segments.length}
  $('progress').textContent=count+' / '+total;$('progress-bar').max=total||1;$('progress-bar').value=count;
  $('lib-count').textContent=String(visible.length);

}
function firstOpen(v){const next=v.segments.findIndex(s=>!cleared.has(partKey(v,s)));return next<0?0:next}
function selectVideo(v,part,libraryCategory=v?.category){
  if(!v||!hasParts(v))return;
  video=v;if(v.level)level=v.level;chooseCategory(libraryCategory);
  const remembered=levelRates[v.level||'custom'];
  wantedRate=isTrainerRate(remembered)?remembered:v.level==='A1'?.7:isTrainerRate(legacyRate)?legacyRate:1;
  group=v.segments.map(s=>{
    const sourceVideo=s.sourceVideo||v;
    return {...s,sourceVideo,level:v.level||'custom',id:sceneId(sourceVideo),title:sourceVideo.title,localFile:sourceVideo.localFile,mediaUrl:sourceVideo.mediaUrl};
  });
  renderLevels();chooseClip(Math.min(group.length-1,Math.max(0,Number(part)||0)));
}
function chooseLevel(l){
  const requested=category==='custom'?'popular':category,rows=listedAt(l,requested);
  const preferred=rows.find(v=>v===video)||firstIn(rows)||Object.keys(categoryNames).filter(id=>id!=='custom').map(id=>firstIn(listedAt(l,id))).find(Boolean);
  if(!preferred)return;
  if(preferred!==video)selectVideo(preferred,firstOpen(preferred),category==='custom'?preferred.category:category);
  else renderList();
  $('cliplist').scrollTop=0;
}
function step(by){
  const i=index+by;if(!group[i])return;
  const origin=document.activeElement;chooseClip(i);
  if(origin?.disabled)$(by>0?'step-prev':'step-next').focus({preventScroll:true});
}
$('mobile-clips').onchange=e=>{const v=inView()[Number(e.target.value)];if(v)selectVideo(v,firstOpen(v));closeLibraryAfterSelection()};
$('step-prev').onclick=()=>step(-1);$('step-next').onclick=()=>step(1);
const library=$('library');
const pageScrollLibrary=()=>matchMedia('(max-width:999px), (pointer:coarse) and (max-width:1200px)').matches;
function closeLibraryAfterSelection(){
  library.open=false;
  if(pageScrollLibrary()){
    $('main').focus({preventScroll:true});window.scrollTo(0,0);
  }else $('library-toggle').focus();
}

document.addEventListener('pointerdown',e=>{if(library.open&&!pageScrollLibrary()&&!library.contains(e.target))library.open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&library.open&&!$('import-dialog').open){library.open=false;if(library.contains(document.activeElement))$('library-toggle').focus()}});
$('levels').addEventListener('click',()=>{if(library.open)library.open=false});
function enableTransport(){if(!ready)return;clearTimeout(controlsTimer);$('play').disabled=false;$('repeat').disabled=false;$('clip-seek').disabled=false}function watchStart(){clearTimeout(watchTimer);let before=Number(yt?.getCurrentTime?.());watchTimer=setTimeout(()=>{if(!ready||spanEnded)return;let now=Number(yt?.getCurrentTime?.());if(!playing||!Number.isFinite(now)||Math.abs(now-before)<.05){$('player-status').textContent=(active.localFile||active.mediaUrl)?'Видео не продвигается. Попробуй перезагрузить плеер.':'Видео не продвигается. Можно подождать, перезагрузить плеер или открыть фрагмент на YouTube.';$('retry').hidden=false}},8500)}$('retry').onclick=()=>{if(active)resetPlayer()};
function takeInitialPlay(){
  const play=playWhenReady===active;playWhenReady=null;return play;
}
function resetPlayer(play=false){
  clearTimeout(watchTimer);clearTimeout(controlsTimer);clearTimeout(apiTimer);
  playWhenReady=play?active:null;
  $('retry').hidden=true;ready=false;playing=false;spanEnded=false;captionReset=false;initTime=0;
  const frame=document.querySelector('.frame'),old=yt;yt=null;
  try{old?.destroy()}catch{}
  frame.classList.remove('local-audio-frame');frame.replaceChildren();
  $('play').textContent='▶ Слушать';$('play').disabled=true;$('repeat').disabled=true;
  makeScale();updateSourceLink();
  if(active.localFile||active.mediaUrl){
    $('player-status').textContent=active.localFile?'Открываем файл…':'Подключаем видео…';
    installNativePlayer(frame,active.localFile,active.mediaUrl);return;
  }
  const iframe=document.createElement('iframe');iframe.id='player';iframe.title='YouTube: '+active.title;
  iframe.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';iframe.allowFullscreen=true;
  iframe.referrerPolicy='strict-origin-when-cross-origin';
  const params=new URLSearchParams({enablejsapi:'1',origin:location.origin,playsinline:'1',controls:'0',disablekb:'1',rel:'0',autoplay:'0',start:String(Math.floor(active.start)),end:String(Math.ceil(active.end))});
  iframe.src='https://www.youtube.com/embed/'+encodeURIComponent(active.id)+'?'+params;frame.append(iframe);
  $('player-status').textContent='Подключаем YouTube…';
  apiTimer=setTimeout(()=>{if(!ready){$('retry').hidden=false;$('player-status').textContent='Плеер не ответил. Если видео не загрузилось, открой фрагмент на YouTube. Запись ответа доступна.'}},8000);
  ensureYouTubeApi();
}
let youtubeApiLoading=false;
function ensureYouTubeApi(){
  if(window.YT?.Player){attachPlayer();return}
  if(youtubeApiLoading)return;
  youtubeApiLoading=true;
  const script=document.createElement('script');script.async=true;script.src='https://www.youtube.com/iframe_api';
  script.onerror=()=>{
    youtubeApiLoading=false;script.remove();
    if(active&&!active.localFile&&!active.mediaUrl&&!ready)$('player-status').textContent='Не загрузилось управление YouTube. Можно открыть фрагмент на YouTube.';
  };
  document.head.append(script);
}
function updateSourceLink(){
  const link=$('open-source'),credit=$('source-credit'),source=active.sourceVideo;
  credit.replaceChildren();
  if(active.mediaUrl||source.attribution){
    if(source.attribution)credit.append(document.createTextNode(source.attribution));
    if(source.license){
      if(credit.childNodes.length)credit.append(document.createTextNode(' · '));
      const licenseUrl=trustedHttpsLink(source.licenseUrl);
      if(licenseUrl){
        const license=node('a',source.license);
        license.href=licenseUrl;license.target='_blank';license.rel='noopener';
        credit.append(license);
      }else credit.append(document.createTextNode(source.license));
    }
  }
  if(source.quoteSeconds>0){ credit.append(document.createTextNode(' · '+new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(source.quoteSeconds)+' с')); }
  credit.hidden=!credit.textContent;refreshSourceCredit(true);requestAnimationFrame(()=>refreshSourceCredit());
  link.hidden=!!active?.localFile;
  if(link.hidden){link.removeAttribute('href');return}
  link.textContent=active.mediaUrl?'Открыть источник ↗':'Открыть на YouTube ↗';
  link.href=active.mediaUrl?(trustedHttpsLink(source.source)||active.mediaUrl):'https://www.youtube.com/watch?v='+encodeURIComponent(active.id)+'&t='+Math.floor(active.start)+'s';
}
function installNativePlayer(frame,file,mediaUrl){
  const path=file?(file.name||''):new URL(mediaUrl,location.origin).pathname;
  const audio=file?.type.startsWith('audio/')||/\.(?:m4a|mp3|wav|flac|oga|aac)$/i.test(path);
  const media=document.createElement(audio?'audio':'video');media.id='player';
  media.preload='metadata';media.playsInline=true;if(active.sourceVideo.captionType==='link-asr')media.crossOrigin='anonymous';media.setAttribute('aria-label',(audio?'Аудио: ':'Видео: ')+active.title);
  if(audio){
    frame.classList.add('local-audio-frame');
    frame.append(node('span','Аудиозапись','local-audio-label'));
  }
  frame.append(media);
  const objectURL=file?URL.createObjectURL(file):null;
  let state=-1,revision=0;
  const isCurrent=()=>yt===player;
  const setLabel=()=>{if(isCurrent())$('play').textContent=(playing||playTask||pendingCue?.play)?'Ⅱ Пауза':spanEnded&&heardCurrent?'▶ Ещё раз':'▶ Слушать'};
  const player={
    getCurrentTime:()=>media.currentTime,getPlayerState:()=>state,
    getAvailablePlaybackRates:()=>requestedRates,
    getPlaybackRate:()=>media.playbackRate,setPlaybackRate:n=>{media.playbackRate=n},
    getVolume:()=>Math.round(media.volume*100),setVolume:n=>{media.volume=n/100},
    isMuted:()=>media.muted,mute:()=>{media.muted=true},unMute:()=>{media.muted=false},
    pauseVideo:()=>media.pause(),seekTo:t=>{media.currentTime=t},
    playVideo:()=>{media.play().catch(()=>{if(isCurrent()){$('player-status').textContent='Не удалось запустить файл. Попробуй нажать «Слушать» ещё раз.';setLabel()}})},
    cueVideoById:spec=>{
      const current=++revision;media.pause();media.currentTime=spec.startSeconds;state=5;
      queueMicrotask(()=>{if(isCurrent()&&revision===current){cueArrived(player);enableTransport();setLabel()}});
    },
    destroy:()=>{revision++;media.pause();media.removeAttribute('src');media.load();if(objectURL)URL.revokeObjectURL(objectURL)}
  };
  yt=player;
  media.addEventListener('loadedmetadata',()=>{
    if(!isCurrent())return;
    if(active.end>media.duration+.15){playWhenReady=null;$('player-status').textContent='Границы реплики выходят за время файла.';return}
    ready=true;$('player-status').textContent='';
    applyVideoVolume();$('clip-rate').disabled=$('clip-volume').disabled=false;
    queuePlayerCue({startSeconds:active.start,endSeconds:active.end},takeInitialPlay());
  },{once:true});
  media.addEventListener('playing',()=>{
    if(!isCurrent())return;
    heardCurrent=true;measureScene('scene_started',video);state=1;playing=true;spanEnded=false;clearTimeout(watchTimer);$('player-status').textContent='';setLabel();
  });
  media.addEventListener('pause',()=>{
    if(!isCurrent()||media.paused===false||state===5)return;
    state=2;playing=false;clearTimeout(watchTimer);setLabel();
  });
  media.addEventListener('ended',()=>{if(isCurrent()&&heardCurrent&&!pendingCue){state=0;playing=false;spanEnded=true;setLabel();showPosition(duration())}});
  media.addEventListener('error',()=>{
    if(!isCurrent())return;
    playWhenReady=null;ready=false;$('retry').hidden=false;
    $('player-status').textContent=file?'Браузер не может проиграть файл. Попробуй MP4 (H.264 + AAC) или WebM.':'Видео недоступно. Попробуй перезагрузить плеер или открыть источник.';
  });
  media.src=objectURL||(localCatalogMediaPath.test(mediaUrl)?new URL('.'+mediaUrl,document.baseURI).href:mediaUrl);
}
function attachPlayer(){
  if(!active||active.localFile||active.mediaUrl||yt||!window.YT?.Player)return;
  const chosen=active,isCurrent=e=>active?.id===chosen.id&&yt===e.target;
  try{
    yt=new YT.Player('player',{events:{
      onReady:e=>{
        if(!isCurrent(e))return;
        ready=true;clearTimeout(apiTimer);$('player-status').textContent='';
        applyVideoVolume();$('clip-rate').disabled=$('clip-volume').disabled=false;
        disableCaptions(e.target);
        const play=takeInitialPlay();
        try{if(![1,3].includes(e.target.getPlayerState()))queuePlayerCue({videoId:chosen.id,startSeconds:chosen.start,endSeconds:chosen.end},play);else{enableTransport();refreshRates();applyRate()}}catch{pendingCue=null;enableTransport()}
        controlsTimer=setTimeout(()=>{if(isCurrent(e))enableTransport()},1800);
      },
      onPlaybackRateChange:e=>{
        const reported=Number(e.data);
        if(!isCurrent(e)||pendingCue)return;
        if(!rateCheck){showRate(reported,true);return}
        if(rateRequest?.clip===active&&Math.abs(reported-rateRequest.target)<.002){
          clearTimeout(rateCheck);rateCheck=0;rateRequest.done=true;showRate(reported,true);
        }
      },
      onApiChange:e=>{if(isCurrent(e))disableCaptions(e.target)},
      onStateChange:e=>{
        if(!isCurrent(e))return;
        if([1,2,5].includes(e.data)){
          enableTransport();if(e.data===5){if(pendingCue)cueArrived(e.target);else{refreshRates();applyRate()}}else if(e.data===1)applyRate();
        }
        playing=e.data===1;
        if(e.data===3)watchStart();
        if(e.data===2||e.data===0)clearTimeout(watchTimer);
        if(playing&&!pendingCue){
          heardCurrent=true;measureScene('scene_started',video);clearTimeout(watchTimer);$('retry').hidden=true;$('player-status').textContent='';spanEnded=false;
          if(!initTime){initTime=performance.now();disableCaptions(e.target,true);for(const d of [150,650])setTimeout(()=>{if(isCurrent(e))disableCaptions(e.target,true)},d)}
        }
        if(e.data===0){spanEnded=heardCurrent&&!pendingCue;playing=false}
        if(e.data===5)cueArrived(e.target);
        if(ready)$('play').textContent=playing||playTask||pendingCue?.play?'Ⅱ Пауза':spanEnded&&heardCurrent?'▶ Ещё раз':'▶ Слушать';
      },
      onAutoplayBlocked:e=>{
        if(!isCurrent(e))return;
        clearTimeout(watchTimer);stopPlayRequest();playing=false;enableTransport();
        $('play').textContent='▶ Слушать';
        $('player-status').textContent='Браузер не запустил видео автоматически. Нажми «Слушать».';
      },
      onError:e=>{
        if(!isCurrent(e))return;
        clearTimeout(apiTimer);clearTimeout(watchTimer);playWhenReady=null;pendingCue=null;stopPlayRequest();$('retry').hidden=false;playing=false;ready=false;
        for(const id of ['play','repeat','clip-seek','clip-rate','clip-volume'])$(id).disabled=true;
        $('player-status').textContent=[101,150].includes(e.data)?'Владелец запретил просмотр на других сайтах. Открой фрагмент на YouTube.':e.data===100?'Видео недоступно. Выбери другой фрагмент.':'YouTube не смог открыть видео (код '+e.data+'). Попробуй ссылку ниже.';
      }
    }})
  }catch{$('player-status').textContent='Не удалось подключить управление YouTube. Используй кнопки самого плеера.'}
}
function disableCaptions(p,force=false){if(!initTime||captionReset&&!force)return;try{let modules=p.getOptions?.();if(!Array.isArray(modules))return;let cap=modules.find(x=>x==='captions'||x==='cc');if(!cap)return;if(typeof p.setOption==='function')p.setOption(cap,'track',{});if(typeof p.unloadModule==='function')p.unloadModule(cap);captionReset=true}catch{}}
window.onYouTubeIframeAPIReady=attachPlayer;
function restart(){
  if(!ready||!active)return;
  try{
    clearTimeout(watchTimer);yt.pauseVideo();playing=false;spanEnded=false;
    seekHold={pos:0,until:performance.now()+900,resume:true};showPosition(0,true);
    queuePlayerCue({videoId:active.id,startSeconds:active.start,endSeconds:active.end},true);
  }catch{pendingCue=null;resetPlayer()}
}
function toggle(){
  if(!ready)return;
  try{
    if(pendingCue){pendingCue.play=!pendingCue.play;$('play').textContent=pendingCue.play?'Ⅱ Пауза':'▶ Слушать';return}
    if(playTask){stopPlayRequest();$('play').textContent='▶ Слушать';return}
    if(playing){clearTimeout(watchTimer);yt.pauseVideo()}
    else if(spanEnded||(!seekHold&&yt.getPlayerState()!==5&&yt.getCurrentTime()>=active.end-.05))restart();
    else playAtRate();
  }catch{}
}
$('play').onclick=toggle;$('repeat').onclick=restart;document.addEventListener('keydown',e=>{if(!$('import-dialog').open&&e.altKey&&!e.ctrlKey&&!e.metaKey&&e.code==='KeyR'){e.preventDefault();restart()}});
setInterval(()=>{if(!ready||!active)return;try{const pos=Number(yt.getCurrentTime());
  if(playing&&heardCurrent&&!pendingCue&&!seekDrag&&(!seekHold||performance.now()>=seekHold.until||seekHold.pos>=duration()-.55)&&Number.isFinite(pos)&&pos>=active.end){yt.pauseVideo();spanEnded=true;playing=false;seekHold=null;$('play').textContent=heardCurrent?'▶ Ещё раз':'▶ Слушать';}
  updatePosition();syncVideoVolume();}catch{}},80);
function switchPlayer(previous,play){
    if(!ready||!yt||previous?.id!==active.id||previous?.mediaUrl!==active.mediaUrl||previous?.localFile!==active.localFile||video?.category==='popular'&&previous?.start!==active.start){resetPlayer(play);return}
    const p=yt;clearTimeout(watchTimer);clearTimeout(controlsTimer);clearTimeout(apiTimer);
    try{
      p.pauseVideo();playing=false;spanEnded=false;captionReset=false;initTime=0;
      $('play').textContent='▶ Слушать';$('retry').hidden=true;$('player-status').textContent='';
      makeScale();$('clip-rate').disabled=$('clip-volume').disabled=false;
      seekHold={pos:0,until:performance.now()+700,resume:false};
      queuePlayerCue({videoId:active.id,startSeconds:active.start,endSeconds:active.end},play);
      updateSourceLink();
      enableTransport();
    }catch{resetPlayer(play)}
  }
function chooseClip(i,play=false){
  if(!group[i])return;
  const previous=active;heardCurrent=false;index=i;active=group[i];safeStore.set('level',level);safeStore.set('clip',key(active));safeStore.set('scene',vidKey(video));
  const privateScene=active.sourceVideo.category==='custom'||video.category==='custom';
  for(const el of [$('clip-title'),document.querySelector('.media-notes')]){el.classList.toggle('ym-hide-content',privateScene);el.classList.toggle('ym-disable-clickmap',privateScene)}
  $('clip-title').textContent=active.title;$('local-session-warning').hidden=!active.sourceVideo.sessionOnly;
  $('onscreen-note').hidden=!active.sourceVideo.onScreenText;
  $('answer').disabled=$('check').disabled=false;
  $('answer').value=drafts.get(key(active))||'';fitWriting();
  $('counter').textContent=wordsText(tokenize($('answer').value).length);
  resetFeedback();scheduleSpell();
  renderList();renderParts();switchPlayer(previous,play);
}
const localCatalogMediaPath=/^\/media\/[a-z0-9][a-z0-9-]{0,80}\.(?:webm|mp4)$/;
const catalogMediaHosts=new Set(["upload.wikimedia.org"]);
function trustedMediaURL(value){
 if(typeof value!=='string')return '';
 if(localCatalogMediaPath.test(value))return value;
 try { const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&catalogMediaHosts.has(u.hostname)&&u.pathname.startsWith('/wikipedia/commons/')&&/\.(?:webm|mp4)$/i.test(u.pathname)&&!u.search&&!u.hash?u.href:''; }
 catch{return '';}
}
function trustedHttpsLink(value){
  if(typeof value!=='string')return '';
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
const catalogRightsModes=new Set(['bundled','https','youtube']);
const catalogMediaLicenses=new Set(["CC BY 1.0","CC BY 2.0","CC BY 2.5","CC BY 3.0","CC BY 4.0","CC BY-SA 2.0","CC BY-SA 2.5","CC BY-SA 3.0","CC BY-SA 4.0","CC0 1.0","Public domain","Permission","VOA Learning English reuse permission (public domain; attribution requested)","CC BY-NC-SA 4.0"]);
function normalizeVideo(x,custom=false){
  if(!x||typeof x.title!=='string'||!x.title.trim()||!Array.isArray(x.segments))return null;
  const mediaUrl=custom?'':trustedMediaURL(x.mediaUrl),videoId=typeof x.videoId==="string"&&/^[\w-]{11}$/.test(x.videoId)?x.videoId:null;
  if(custom&&!videoId)return null;
  if(!custom&&x.educationalCitation!==true){
    if(typeof x.id!=='string'||!/^[\w-]{1,96}$/.test(x.id)||!catalogRightsModes.has(x.rightsMode)||!trustedHttpsLink(x.source)||!trustedHttpsLink(x.licenseUrl)||typeof x.attribution!=='string'||!x.attribution.trim()||!trustedHttpsLink(x.transcriptLicenseUrl)||!trustedHttpsLink(x.transcriptRightsSource)||!catalogMediaLicenses.has(x.transcriptLicense))return null;
    if(x.rightsMode==='youtube'?(!videoId||!!mediaUrl||x.license!=='YouTube embed'||x.youtubeTranscriptReuse!==true):(!mediaUrl||!catalogMediaLicenses.has(x.license)||((x.rightsMode==='bundled')!==localCatalogMediaPath.test(mediaUrl))))return null;
  }
  if(!custom&&x.educationalCitation===true){
    if(typeof x.id!=='string'||!/^[\w-]{1,96}$/.test(x.id)||!catalogRightsModes.has(x.rightsMode)||!trustedHttpsLink(x.source)||typeof x.attribution!=='string'||!x.attribution.trim()||!Number.isFinite(x.quoteSeconds)||x.quoteSeconds<=0||!Number.isFinite(x.workQuoteSeconds)||x.workQuoteSeconds<x.quoteSeconds)return null;
    if(x.rightsMode==='youtube'?(!videoId||!!mediaUrl):(!mediaUrl||((x.rightsMode==='bundled')!==localCatalogMediaPath.test(mediaUrl))))return null;
  }
  if(!custom&&(!levels.includes(x.level)||!['misc','cinema','popular'].includes(x.category)))return null;
  const segments=x.segments.filter(s=>s&&Number.isFinite(s.start)&&s.start>=0&&Number.isFinite(s.end)&&s.end>s.start&&typeof s.text==='string'&&s.text.trim());
  if(!segments.length)return null;
  return {id:String(x.id||videoId),videoId,mediaUrl,retainYouTubeProgress:!custom&&x.category==='popular'&&!!videoId&&localCatalogMediaPath.test(mediaUrl)&&x.retainYouTubeProgress===true,youtubeTranscriptReuse:!custom&&x.youtubeTranscriptReuse===true,quoteSeconds:!custom&&Number.isFinite(x.quoteSeconds)?x.quoteSeconds:0,title:x.title,level:custom?null:x.level,category:custom?'custom':x.category,source:x.source||'',attribution:!custom&&typeof x.attribution==='string'?x.attribution.trim().slice(0,200):'',license:!custom&&typeof x.license==='string'?x.license.trim().slice(0,60):'',licenseUrl:!custom?trustedHttpsLink(x.licenseUrl):'',captionType:x.captionType,onScreenText:x.onScreenText===true,segments};
}
async function loadLibrary(){
  const response=await fetch('./data/library.json?v=full-20261221');
  if(!response.ok)throw Error('catalog');
  const data=await response.json();
  if(data.schemaVersion!==1||!Array.isArray(data.videos))throw Error('catalog');
  const rows=data.videos.map(x=>normalizeVideo(x)).filter(Boolean);
  if(rows.length!==data.videos.length)throw Error('catalog');
  return rows;
}
const form=$('import-form'),dialog=$('import-dialog'),feedback=$('import-status'),transcriptInput=$('import-transcript'),importSubmit=$('import-submit');
let importing=null,importTrigger=null;

const urlInput=$('import-url'),subtitleInput=$('import-subtitle'),openTranscript=$('open-youtube-transcript');
const nameInput=$('import-name'),nameField=$('import-name-field'),nameStatus=$('import-name-status');
let nameRequest=null,nameTimer=0,nameVideoId=null;
function resetNameLookup(){
  clearTimeout(nameTimer);nameRequest?.controller.abort();nameRequest=null;nameVideoId=null;
  nameInput.value='';nameInput.placeholder='';nameStatus.textContent='';nameField.hidden=true;
}
async function fetchVideoName(videoId,signal){
  const url=new URL('https://www.youtube.com/oembed');
  url.search=new URLSearchParams({url:'https://www.youtube.com/watch?v='+videoId,format:'json'});
  let upstream;
  try{
    upstream=await fetch(url.href,{mode:'cors',credentials:'omit',redirect:'error',
      signal:AbortSignal.any([signal,AbortSignal.timeout(2400)])});
  }catch{}
  if(upstream){
    if(!upstream.ok)return '';
    const data=await upstream.json().catch(()=>null);
    return data?.type==='video'&&data.provider_name==='YouTube'&&typeof data.title==='string'?data.title.trim().slice(0,200):'';
  }
  return '';
}
function lookupName(videoId){
  if(nameRequest?.videoId===videoId)return nameRequest.promise;
  clearTimeout(nameTimer);
  const controller=new AbortController(),request={videoId,controller};
  nameRequest=request;nameStatus.textContent='Получаем название с YouTube…';
  request.promise=(async()=>{
    const title=await fetchVideoName(videoId,controller.signal).catch(()=>'');
    if(nameRequest!==request||!dialog.open)return '';
    nameInput.placeholder=title;
    nameStatus.textContent=title?'С YouTube: '+title:'Не получилось получить название с YouTube. Можно ввести своё.';
    return title;
  })();
  return request.promise;
}
function updateNameLookup(){
  const videoId=youtubeLink(urlInput.value.trim())?.id||null;
  if(nameVideoId===videoId)return;
  resetNameLookup();nameVideoId=videoId;if(!videoId)return;
  nameField.hidden=false;
  nameTimer=setTimeout(()=>lookupName(videoId),360);
}
function parseLinkTime(value){
  const s=String(value??'0').trim();let n;
  if(/^\d+(?:\.\d{1,3})?$/.test(s))n=Number(s);
  else if(/^(?:\d{1,3}:)?\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?$/.test(s)){
    const parts=s.replace(',','.').split(':').map(Number);
    if(parts.length===3&&parts[1]>=60)return NaN;
    n=parts.reduce((sum,v)=>sum*60+v,0);
  }else{
    const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d{1,3})?)s)?$/i.exec(s);
    if(!m||!m[0])return NaN;
    n=(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);
  }
  return Number.isFinite(n)&&n>=0&&n<=172800?n:NaN;
}
function youtubeLink(value){
  try{const u=new URL(value);
    if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port)return null;
    let id;if(u.hostname==='youtu.be')id=/^\/([A-Za-z0-9_-]{11})\/?$/.exec(u.pathname)?.[1];
    else if(['youtube.com','www.youtube.com','m.youtube.com','www.youtube-nocookie.com'].includes(u.hostname))id=u.pathname==='/watch'?u.searchParams.get('v'):/^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})\/?$/.exec(u.pathname)?.[1];
    if(!/^[A-Za-z0-9_-]{11}$/.test(id||''))return null;
    const start=parseLinkTime(u.searchParams.get('t')??u.searchParams.get('start')??u.searchParams.get('time_continue')??new URLSearchParams(u.hash.slice(1)).get('t')??'0');
    return {id,start,end:u.searchParams.get('end')};
  }catch{return null}
}
function localCaptionMatch(link,endRaw,limit){
  if(!link||!Number.isFinite(link.start)||link.start<0||link.start>172800)return null;
  const end=endRaw||link.end?parseLinkTime(endRaw||link.end):Infinity;
  if((end!==Infinity&&!Number.isFinite(end))||end<=link.start)return null;
  for(const item of videos){
    if(item.videoId!==link.id||!item.youtubeTranscriptReuse||item.onScreenText)continue;
    const rows=item.segments,selected=rows.map(s=>({...s,text:stripSoundCues(s.text)})).filter(s=>s.start>=link.start-.001&&s.end<=end+.001&&s.end-s.start>=2.999&&(s.text.match(/[A-Za-z]+(?:['’\u002d][A-Za-z]+)*/g)||[]).length>=4).slice(0,limit);
    if(!selected.length||rows[0].start>link.start+2||Number.isFinite(end)&&rows.at(-1).end<end-2)continue;
    return {...item,id:'linked-'+link.id+'-'+Math.round(link.start*1000)+'-'+(end===Infinity?'':Math.round(end*1000)),segments:selected,captionType:'cached',category:'custom',level:null};
  }return null;
}
$('delete-custom-video').onclick=async()=>{
  const target=video;if(!target||target.category!=='custom'||!confirm('Удалить «'+target.title+'» и его прогресс из этого браузера?'))return;
  try{

    const next=videos.filter(v=>v!==target);
    localStorage.setItem('english-sk.public.1.'+'custom-videos',JSON.stringify(next.filter(v=>v.category==='custom'&&!v.localFile)));
    const otherKeys=new Set(next.filter(v=>v.category==='custom').flatMap(v=>v.segments.map(s=>partKey(v,s))));
    for(const s of target.segments){const k=partKey(target,s);if(!otherKeys.has(k)){cleared.delete(k);drafts.delete(k)}}
    safeStore.set('done',[...cleared]);videos=next;
    const v=next.find(v=>v.category==='custom')||next.find(v=>v.level===level&&v.category==='popular')||next[0];
    if(v)selectVideo(v,firstOpen(v));else renderList();
  }catch{alert('Не удалось удалить своё видео из этого браузера.')}
};
function saveLinkVideo(data){
  const v=normalizeVideo(data,true);if(!v)throw Error('Нет подходящих реплик с таймкодами.');
  const next=videos.filter(other=>vidKey(other)!==vidKey(v));next.push(v);
  try{localStorage.setItem('english-sk.public.1.custom-videos',JSON.stringify(next.filter(item=>item.category==='custom')))}
  catch{throw Error('Не удалось сохранить упражнение в этом браузере. Проверь доступность локального хранилища.')}
  videos=next;library.open=false;dialog.close();selectVideo(v,firstOpen(v));
}

const publicGuide=$('public-transcript-guide'),guideToggle=$('public-guide-toggle'),guidePreview=$('guide-preview'),guidePreviewImage=$('guide-preview-image'),guideScale=$('guide-preview-scale'),guideViewport=$('guide-preview-viewport');
let guideTrigger=null;
function setPublicGuide(open){
  if(!open&&guidePreview.open)guidePreview.close();
  publicGuide.hidden=!open;guideToggle.setAttribute('aria-expanded',String(open));
  guideToggle.textContent=open?'Скрыть инструкцию':'Показать инструкцию';
  if(open)dialog.dataset.guide='true';else delete dialog.dataset.guide;
}
guideToggle.onclick=()=>setPublicGuide(publicGuide.hidden);
const guideTitles=['Открой расшифровку','Скопируй английские реплики','Вставь в English SK'];
function resetGuideZoom(){delete guidePreview.dataset.zoom;guideScale.setAttribute('aria-pressed','false');guideViewport.scrollTo(0,0)}
for(const img of publicGuide.querySelectorAll('img[data-guide-step]')){
  const trigger=img.closest('button');
  trigger.onclick=()=>{if(!dialog.open||publicGuide.hidden||guidePreview.open)return;
    guideTrigger=trigger;const title=guideTitles[Number(img.dataset.guideStep)-1];
    $('guide-preview-title').textContent=img.dataset.guideStep+'. '+title;
    guidePreviewImage.alt=title;guidePreviewImage.src=img.src;resetGuideZoom();guidePreview.showModal();
  };
}
guideScale.onclick=()=>{if(guideScale.getAttribute('aria-pressed')==='true'){resetGuideZoom();return}guidePreview.dataset.zoom='true';guideScale.setAttribute('aria-pressed','true');guideViewport.scrollLeft=Math.round(guideViewport.clientWidth/2)};
$('guide-preview-close').onclick=()=>guidePreview.close();
guidePreview.addEventListener('close',()=>{guidePreviewImage.removeAttribute('src');resetGuideZoom();const trigger=guideTrigger;guideTrigger=null;if(dialog.open&&!publicGuide.hidden)trigger?.focus()});
$('paste-youtube-transcript').onclick=async()=>{
  if(!dialog.open||importing)return;
  if(!youtubeLink(urlInput.value.trim())){feedback.textContent='Сначала вставь ссылку на YouTube.';urlInput.focus();return}
  const linkBefore=urlInput.value;let pasted='';
  try{pasted=(await navigator.clipboard.readText()).trim()}catch{}
  if(!dialog.open||urlInput.value!==linkBefore)return;
  if(!pasted){feedback.textContent='Вставь скопированные реплики с таймкодами в поле ниже.';transcriptInput.focus();return}
  transcriptInput.value=pasted;transcriptInput.dispatchEvent(new Event('input',{bubbles:true}));form.requestSubmit();
};

function openImport(url='',trigger=$('add-video'),end=null){
  form.reset();setPublicGuide(false);feedback.textContent='';resetNameLookup();
  importTrigger=trigger;urlInput.value=url;if(end!==null)$('import-end').value=String(end);dialog.showModal();updateImportLink();urlInput.focus();
}
function updateImportLink(){
  const link=youtubeLink(urlInput.value.trim());
  openTranscript.hidden=!link;
  const explicit=$('import-start').value.trim();if(link&&explicit&&Number.isFinite(parseLinkTime(explicit)))link.start=parseLinkTime(explicit);
  if(link)openTranscript.href='https://www.youtube.com/watch?v='+link.id+'&t='+Math.floor(link.start||0)+'s';
  else openTranscript.removeAttribute('href');
  const guideLink=$('guide-youtube-transcript');guideLink.hidden=!link;if(link)guideLink.href=openTranscript.href;else guideLink.removeAttribute('href');
  updateNameLookup();
}
$('add-video').onclick=()=>openImport();
$('import-close').onclick=()=>dialog.close();
$('import-start').addEventListener('input',updateImportLink);
urlInput.addEventListener('input',()=>{importing?.abort();importing=null;importSubmit.disabled=false;feedback.textContent='';updateImportLink()});
transcriptInput.addEventListener('input',()=>{if(transcriptInput.value.trim())subtitleInput.value='';feedback.textContent=''});
subtitleInput.addEventListener('change',()=>{if(subtitleInput.files.length)transcriptInput.value='';feedback.textContent=''});
dialog.addEventListener('close',()=>{
  setPublicGuide(false);
  importing?.abort();importing=null;resetNameLookup();importSubmit.disabled=false;
  const trigger=importTrigger;importTrigger=null;
  (trigger?.isConnected&&trigger.getClientRects().length?trigger:$('add-video')).focus();
});
form.addEventListener('submit',async e=>{
  e.preventDefault();if(importing||!form.reportValidity())return;
  const link=youtubeLink(urlInput.value.trim()),endRaw=$('import-end').value.trim();
  const startRaw=$('import-start').value.trim(),limit=Number($('import-limit').value);
  if(link&&startRaw)link.start=parseLinkTime(startRaw);
  const end=endRaw||link?.end?parseLinkTime(endRaw||link.end):null;
  if(!link){feedback.textContent='Нужна ссылка на конкретное видео YouTube.';urlInput.focus();return}
  if(!Number.isFinite(link.start)||end!==null&&(!Number.isFinite(end)||end<=link.start)){
    feedback.textContent='Проверь время: конец отрывка должен быть позже начала.';return;
  }
  const transcript=transcriptInput.value.trim(),file=subtitleInput.files[0];
  const cached=!transcript&&!file?localCaptionMatch(link,endRaw,limit):null;
  if(!cached&&!transcript&&!file){feedback.textContent='В каталоге нет субтитров для этого отрывка. Вставь расшифровку или выбери файл субтитров.';transcriptInput.focus();return}
  const request=new AbortController();importing=request;importSubmit.disabled=true;
  try{
    const segments=cached?.segments||await publicSubtitleSegments(transcript,file,link.start,end,limit);
    const title=nameInput.value.trim()||await lookupName(link.id);
    if(importing!==request||request.signal.aborted)return;
    saveLinkVideo({id:'linked-'+link.id+'-'+Math.round(link.start*1000)+'-'+(end===null?'':Math.round(end*1000)),videoId:link.id,title:nameInput.value.trim()||title||cached?.title||'Моё видео · '+link.id,source:'https://www.youtube.com/watch?v='+link.id,captionType:cached?'cached':'manual',segments});
  }catch(err){if(importing===request&&!request.signal.aborted)feedback.textContent=err.message;}
  finally{if(importing===request){importing=null;importSubmit.disabled=false}}
});
async function boot(){ soundUI();
  try{
    const savedCustom=safeStore.get('custom-videos',[]),custom=Array.isArray(savedCustom)?savedCustom.map(x=>normalizeVideo(x,true)).filter(Boolean):[];
    try{videos=await loadLibrary()}catch{if(!custom.length)throw Error('catalog')}
    videos.push(...custom);
    if(!videos.length){
      $('clip-title').textContent='Каталог готовится';
      $('player-status').textContent='Пока можно добавить ссылку на YouTube и собственные субтитры.';
      chooseCategory('custom');renderLevels();renderList();return;
    }
    buildShortCollections();
    const savedScene=safeStore.get('scene',null),savedClip=safeStore.get('clip',null),savedCategory=safeStore.get('library-category',null);
    level=safeStore.get('level','B1');if(!levels.includes(level))level='B1';
    const old=[...shortCollections.values(),...videos].find(v=>vidKey(v)===savedScene)||videos.find(v=>v.segments.some(s=>partKey(v,s)===savedClip));
    const restored=shortCollections.get(old?.level);
    const remembered=restored?.sources.includes(old)?restored:old;
    const tab=categoryAvailable(savedCategory)?savedCategory:remembered?.category||Object.keys(categoryNames).find(id=>categoryAvailable(id)&&listedAt(level,id).length);
    const first=remembered||firstIn(listedAt(level,tab))||Object.keys(categoryNames).map(id=>firstIn(listedAt(level,id))).find(Boolean)||videos[0];
    const selected=shortCollections.get(first.level);
    const scene=selected?.sources.includes(first)?selected:first;
    const resume=remembered?.segments.findIndex(s=>partKey(remembered,s)===savedClip)??-1;
    selectVideo(scene,resume>=0?resume:firstOpen(scene),tab||scene.category);
  }catch{
    $('clip-title').textContent='Библиотека фрагментов недоступна';
    $('player-status').textContent=location.protocol==='file:'?'Открой сайт по HTTPS или через локальный сервер, не как HTML-файл.':'Не удалось прочитать библиотеку. Проверь локальную сборку и обнови страницу.';renderLevels();
  }
}
bindPlayerControls();installCookieConsent();installSiteTour();boot();

function installCookieConsent(){
 const consent=window.englishSKAnalytics,panel=$('cookie-consent'),settings=$('cookie-settings');if(!panel||!settings||!consent)return;
 panel.hidden=!consent.pending();
 function open(){panel.hidden=false;window.dispatchEvent(new Event('englishsk-cookie-open'))}
 settings.addEventListener('click',()=>{open();panel.setAttribute('tabindex','-1');panel.focus({preventScroll:true})});
 $('cookie-allow').addEventListener('click',()=>consent.choose('allow'));
 $('cookie-necessary').addEventListener('click',()=>consent.choose('necessary'));
 window.addEventListener('englishsk-consent-choice',()=>{panel.hidden=!consent.pending()});
 document.addEventListener('input',e=>{if(consent.pending()&&e.target===$('answer'))panel.hidden=true},true);
 $('play').addEventListener('click',()=>{if(consent.pending())panel.hidden=true});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){panel.hidden=true;e.preventDefault();e.stopImmediatePropagation()}},true);
}


function installSiteTour(){
 const help=$('site-tour-help');if(!help)return;

 const steps=[
 ['#levels','Выбери уровень и сцену','Уровни A1–C1 идут от простого к сложному. В меню «Фрагменты» выбери сцену для занятия.'],
 ['.transport','Послушай фрагмент','«Слушать» запускает видео, «Повторить» возвращает к началу. Перематывай ползунком; скорость и громкость регулируются рядом с видео.'],
 ['#fragment-position','Следи за прогрессом','Нажми на любую отметку полоски, чтобы перейти к фрагменту. Пройденные части выделяются цветом.'],
 ['.actions','Напиши и проверь','Введи услышанное и нажми «Показать ответ» или Enter. Ещё раз Enter — следующий фрагмент. Ошибки подсвечиваются, сложные слова можно открыть в словаре.'],
 ['#add-video','Тренируйся на своём видео','Вставь ссылку YouTube, выбери нужный отрывок и число фрагментов. Если нужно, воспользуйся инструкцией по расшифровке.']
 ];
 const card=document.createElement('section'),ring=document.createElement('div');
 card.id='site-tour-card';card.hidden=true;card.setAttribute('role','dialog');card.setAttribute('aria-modal','false');card.setAttribute('aria-labelledby','site-tour-title');card.setAttribute('aria-describedby','site-tour-copy');
 card.innerHTML='<div class="tour-top"><span id="site-tour-count"></span><button type="button" id="site-tour-skip">Пропустить</button></div><h2 id="site-tour-title"></h2><p id="site-tour-copy"></p><div class="tour-actions"><button type="button" id="site-tour-back" class="secondary">Назад</button><button type="button" id="site-tour-next" class="primary">Далее</button></div>';
 ring.id='site-tour-ring';ring.hidden=true;ring.setAttribute('aria-hidden','true');document.body.append(ring,card);
 const title=$('site-tour-title'),copy=$('site-tour-copy'),count=$('site-tour-count'),back=$('site-tour-back'),next=$('site-tour-next'),skip=$('site-tour-skip');
 let step=-1,target=null,frame=0;
 const clamp=(n,min,max)=>Math.max(min,Math.min(n,Math.max(min,max)));
 function arrange(){
  if(card.hidden)return;
  const w=document.documentElement.clientWidth,h=innerHeight,pad=12,gap=12,cw=card.offsetWidth,ch=card.offsetHeight;
  if(!target){ring.hidden=true;card.style.left=(w<741?Math.max(pad,(w-cw)/2):14)+'px';card.style.top=Math.max(pad,h-ch-pad)+'px';return}
  const r=target.getBoundingClientRect(),l=clamp(r.left-4,2,w-2),t=clamp(r.top-4,2,h-2),right=clamp(r.right+4,2,w-2),bottom=clamp(r.bottom+4,2,h-2);
  ring.hidden=right-l<2||bottom-t<2;
  Object.assign(ring.style,{left:l+'px',top:t+'px',width:(right-l)+'px',height:(bottom-t)+'px'});
  const options=[[r.right+gap,r.top],[r.left-cw-gap,r.top],[r.left,r.bottom+gap],[r.left,r.top-ch-gap]].map(([x,y])=>[clamp(x,pad,w-cw-pad),clamp(y,pad,h-ch-pad)]);
  const overlap=([x,y])=>Math.max(0,Math.min(x+cw,right+gap)-Math.max(x,l-gap))*Math.max(0,Math.min(y+ch,bottom+gap)-Math.max(y,t-gap));
  options.sort((a,b)=>overlap(a)-overlap(b));
  const [x,y]=options[0];card.style.left=x+'px';card.style.top=y+'px';
 }
 function queue(){cancelAnimationFrame(frame);frame=requestAnimationFrame(arrange)}
 function show(n){
  step=n;target=null;card.classList.toggle('tour-invitation',n<0);
  if(n>=0){
   const [selector,name,description]=steps[n];
   target=document.querySelector(selector);
   if(!target||target.hidden||!target.getClientRects().length){if(n===steps.length-1)return finish();return show(n+1)}
   title.textContent=name;copy.textContent=description;count.textContent=(n+1)+' / '+steps.length;
   const r=target.getBoundingClientRect();if(r.top<12||r.bottom>innerHeight-12)target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
  }else{
   title.textContent='Первый раз в English SK?';copy.textContent='Пять коротких подсказок помогут начать. Можно пропустить и снова открыть «Гид» внизу страницы.';count.textContent='Быстрый старт';
  }
  back.hidden=n<=0;next.textContent=n<0?'Начать':n===steps.length-1?'Готово':'Далее';card.hidden=false;arrange();queue();
 }
 function finish(focus=false){
  if(card.hidden)return;
  if(focus)safeStore.set('site-tour-choice-v2',true);card.hidden=true;ring.hidden=true;target=null;
  if(focus)help.focus({preventScroll:true});
 }
 help.addEventListener('click',()=>{if($('cookie-consent'))$('cookie-consent').hidden=true;show(0);next.focus({preventScroll:true})});
 next.addEventListener('click',()=>{if(step===steps.length-1)finish(true);else{show(step+1);next.focus({preventScroll:true})}});
 back.addEventListener('click',()=>{if(step>0)show(step-1);next.focus({preventScroll:true})});
 skip.addEventListener('click',()=>finish(true));
 card.addEventListener('pointerdown',e=>e.stopPropagation());
 document.addEventListener('input',e=>{if(step<0&&!card.hidden&&e.target===$('answer'))finish()},true);
 $('play').addEventListener('click',()=>{if(step<0&&!card.hidden)finish()});
 document.addEventListener('pointerdown',e=>{if(step>=0&&!card.hidden&&!card.contains(e.target)&&!help.contains(e.target))finish()},true);
 document.addEventListener('keydown',e=>{if(!card.hidden&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(true)}},true);
 window.addEventListener('resize',queue);window.addEventListener('scroll',queue,{passive:true,capture:true});
 function invite(){if(!safeStore.get('site-tour-choice-v2',false)&&!window.englishSKAnalytics?.pending()&&card.hidden)show(-1)}
 window.addEventListener('englishsk-consent-choice',invite);
 window.addEventListener('englishsk-cookie-open',()=>finish());
 invite()
}
