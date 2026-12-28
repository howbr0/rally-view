'use strict'
const $=s=>document.querySelector(s),v=$('#review video'),sub=crypto.subtle
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const openBox=(key,a)=>sub.decrypt({name:'AES-GCM',iv:a.slice(0,12)},key,a.slice(12))
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(Math.floor(n%60)).padStart(2,'0')
const still=matchMedia('(prefers-reduced-motion:reduce)')
const dayName=d=>{const t=new Date(d+'T12:00');return (t.getMonth()+1)+'/'+t.getDate()+' 週'+'日一二三四五六'[t.getDay()]}
let active=0,url,focusTime,coach=null,box,data,day='',who=0,redraw=()=>{}
$('#out').onclick=()=>location.reload()
const load=async name=>{const r=await fetch(name);if(!r.ok)throw Error(name);return openBox(box,new Uint8Array(await r.arrayBuffer()))}
// Shuttle tracks are one encrypted file per playing day, fetched when that day is first shown.
const tracks={}
const trackOf=(d,id)=>data.tracks[d]?(tracks[d]??=load(data.tracks[d]).then(b=>JSON.parse(new TextDecoder().decode(b)))).then(t=>t[id]||null).catch(()=>{delete tracks[d];return null}):Promise.resolve(null)
$('#gate').onsubmit=async e=>{
 e.preventDefault()
 $('.go').disabled=true
 $('#msg').textContent='解密中…'
 try{
 const resp=await fetch('vault.json?v=8',{cache:'no-store'})
 if(!resp.ok)throw Error()
 const {slots,salt,data:sealed}=await resp.json()
 const raw=await sub.importKey('raw',new TextEncoder().encode($('#pass').value.trim()),'PBKDF2',false,['deriveKey'])
 const k=await sub.deriveKey({name:'PBKDF2',salt:decode(salt),iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['decrypt'])
 const {bytes,index}=await Promise.any(slots.map(async(s,index)=>({bytes:await openBox(k,decode(s)),index})))
 box=await sub.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
 data=JSON.parse(new TextDecoder().decode(await openBox(box,decode(sealed))))
 $('#gate').reset();$('#gate').hidden=true;$('#room').hidden=$('#out').hidden=false
 who=index;setupRallies();setupReview()
 const wanted=location.hash.slice(1)
 pickDay(data.days.some(d=>d.date===wanted)?wanted:data.days[0].date)
 }catch(err){$('#msg').textContent=err instanceof AggregateError?'密碼不符，請確認大小寫。':'無法開啟，請檢查網路後重試。'}
 $('.go').disabled=false
}
const videoOf=id=>data.videos[id]
const inDay=id=>!day||videoOf(id).date===day
function pickDay(d){
 day=d
 $('#days').replaceChildren(...[...data.days,...(data.days.length>1?[{date:''}]:[])].map(x=>{
 const b=document.createElement('button'),n=document.createElement('span')
 const own=data.rallies.filter(r=>!x.date||videoOf(r.v).date===x.date).length
 b.append(x.date?dayName(x.date):'全部日期');n.textContent=own+' 回合';b.append(n)
 b.setAttribute('aria-pressed',x.date===day);b.onclick=()=>pickDay(x.date);return b}))
 $('#days [aria-pressed=true]').scrollIntoView({block:'nearest',inline:'center'})
 const vids=Object.keys(data.videos).filter(inDay).sort((a,b)=>videoOf(b).date.localeCompare(videoOf(a).date)||videoOf(a).time.localeCompare(videoOf(b).time)||a.localeCompare(b))
 $('#stats').textContent=(day?dayName(day):data.days.length+' 天')+'　/　'+vids.length+' 支原片　/　'+data.rallies.filter(r=>inDay(r.v)).length+' 回合'
 redraw()
}
function buttons(sel,items,i,act){
 $(sel).replaceChildren(...items.map((label,j)=>{
 const b=document.createElement('button')
 b.textContent=label;b.setAttribute('aria-pressed',j===i)
 if(sel==='nav')b.style.setProperty('--dot',data.reviews?.[day]?.[data.list[j].name]?.color||data.list[j].color)
 b.onclick=()=>act(j);return b}))
}
function notes(sel,items){
 $(sel).replaceChildren(...items.flatMap(([h,d])=>[h,d].map((t,i)=>{
 const el=document.createElement(i?'p':'h3');el.textContent=t;return el})))
}

/* ---------- shuttle overlay ---------- */
// A track is a list of flights {f:first frame, p:[x,y,x,y…], w:1 right / -1 left, g:1 if guessed}, 30 per second, on a 960×540 picture.
function overlay(video){
 const canvas=video.parentElement.querySelector('canvas'),ctx=canvas.getContext('2d')
 const tint={1:'#dfff75','-1':'#ff9d5c',0:'#ffffff'}
 let flights=null,hits=[],mode='tail',pending=0
 function draw(time){
  const w=video.clientWidth,h=video.clientHeight,dpr=Math.min(devicePixelRatio||1,2)
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height)
  if(!flights||!mode||!w||!h)return
  const s=Math.min(w/960,h/540);ctx.setTransform(dpr*s,0,0,dpr*s,dpr*(w-960*s)/2,dpr*(h-540*s)/2)
  ctx.lineCap=ctx.lineJoin='round'
  const now=mode==='all'?1e9:time*30,reach=24,thin=Math.max(1,.62/s)
  let ball=null
  for(const q of flights){
   const last=q.f+q.p.length/2-1
   if(mode!=='all'&&(q.f>now||last<now-reach))continue
   const from=Math.max(0,mode==='all'?0:Math.ceil(now-reach-q.f)),to=Math.min(q.p.length/2-1,now-q.f),end=Math.floor(to)
   const pts=[];for(let i=from;i<=end;i++)pts.push([q.p[2*i],q.p[2*i+1],q.f+i])
   if(end<to&&end>=from){const a=to-end;pts.push([q.p[2*end]*(1-a)+q.p[2*end+2]*a,q.p[2*end+1]*(1-a)+q.p[2*end+3]*a,now])}
   if(pts.length<1)continue
   ctx.setLineDash(q.g?[3,7]:[])
   if(mode==='all'){
    ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
    ctx.globalAlpha=.5;ctx.strokeStyle='#0b1210';ctx.lineWidth=4.5*thin;ctx.stroke()
    ctx.globalAlpha=now-last<30?1:.55;ctx.strokeStyle=tint[q.w];ctx.lineWidth=2.4*thin;ctx.stroke()
   }else for(let i=1;i<pts.length;i++){
    const a=Math.max(0,1-(now-pts[i][2])/reach)
    ctx.globalAlpha=a;ctx.strokeStyle=tint[q.w];ctx.lineWidth=(1.2+4*a)*thin
    ctx.beginPath();ctx.moveTo(pts[i-1][0],pts[i-1][1]);ctx.lineTo(pts[i][0],pts[i][1]);ctx.stroke()
   }
   if(last>=now-.5)ball=[...pts.at(-1),q]
  }
  ctx.setLineDash([]);ctx.globalAlpha=1
  hits.forEach((c,i)=>{
   const age=mode==='all'?0:now-c.f;if(!c.x||age<0||age>(mode==='all'?1e9:20))return
   ctx.globalAlpha=mode==='all'?.95:1-age/20
   ctx.font='bold '+13*thin+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle'
   ctx.fillStyle='#101816';ctx.beginPath();ctx.arc(c.x,c.y,9.5*thin,0,7);ctx.fill()
   ctx.strokeStyle='#fff';ctx.lineWidth=1.4*thin;ctx.stroke();ctx.fillStyle='#fff';ctx.fillText(i+1,c.x,c.y+.5)
  })
  if(mode!=='all'&&ball&&!ball[3].g){
   ctx.globalAlpha=1;ctx.strokeStyle='#fff';ctx.lineWidth=2*thin;ctx.beginPath();ctx.arc(ball[0],ball[1],9*thin,0,7);ctx.stroke()
  }
 }
 // Prefer the exact time of the frame on screen; currentTime alone runs up to a frame ahead of the picture.
 const exact='requestVideoFrameCallback' in video
 function tick(_,meta){pending=0;draw(meta?.mediaTime??video.currentTime);next()}
 function next(){if(pending||!flights||!mode||mode==='all')return;pending=1;exact?video.requestVideoFrameCallback(tick):requestAnimationFrame(t=>{if(video.paused)pending=0;else tick(t)})}
 video.addEventListener('play',()=>{if(!exact)pending=0;next()})
 video.addEventListener('seeked',()=>{draw(video.currentTime);next()})
 new ResizeObserver(()=>draw(video.currentTime)).observe(video)
 return{
  set(track,contacts=[]){flights=track;hits=contacts;draw(video.currentTime||0);next()},
  mode(m){mode=m;draw(video.currentTime||0);next()}}
}

/* ---------- personal review ---------- */
const clipLayer=overlay(v)
let clipTrail=true
$('#clipTrail').onclick=()=>{clipTrail=!clipTrail;$('#clipTrail').setAttribute('aria-pressed',clipTrail);clipLayer.mode(clipTrail?'tail':'')}
function setupReview(){
 const list=data.list,files=data.files
 function player(i){
 who=i
 const p=list[i],clips=p.clips.map((c,k)=>[c,k]).filter(([c])=>inDay(c[0].split('-')[0]))
 for(const [date,entries] of Object.entries(data.reviews||{}).sort(([a],[b])=>a.localeCompare(b))){
  if(day&&day!==date)continue
  const extra=entries[p.name]
  if(extra)clips.unshift(...extra.clips.filter(c=>files[c[0]]).map(c=>[c,-1,extra]))
 }
 $('#room').style.setProperty('--accent',p.color)
 buttons('nav',list.map(x=>x.name),i,player)
 $('#personal').hidden=!clips.length;$('#noclips').hidden=!!clips.length
 if(!clips.length){active++;v.pause();$('#noclips').textContent=dayName(day)+' 還沒有 '+p.name+' 的個人分析。回合回放和球的軌跡已經可以看。';return}
 $('#who').textContent=p.name+'　'+p.level+' 級'
 $('#shirt').textContent=p.shirt+'　/　程度暫估'
 notes('#bio',[['優勢',p.plus],['優先調整',p.focus],['估級依據',p.why],['下次練球',p.drill]])
 // Every clip opens on the original footage at normal speed; the corrections appear once skeleton coaching is chosen.
 async function clip(j,skeleton=false){
 const seq=++active
 const [[id,at,title,obs,cue,tip],original,extra]=clips[j], [num,start]=id.split('-')
 const mediaId=id
 $('#view').hidden=!tip;$('#view').style.display=tip?'':'none'
 $('#shirt').textContent=(extra?.shirt||p.shirt)+'　/　'+(extra?'跨場次暫估':'程度暫估')
 $('#room').style.setProperty('--accent',extra?.color||p.color)
 const bio=extra||p
 notes('#bio',[['優勢',bio.plus],['優先調整',bio.focus],['估級依據',bio.why||p.why],['下次練球',bio.drill]])
 coach=skeleton?tip:null
 focusTime=skeleton?tip.t:at-Number(start)
 $('#play').classList.toggle('coach',skeleton)
 $('#skeleton').setAttribute('aria-pressed',skeleton);$('#original').setAttribute('aria-pressed',!skeleton)
 $('#skeleton').onclick=()=>clip(j,true)
 $('#original').onclick=()=>clip(j)
 $('#clipTrail').hidden=skeleton
 $('#speed').value='1'
 if(tip){$('#nowTag').textContent=tip.good?'做得好':'現在'
 $('#fixTag').textContent=tip.good?'再進一步':'改成'
 $('#tips').classList.toggle('good',!!tip.good)
 $('#now').textContent=tip.now;$('#fix').textContent=tip.fix;$('#practice').textContent=tip.drill}
 buttons('#clips',clips.map(([x],k)=>String(k+1).padStart(2,'0')+'　'+x[2]),j,k=>{clip(k);$('nav').scrollIntoView()})
 $('#prev').onclick=()=>clip((j+clips.length-1)%clips.length)
 $('#next').onclick=()=>clip((j+1)%clips.length)
 $('#freeze').textContent=(skeleton?'看怎麼改 ':'焦點定格 ')+(j+1)+'/'+clips.length
 $('#title').textContent=title
 $('#meta').textContent=dayName(videoOf(num).date)+'　/　'+videoOf(num).name+'　'+clock(+start)+' 起　·　焦點 '+clock(at)
 notes('#notes',[['看動作　/　'+clock(at),obs],['再看一次',cue]])
 v.pause();v.removeAttribute('src');v.load();if(url)URL.revokeObjectURL(url)
 clipLayer.set(null)
 $('#status').textContent='正在載入片段…'
 try{
 const [plain,track]=await Promise.all([load(files[skeleton?'c'+i+'-'+original:mediaId]),skeleton?null:trackOf(videoOf(num).date,mediaId)])
 if(seq!==active)return
 url=URL.createObjectURL(new Blob([plain],{type:'video/mp4'}))
 v.src=url;$('#status').textContent='';clipLayer.set(track&&track.t)
 if(!still.matches&&!$('#review').hidden)v.play().catch(()=>{})
 }catch{if(seq===active)$('#status').textContent='載入失敗，請再點一次片段。'}
 }
 clip(0)
 }
 setupReview.show=()=>player(who)
}
const rate=()=>{v.playbackRate=Number($('#speed').value)}
$('#speed').onchange=rate;v.onloadedmetadata=rate
function play(t){if(v.readyState){v.currentTime=t;rate();v.play().catch(()=>{$('#status').textContent='請點影片上的播放鍵。'})}}
$('#key').onclick=()=>{$('#speed').value=coach?'1':'0.5';play(Math.max(0,focusTime-(coach?2:1.25)))}
$('#again').onclick=()=>play(0)
// The skeleton clip already holds its key frame for five seconds; four seconds in, the target pose is drawn.
$('#freeze').onclick=()=>{if(v.readyState){v.pause();v.currentTime=focusTime+(coach?4:0)}}
$('#loop').onclick=()=>{v.loop=!v.loop;$('#loop').setAttribute('aria-pressed',v.loop)}
window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url)})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})

/* ---------- rallies ---------- */
// A rally: {v:video, s:start, e:end, g:group 0–3, n:shots or null, by:'manual'|'auto'|'guess', h:[contact seconds]}
function setupRallies(){
 const rows=data.rallies,files=data.files,labels=['1–3 拍','4–6 拍','7–9 拍','10 拍以上']
 const video=$('#match'),select=$('#sources'),list=$('#rallyList'),layer=overlay(video)
 const tag={manual:'核對',auto:'自動',guess:'估計'}
 let group=3,items=[],position=0,request=0,blob,slow=false,mode='matches'
 const sourceName=r=>(day?'':dayName(videoOf(r.v).date)+'　')+videoOf(r.v).name+'　'+clock(r.s)
 const countOf=r=>r.n?r.n+' 拍':labels[r.g]
 function show(name){
  mode=name;const on=name==='matches'
  v.pause();video.pause()
  $('#review').hidden=on;$('#matches').hidden=!on
  $('#individual').setAttribute('aria-pressed',!on)
  $('#distribution').setAttribute('aria-pressed',on)
  if(on){active++;$('#room').style.setProperty('--accent','#dfff75');draw()}else {request++;setupReview.show()}
 }
 $('#distribution').onclick=()=>show('matches')
 $('#individual').onclick=()=>show('review')
 redraw=()=>{
  const vids=Object.keys(data.videos).filter(inDay).sort((a,b)=>videoOf(b).date.localeCompare(videoOf(a).date)||videoOf(a).time.localeCompare(videoOf(b).time)||a.localeCompare(b))
  select.replaceChildren(new Option(vids.length+' 支原片','') ,...vids.map(id=>new Option((day?'':dayName(videoOf(id).date)+' ')+videoOf(id).time+'　'+videoOf(id).name,id)))
  $('#lineup').textContent=Object.entries(data.reviews?.[day]||{}).map(([name,p])=>name+' · '+p.shirt).join('　 ')
  $('#lineup').hidden=!$('#lineup').textContent
  $('#dayTitle').textContent=(day?dayName(day):'全部日期')+' 回合回放'
  group=3;select.value='';show(mode)
 }
 select.onchange=()=>{group=3;draw()}
 for(const b of $('#trail').children)b.onclick=()=>{
  for(const o of $('#trail').children)o.setAttribute('aria-pressed',o===b)
  $('#ways').hidden=!b.dataset.mode;layer.mode(b.dataset.mode)}
 function draw(){
  const subset=rows.filter(r=>select.value?r.v===select.value:inDay(r.v))
  const counts=labels.map((_,g)=>subset.filter(r=>r.g===g).length)
  if(!counts[group])group=counts.findLastIndex(n=>n>0)
  const longest=Math.max(0,...subset.map(r=>r.n||0)),checked=subset.filter(r=>r.by==='manual').length
  $('#total').textContent=subset.length?'共 '+subset.length+' 回合，'+checked+' 球已核對。'+(longest?'最長約 '+longest+' 拍。':'')+'點選區間即可回看。':'這支影片沒有找到完整回合。'
  $('#histogram').replaceChildren(...labels.map((label,g)=>{
   const b=document.createElement('button')
   b.disabled=!counts[g];b.setAttribute('aria-pressed',g===group)
   const bar=document.createElement('progress');bar.max=subset.length||1;bar.value=counts[g]
   b.append(label,bar,counts[g]+' 球')
   b.onclick=()=>{group=g;draw()}
   return b
  }))
  items=subset.filter(r=>r.g===group).sort((a,b)=>(b.n||0)-(a.n||0)||(b.e-b.s)-(a.e-a.s))
  $('#range').textContent=(labels[group]||'')+'　/　'+items.length+' 回合'
  list.replaceChildren(...items.map((r,i)=>{
   const b=document.createElement('button'),t=document.createElement('span')
   t.textContent=countOf(r)+'　'+tag[r.by];b.append(sourceName(r),t)
   b.onclick=()=>{open(i,true);$('#caption').scrollIntoView({block:'start'})}
   return b
  }))
  list.scrollTop=0
  if(items.length)open(0,false);else{request++;video.pause();video.removeAttribute('src');video.load();layer.set(null);$('#caption').textContent='';$('#hits').hidden=true}
 }
 async function open(i,play){
  const seq=++request
  position=(i+items.length)%items.length
  const row=items[position],id='r'+row.v+'-'+row.s
  Array.from(list.children).forEach((b,k)=>b.setAttribute('aria-pressed',k===position))
  const picked=list.children[position]
  if(picked.offsetTop<list.scrollTop||picked.offsetTop+picked.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=picked.offsetTop
  $('#caption').textContent=sourceName(row)+'　/　'+countOf(row)+'（'+tag[row.by]+'）　'+(position+1)+'/'+items.length
  const hits=(row.h||[]).map(t=>t-row.s)
  $('#hits').hidden=!hits.length
  $('#hitNote').textContent=row.by==='manual'?'拍數已核對，時間點為近似值。':'自動判斷，'
  $('#hitRow').replaceChildren(...hits.map((t,k)=>{
   const b=document.createElement('button')
   b.textContent=k+1;b.setAttribute('aria-label','第 '+(k+1)+' 拍');b.setAttribute('aria-pressed',false)
   b.onclick=()=>{video.currentTime=Math.max(0,t-.35);video.play().catch(()=>{})}
   return b
  }))
  $('#count').textContent='0'
  video.ontimeupdate=()=>{
   const done=hits.filter(t=>t<=video.currentTime+.04).length
   $('#count').textContent=done
   Array.from($('#hitRow').children).forEach((b,k)=>b.setAttribute('aria-pressed',k===done-1))
  }
  video.pause();video.removeAttribute('src');video.load();layer.set(null)
  if(blob)URL.revokeObjectURL(blob)
  $('#loading').textContent='正在載入回合…'
  try{
   const [bytes,track]=await Promise.all([load(files[id]),trackOf(videoOf(row.v).date,id)])
   if(seq!==request)return
   blob=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}))
   video.src=blob;video.playbackRate=slow?.5:1
   layer.set(track&&track.t,track?track.h:[])
   $('#loading').textContent=track&&track.t.length?'':'這一球沒有追到軌跡。'
   if(play&&!$('#matches').hidden)video.play().catch(()=>{if(seq===request)$('#loading').textContent='請點播放鍵開始。'})
  }catch{if(seq===request)$('#loading').textContent='回合載入失敗，請重新點選。'}
 }
 $('#backward').onclick=()=>items.length&&open(position-1,true)
 $('#forward').onclick=()=>items.length&&open(position+1,true)
 $('#half').onclick=()=>{slow=!slow;video.playbackRate=slow?.5:1;$('#half').setAttribute('aria-pressed',slow)}
 window.addEventListener('pagehide',()=>{if(blob)URL.revokeObjectURL(blob)})
}
