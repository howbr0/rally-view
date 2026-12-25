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
 const resp=await fetch('vault.json?v=2',{cache:'no-store'})
 if(!resp.ok)throw Error()
 const {slots,salt,data}=await resp.json()
 const raw=await sub.importKey('raw',new TextEncoder().encode($('#pass').value.trim()),'PBKDF2',false,['deriveKey'])
 const k=await sub.deriveKey({name:'PBKDF2',salt:decode(salt),iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['decrypt'])
 const {bytes,index}=await Promise.any(slots.map(async(s,index)=>({bytes:await openBox(k,decode(s)),index})))
 const master=await sub.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
 const {list,files}=JSON.parse(new TextDecoder().decode(await openBox(master,decode(data))))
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
 buttons('#clips',p.clips.map((x,k)=>'0'+(k+1)+'　'+x[2]),j,k=>{clip(k);$('nav').scrollIntoView()})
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
 }catch(err){$('#msg').textContent=err instanceof AggregateError?'密碼不符，請確認大小寫。':'無法開啟，請檢查網路後重試。'}
 $('.go').disabled=false
}
const rate=()=>{v.playbackRate=Number($('select').value)}
$('select').onchange=rate;v.onloadedmetadata=rate
function play(t){if(v.readyState){v.currentTime=t;rate();v.play().catch(()=>{$('#status').textContent='請點影片上的播放鍵。'})}}
$('#key').onclick=()=>{$('select').value='0.5';play(Math.max(0,focusTime-1.25))}
$('#again').onclick=()=>play(0)
$('#loop').onclick=()=>{v.loop=!v.loop;$('#loop').setAttribute('aria-pressed',v.loop)}
window.addEventListener('pagehide',()=>{if(url)URL.revokeObjectURL(url)})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
