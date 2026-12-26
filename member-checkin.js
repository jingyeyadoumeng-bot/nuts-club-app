/* NUTS CLUB QR check-in, on-device decoding and fallback code entry. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),start=$('nuts-self-scan-start'),stop=$('nuts-self-scan-stop'),reader=$('nuts-self-scan-reader'),status=$('nuts-self-scan-status'),checkout=$('nuts-self-checkout'),state=$('nuts-visit-state'),history=$('nuts-visit-history'),photo=$('nuts-qr-photo'),manual=$('nuts-manual-code'),manualSubmit=$('nuts-manual-submit'),alternatives=$('nuts-checkin-alternatives');
if(!start||!stop||!reader||!status||!checkout||!state||!history)return;
let scanning=false,stream=null,generation=0,busy=false,active=null,statusBusy=false,photoBusy=false;
const say=t=>status.textContent=t;
const logged=()=>!!session?.access_token&&!$('member').hidden;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function codeFrom(raw){
 const text=String(raw||'').trim();
 if(/^NUTS-CHECKIN:/i.test(text)){const value=text.slice('NUTS-CHECKIN:'.length).trim();return uuid.test(value)?value.toLowerCase():null}
 try{
  const u=new URL(text);
  if(![location.origin,'https://nuts-club-app.onrender.com'].includes(u.origin)||u.pathname.toLowerCase()!=='/checkin.html')return null;
  const token=new URLSearchParams(u.hash.slice(1)).get('code')||u.searchParams.get('code');
  return uuid.test(token||'')?token.toLowerCase():null;
 }catch{return null}
}
function buttons(){
 start.hidden=active===true||scanning;stop.hidden=!scanning;checkout.hidden=active!==true;
 start.disabled=busy;checkout.disabled=busy;if(alternatives)alternatives.hidden=active===true;if(manualSubmit)manualSubmit.disabled=busy||photoBusy;if(photo)photo.disabled=busy||photoBusy;
}
function halt(){generation++;scanning=false;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}reader.replaceChildren();reader.style.display='none';buttons()}
async function visitRpc(name,body={}){if(!logged())throw Error('会員アプリにログインしてください。');return request('/rest/v1/rpc/'+name,'POST',body)}
async function refresh(){
 if(!logged()){active=null;state.textContent='来店状況を確認中…';history.textContent='';halt();say('');return}
 if(statusBusy)return;statusBusy=true;const uid=session.user.id;
 try{const q=await visitRpc('nuts_member_visit_status');if(!logged()||session.user.id!==uid)return;active=q.checked_in===true;
 state.textContent=active?'✓ チェックイン中（来店中）':'未チェックイン';
 history.textContent='累計来店回数：'+Number(q.visit_count||0).toLocaleString('ja-JP')+'回'+(active&&q.checked_in_at?'　来店 '+new Date(q.checked_in_at).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'}):'');
 if(active&&scanning)halt();buttons();
 }catch(e){if(logged())state.textContent='来店状況を取得できません。';buttons()}
 finally{statusBusy=false}
}
async function checkin(code){
 if(busy||!logged())return;busy=true;halt();buttons();say('QRを認識しました。来店登録中…');
 try{const result=await visitRpc('nuts_member_self_checkin',{p_code:code});
 if(!['checked_in','already_checked_in'].includes(result))throw Error('チェックイン結果を確認できませんでした');
 active=true;state.textContent='✓ チェックイン中（来店中）';say(result==='checked_in'?'✓ チェックイン完了！ご来店ありがとうございます。':'✓ すでにチェックイン済みです。');
 if(manual)manual.value='';await refresh();window.nutsRefreshStoreStatus?.();window.nutsVisitActivityRefresh?.();
 }catch(e){say(e.message+' 最新の店舗QRを読み取るか、店舗コードをご入力ください。')}
 finally{busy=false;buttons()}
}
const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
function decode(source,w,h,crop=false,max=1400){
 if(typeof jsQR!=='function'||!ctx||!w||!h)return null;
 const fraction=crop?0.62:1,sw=Math.max(1,Math.round(w*fraction)),sh=Math.max(1,Math.round(h*fraction)),sx=Math.floor((w-sw)/2),sy=Math.floor((h-sh)/2);
 const ratio=Math.min(1,max/Math.max(sw,sh));canvas.width=Math.max(1,Math.round(sw*ratio));canvas.height=Math.max(1,Math.round(sh*ratio));
 ctx.drawImage(source,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
 const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
 return jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
}
async function scan(){
 if(busy||scanning||active===true||!logged())return;
 if(!navigator.mediaDevices?.getUserMedia){say('カメラが使えません。「QRを読み取れないとき」から店舗コードをご入力ください。');return}
 if(typeof jsQR!=='function'){say('QR読み取り機能を読み込めませんでした。ページを更新するか、店舗コードを入力してください。');return}
 scanning=true;const own=++generation;buttons();say('カメラを起動中…');
 try{
  // Request camera on the original tap (no CDN loading before permission).
  const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});
  if(own!==generation||!logged()||document.hidden){camera.getTracks().forEach(t=>t.stop());if(own===generation)halt();return}
  stream=camera;const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.muted=true;video.setAttribute('playsinline','');video.setAttribute('muted','');video.srcObject=stream;
  reader.replaceChildren(video);const guide=document.createElement('div');guide.className='scan-guide';reader.append(guide);reader.style.display='block';await video.play();
  reader.scrollIntoView({block:'center',behavior:'smooth'});say('QR全体が枠内に入るように、少し離して映してください。');
  const track=camera.getVideoTracks?.()[0];try{if(track?.getCapabilities?.().focusMode?.includes('continuous'))await track.applyConstraints({advanced:[{focusMode:'continuous'}]})}catch{}
  let frames=0,invalid=false,started=Date.now();
  while(scanning&&own===generation){
   if(video.readyState>=2&&video.videoWidth>0){
    let result=decode(video,video.videoWidth,video.videoHeight,false,1280);
    if(!result)result=decode(video,video.videoWidth,video.videoHeight,true,1280);
    if(result){const code=codeFrom(result.data);if(code){await checkin(code);break}invalid=true;say('QRを認識しましたが店舗チェックイン用ではありません。最新のスタッフQRを読み取ってください。')}
    if(!result&&!invalid&&++frames%12===0)say('QR全体が見える距離で明るさを調整してください。写真・店舗コードでも登録できます。');
   }else if(Date.now()-started>10000){throw Error('カメラ映像を取得できませんでした')}
   await new Promise(r=>setTimeout(r,230));
  }
 }catch(e){if(own!==generation)return;halt();const hint=e.name==='NotAllowedError'?'カメラの許可が拒否されています。':e.name==='NotReadableError'?'カメラを他のアプリが使用している可能性があります。':(e.message||'カメラを起動できませんでした。');say(hint+' 「QRを読み取れないとき」から店舗コード・写真で登録できます。')}
}
if(manualSubmit&&manual){
 const submit=()=>{if(!logged()||busy)return;const code=manual.value.replace(/[\s-]/g,'').toLowerCase();if(!/^[0-9a-f]{12}$/.test(code)){say('店舗コードは12桁（0〜9、A〜F）です。');return}checkin(code)};
 manualSubmit.addEventListener('click',submit);manual.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit()}});
}
if(photo)photo.addEventListener('change',async()=>{
 const file=photo.files?.[0];if(!file||busy||photoBusy||!logged())return;halt();photoBusy=true;buttons();say('写真のQRを確認しています…');
 let imageUrl;try{
  imageUrl=URL.createObjectURL(file);const image=new Image();image.src=imageUrl;await new Promise((resolve,reject)=>{if(image.complete&&image.naturalWidth)return resolve();image.onload=resolve;image.onerror=()=>reject(Error('写真を読み込めませんでした'))});
  let result=decode(image,image.naturalWidth,image.naturalHeight,false,2200)||decode(image,image.naturalWidth,image.naturalHeight,false,1100)||decode(image,image.naturalWidth,image.naturalHeight,true,1600);
  const code=result&&codeFrom(result.data);if(!code){say('有効な店舗QRを認識できませんでした。QR部分が大きく写った写真を選ぶか、店舗コードを入力してください。');return}
  await checkin(code);
 }catch(e){say(e.message+' 店舗コードでも来店登録できます。')}
 finally{if(imageUrl)URL.revokeObjectURL(imageUrl);photo.value='';photoBusy=false;buttons()}
});
start.addEventListener('click',scan);stop.addEventListener('click',()=>{halt();say('読み取りを終了しました。')});
checkout.addEventListener('click',async()=>{if(busy||!logged()||!confirm('チェックアウト（退店）しますか？'))return;busy=true;buttons();say('チェックアウト中…');try{const r=await visitRpc('nuts_member_self_checkout');if(!['checked_out','not_checked_in'].includes(r))throw Error('退店結果を確認できませんでした');active=false;say(r==='checked_out'?'✓ チェックアウト完了！またのご来店をお待ちしています。':'すでに退店済みです。');await refresh();window.nutsRefreshStoreStatus?.()}catch(e){say(e.message)}finally{busy=false;buttons()}});
new MutationObserver(()=>refresh()).observe($('member'),{attributes:true,attributeFilter:['hidden']});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(stream)halt()}else refresh()});
window.addEventListener('pagehide',halt);setInterval(()=>{if(!document.hidden)refresh()},10000);
buttons();refresh();
})();