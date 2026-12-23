'use strict';
const MAX_TIME = 48 * 3600;
const MAX_CAPTION_BYTES=475000;
class ImportError extends Error {
  constructor(status, code, message) { super(message); this.status=status; this.code=code; }
}
function bad(message) { throw new ImportError(400,'INVALID_INPUT',message); }
function parseTime(value) {
  if(typeof value !== 'string' && typeof value !== 'number') bad('Проверь формат времени: например, 1:35 или 95.');
  const s=String(value).trim(); let n;
  if(/^\d+(?:\.\d{1,3})?$/.test(s)) n=Number(s);
  else if(/^(?:\d{1,3}:)?\d{1,3}:[0-5]\d(?:[.,]\d{1,3})?$/.test(s)){
    const parts=s.replace(',','.').split(':').map(Number);
    if(parts.length===3&&parts[1]>=60) bad('Проверь минуты в таймкоде.');
    n=parts.reduce((sum,v)=>sum*60+v,0);
  } else {
    const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d{1,3})?)s)?$/i.exec(s);
    if(!m||!m[0]) bad('Проверь формат времени: например, 1:35 или 95.');
    n=(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);
  }
  if(!Number.isFinite(n)||n<0||n>MAX_TIME) bad('Таймкод выходит за пределы видео.');
  return n;
}
const clean = s => String(s).replace(/<[^>]{0,256}>/g,'').replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp);/g, a=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'",'&nbsp;':' '})[a])
  .replace(/\[(?:music|laughter|applause|cheering|silence|inaudible)[^\]]*\]/gi,' ').replace(/[♪♫]/g,' ').replace(/\s+/g,' ').trim();
const stamp='(?:\\d{1,3}:)?\\d{1,3}:[0-5]\\d(?:[.,]\\d{1,3})?';
const timedLine=new RegExp('^('+stamp+')\\s*-->\\s*('+stamp+')(?:\\s|$)');
const sbvStamp=String.raw`\d{1,3}:\d{2}:[0-5]\d\.\d{3}`;
const sbvLine=new RegExp('^('+sbvStamp+')\\s*,\\s*('+sbvStamp+')$');
const parseRange=line=>line.match(timedLine)||line.match(sbvLine);
const clipboardLine=new RegExp('^('+stamp+')(?:\\s+(.+))?$');


const unitWord='hours?|minutes?|seconds?|час(?:ов|а)?|минут(?:а|ы)?|секунд(?:а|ы)?';
const redundantStamp=new RegExp('^('+stamp+')\\s*((?:\\d+\\s+(?:'+unitWord+')(?:[\\s,]*))+)(.*)$','i');
function clipboardCue(line){
  const literal=line.match(clipboardLine);
  const duplicated=line.match(redundantStamp);
  if(!duplicated)return literal;
  let unitCount=0,seconds=0;
  for(const [,value,word] of duplicated[2].matchAll(new RegExp('(\\d+)\\s+('+unitWord+')','gi'))){
    unitCount++;
    seconds+=Number(value)*(/^(?:h|час)/i.test(word)?3600:/^(?:m|мин)/i.test(word)?60:1);
  }
  return unitCount&&seconds===parseTime(duplicated[1])?[line,duplicated[1],duplicated[3]]:literal;
}
function parsePasted(raw,endHint,fileOnly=false) {
  const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/); const cues=[];
  if(lines.some(l=>parseRange(l.trim()))){
    for(let i=0;i<lines.length;i++){
      const m=parseRange(lines[i].trim()); if(!m)continue;
      const words=[]; while(i+1<lines.length&&lines[i+1].trim()&&!parseRange(lines[i+1].trim())) words.push(lines[++i].trim());
      cues.push({start:parseTime(m[1]),end:parseTime(m[2]),text:clean(words.join(' '))});
    }
  } else if(!fileOnly) {
    let active=null;
    for(const line of lines){
      const v=line.trim(),m=clipboardCue(v);
      if(m){
        const start=parseTime(m[1]); if(active){if(start<active.start)bad('Таймкоды в расшифровке должны идти по порядку.');active.end=start;cues.push(active);}
        active={start,end:null,text:m[2]||''};
      }else if(active&&v)active.text+=' '+v;
    }
    if(active&&endHint!=null&&endHint>active.start){active.end=endHint;cues.push(active);}
    else if(active&&!cues.length)bad('Для последней строки укажи конец фрагмента или скопируй следующую строку с таймкодом.');
    for(const c of cues)c.text=clean(c.text);
  }
  if(!cues.length)bad(fileOnly?'В файле нет таймкодов начала и конца. Экспортируй дорожку как SRT, WebVTT или SBV.':'В тексте не нашлись реплики с таймкодами. Оставь время включённым при копировании. Подойдут и английские субтитры VTT/SRT/SBV.');
  return cues;
}
function customClipLimit(value=10){
  const n=Number(value); if(!Number.isInteger(n)||n<1||n>100) bad('Выбери от 1 до 100 фрагментов.');
  return n;
}
function stripSoundCues(text){
  const sound=/\b(?:music|musical|instrumental|song|theme|singing|applause|clapping|laughter|laughs?|laughing|chuckles?|cheering|sighs?|gasps?|sobs?|crying|whispers?|whispering|coughs?|screams?|screaming|grunts?|groans?|sniffs?|sneezes?|breathing|panting|silence|inaudible|unintelligible|indistinct|noise|sounds?|buzzing|buzzes|rings?|ringing|beeping|beeps|knocks?|knocking|opens|closes|slams?|creaks?|footsteps|thunder|explosion|crashes|barking|rustling|squeaks?|rumbling|rumbles?|squealing|howling|chirping|splashing|whistling|static|gunshots?|clicks?|tapping|clangs?|clatters?|slurping|snoring)\b|музык|аплодисмент|смех|шум|звон|вздох/i;
  return String(text).replace(/\[([^\[\]]*)\]|\(([^()]*)\)/g,(_,a,b)=>{
    const part=(a??b).trim();
    // Brackets conventionally mark SDH cues; keep spoken parenthetical asides.
    return (!/^(?:I|we|you|they|he|she|it)\s/i.test(part)&&(sound.test(part)||/^(?:SFX|FX)\s*:/i.test(part)))?' ':' '+part+' ';
  }).replace(/[♪♫♬🎵🎶]/gu,' ').replace(/\s+/g,' ').trim();
}
function pickSegments(cues,start,end,limit=10){
  limit=customClipLimit(limit);const rows=[];let lastEnd=-1;
  for(const cue of cues){
    const a=cue.start,b=cue.end;
    if(!Number.isFinite(a)||!Number.isFinite(b)||a<start-.001||(end!=null&&b>end+.001)||a<lastEnd-.01||b-a<3-.001)continue;
    const text=stripSoundCues(clean(cue.text));
    if((text.match(/[A-Za-z]+(?:['’\u002d][A-Za-z]+)*/g)||[]).length<4)continue;
    rows.push({start:a,end:b,text});lastEnd=b;
    if(rows.length===limit)break;
  }
  if(!rows.length)throw new ImportError(422,'NO_SEGMENTS','Нет подходящих реплик: нужны хотя бы четыре английских слова и не меньше 3 секунд в пределах интервала. Увеличь интервал или сдвинь начало.');
  return rows;
}


async function publicSubtitleSegments(transcript,file,start,end,limit=10){
  let raw=transcript;
  if(file){
    if(!/\.(?:srt|vtt|sbv)$/i.test(file.name)||file.size<1||file.size>MAX_CAPTION_BYTES)bad('Выбери текстовый файл субтитров .srt, .vtt или .sbv до 475 КБ.');
    try{raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
    catch{bad('Не удалось прочитать файл как UTF-8. Пересохрани его в UTF-8 и попробуй снова.');}
    if(raw.includes('\u0000'))bad('Нужен текстовый файл субтитров, а не видео или аудио.');
  }
  if(raw.length>MAX_CAPTION_BYTES||new TextEncoder().encode(raw).length>MAX_CAPTION_BYTES)bad('Размер расшифровки не должен превышать 475 КБ.');
  return pickSegments(parsePasted(raw,end,!!file),start,end,limit);
}
