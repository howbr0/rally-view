'use strict'
const $=s=>document.querySelector(s),v=$('video'),sub=crypto.subtle
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const openBox=(key,a)=>sub.decrypt({name:'AES-GCM',iv:a.slice(0,12)},key,a.slice(12))
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(Math.floor(n%60)).padStart(2,'0')
let active=0,url,focusTime
$('#out').onclick=()=>location.reload()
$('#gate').onsubmit=async e=>{
 e.preventDefault()
 $('.go').disabled=true
 $('#msg').textContent='解密中…'
 try{
 const resp=await fetch('vault.json?v=3',{cache:'no-store'})
 if(!resp.ok)throw Error()
 const {slots,salt,data}=await resp.json()
 const raw=await sub.importKey('raw',new TextEncoder().encode($('#pass').value.trim()),'PBKDF2',false,['deriveKey'])
 const k=await sub.deriveKey({name:'PBKDF2',salt:decode(salt),iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['decrypt'])
 const {bytes,index}=await Promise.any(slots.map(async(s,index)=>({bytes:await openBox(k,decode(s)),index})))
 const master=await sub.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
 const {list,files,rallies}=JSON.parse(new TextDecoder().decode(await openBox(master,decode(data))))
 const ids=Object.keys(files).filter(id=>!id.startsWith('r'))
 $('#stats').textContent=new Set(ids.map(id=>id.split('-')[0])).size+' 支原片・'+ids.length+' 段無聲剪輯・'+list.reduce((a,p)=>a+p.clips.length,0)+' 則分析'
 $('#gate').reset();$('#gate').hidden=true;$('#room').hidden=$('#out').hidden=false
 function buttons(sel,items,i,act){
 $(sel).replaceChildren(...items.map((label,j)=>{
 const b=document.createElement('button')
 b.textContent=label;b.setAttribute('aria-pressed',j===i)
 if(sel==='nav')b.style.setProperty('--dot',list[j].color)
 b.onclick=()=>act(j);return b}))
 }
 function notes(sel,items){
 $(sel).replaceChildren(...items.flatMap(([h,d])=>[h,d].map((t,i)=>{
 const el=document.createElement(i?'p':'h3');el.textContent=t;return el})))
 }
 function player(i){
 const p=list[i]
 $('#room').style.setProperty('--accent',p.color)
 buttons('nav',list.map(x=>x.name),i,player)
 $('#who').textContent=p.name+'　'+p.level+' 級'
 $('#shirt').textContent=p.shirt+'　/　程度暫估'
 notes('#bio',[['優勢',p.plus],['優先調整',p.focus],['估級依據',p.why],['下次練球',p.drill]])
 async function clip(j){
 const seq=++active
 const [id,at,title,obs,cue]=p.clips[j], [num,start]=id.split('-')
 focusTime=at-Number(start)
 buttons('#clips',p.clips.map((x,k)=>(/^110[257]-/.test(x[0])?'新':String(k+1).padStart(2,'0'))+'　'+x[2]),j,k=>{clip(k);$('nav').scrollIntoView()})
 $('#prev').onclick=()=>clip((j+p.clips.length-1)%p.clips.length)
 $('#next').onclick=()=>clip((j+1)%p.clips.length)
 $('#freeze').textContent='焦點定格 '+(j+1)+'/'+p.clips.length
 $('#title').textContent=title
 $('#meta').textContent=p.name+'　/　IMG_'+num+'　'+clock(+start)+' 起　·　焦點 '+clock(at)
 notes('#notes',[['看動作　/　'+clock(at),obs],['再看一次',cue]])
 v.pause();v.removeAttribute('src');v.load();if(url)URL.revokeObjectURL(url)
 $('#status').textContent='正在載入片段…'
 try{
 const r=await fetch(files[id])
 if(!r.ok)throw Error()
 const plain=await openBox(master,new Uint8Array(await r.arrayBuffer()))
 if(seq!==active)return
 url=URL.createObjectURL(new Blob([plain],{type:'video/mp4'}))
 v.src=url;$('#status').textContent=''
 }catch{if(seq===active)$('#status').textContent='載入失敗，請再點一次片段。'}
 }
 clip(0)
 }
 player(index)
 setupRallies(rallies,master,files)
 }catch(err){$('#msg').textContent=err instanceof AggregateError?'密碼不符，請確認大小寫。':'無法開啟，請檢查網路後重試。'}
 $('.go').disabled=false
}
const rate=()=>{v.playbackRate=Number($('select').value)}
$('select').onchange=rate;v.onloadedmetadata=rate
function play(t){if(v.readyState){v.currentTime=t;rate();v.play().catch(()=>{$('#status').textContent='請點影片上的播放鍵。'})}}
$('#key').onclick=()=>{$('select').value='0.5';play(Math.max(0,focusTime-1.25))}
$('#again').onclick=()=>play(0)
$('#freeze').onclick=()=>{if(v.readyState){v.pause();v.currentTime=focusTime}}
$('#loop').onclick=()=>{v.loop=!v.loop;$('#loop').setAttribute('aria-pressed',v.loop)}
window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url)})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
function setupRallies(rows,master,files){
 const labels=['1–3 拍','4–6 拍','7–9 拍','10 拍以上']
 const video=$('#match'),select=$('#sources'),box=$('#rallyList')
 let group=3,items=[],position=0,request=0,blob,slow=false,ready=false
 const sourceName=r=>'IMG_'+r[0]+'　'+clock(r[1])
 for(const n of new Set(rows.map(r=>r[0])))select.add(new Option('IMG_'+n,n))
 function show(on){
  v.pause();video.pause()
  $('#review').hidden=on;$('#matches').hidden=!on
  $('#individual').setAttribute('aria-pressed',!on)
  $('#distribution').setAttribute('aria-pressed',on)
  $('#room').style.setProperty('--accent',on?'#dfff75':listColor())
  if(on&&!ready){ready=true;draw()}
 }
 function listColor(){return $('nav button[aria-pressed=true]').style.getPropertyValue('--dot')}
 $('#distribution').onclick=()=>show(true)
 $('#individual').onclick=()=>show(false)
 if(location.hash==='#rallies')show(true)
 select.onchange=draw
 function draw(){
  const subset=rows.filter(r=>!select.value||String(r[0])===select.value)
  const counts=labels.map((_,g)=>subset.filter(r=>r[3]===g).length)
  if(!counts[group])group=counts.findLastIndex(n=>n>0)
  $('#total').textContent='納入 '+subset.length+' 回合，其中 '+(counts[2]+counts[3])+' 回合估計達 7 拍以上。點選區間即可回看。'
  $('#histogram').replaceChildren(...labels.map((label,g)=>{
   const b=document.createElement('button'),pct=counts[g]*100/subset.length
   b.disabled=!counts[g];b.setAttribute('aria-pressed',g===group)
   const bar=document.createElement('progress');bar.max=subset.length;bar.value=counts[g]
   b.append(label,bar,counts[g]+' 球 · '+pct.toFixed(1)+'%')
   b.onclick=()=>{group=g;draw()}
   return b
  }))
  items=subset.filter(r=>r[3]===group).sort((a,b)=>(b[2]-b[1])-(a[2]-a[1]))
  $('#range').textContent=labels[group]+'　/　'+items.length+' 回合，依片長排列'
  box.replaceChildren(...items.map((r,i)=>{
   const b=document.createElement('button')
   b.textContent='▶　'+sourceName(r)+'　'+(r[2]-r[1])+' 秒'
   b.onclick=()=>{load(i,true);$('#caption').scrollIntoView({block:'start'})}
   return b
  }))
  box.scrollTop=0
  load(0,false)
 }
 async function load(i,play){
  const seq=++request
  position=(i+items.length)%items.length
  const row=items[position]
  Array.from(box.children).forEach((b,k)=>b.setAttribute('aria-pressed',k===position))
  const picked=box.children[position]
  if(picked.offsetTop<box.scrollTop||picked.offsetTop+picked.offsetHeight>box.scrollTop+box.clientHeight)box.scrollTop=picked.offsetTop
  $('#caption').textContent=sourceName(row)+'　/　估計 '+labels[group]+'　('+ (position+1)+'/'+items.length+')'
  video.pause();video.removeAttribute('src');video.load()
  if(blob)URL.revokeObjectURL(blob)
  $('#loading').textContent='正在載入回合…'
  try{
   const r=await fetch(files['r'+row[0]+'-'+row[1]])
   if(!r.ok)throw Error()
   const bytes=await openBox(master,new Uint8Array(await r.arrayBuffer()))
   if(seq!==request)return
   blob=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}))
   video.src=blob;video.playbackRate=slow ? 0.5 : 1
   $('#loading').textContent=''
   if(play&&!$('#matches').hidden)video.play().catch(()=>{if(seq===request)$('#loading').textContent='請點播放鍵開始。'})
  }catch{if(seq===request)$('#loading').textContent='回合載入失敗，請重新點選。'}
 }
 $('#backward').onclick=()=>load(position-1,true)
 $('#forward').onclick=()=>load(position+1,true)
 $('#half').onclick=()=>{slow=!slow;video.playbackRate=slow ? 0.5 : 1;$('#half').setAttribute('aria-pressed',slow)}
 window.addEventListener('pagehide',()=>{if(blob)URL.revokeObjectURL(blob)})
}


