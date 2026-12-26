/* NUTS CLUB member check-in. Camera is requested only by a user action. */
(()=>{
'use strict';
const $=id=>document.getElementById(id),start=$('nuts-self-scan-start'),stop=$('nuts-self-scan-stop'),reader=$('nuts-self-scan-reader'),status=$('nuts-self-scan-status'),checkout=$('nuts-self-checkout'),state=$('nuts-visit-state'),history=$('nuts-visit-history');
if(!start||!stop||!reader||!status||!checkout||!state||!history)return;
let scanning=false,stream=null,generation=0,busy=false,active=null,statusBusy=false,loadPromise=null;
const say=t=>status.textContent=t;
const logged=()=>!!session?.access_token&&!$('member').hidden;
function codeFrom(raw){try{const u=new URL(raw);if(u.origin!==location.origin||u.pathname!=='/checkin.html')return null;const token=new URLSearchParams(u.hash.slice(1)).get('code')||u.searchParams.get('code');return /^[0-9a-f-]{36}$/i.test(token||'')?token:null}catch{return null}}
function buttons(){start.hidden=active===true||scanning;stop.hidden=!scanning;checkout.hidden=active!==true;start.disabled=busy||active===null;checkout.disabled=busy}
function halt(){generation++;scanning=false;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}reader.replaceChildren();reader.style.display='none';buttons()}
async function visitRpc(name,body={}){if(!logged())throw Error('会員アプリにログインしてください。');return request('/rest/v1/rpc/'+name,'POST',body)}
async function refresh(){
 if(!logged()){active=null;state.textContent='来店状況を確認中…';history.textContent='';halt();say('');return}
 if(statusBusy)return;statusBusy=true;const uid=session.user.id;
 try{const q=await visitRpc('nuts_member_visit_status');if(!logged()||session.user.id!==uid)return;active=q.checked_in===true;
 state.textContent=active?'✓ チェックイン中（来店中）':'未チェックイン';
 history.textContent='累計来店回数：'+Number(q.visit_count||0).toLocaleString('ja-JP')+'回'+(active&&q.checked_in_at?'　来店 '+new Date(q.checked_in_at).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'}):'');
 if(active&&scanning)halt();buttons();
 }catch(e){if(logged()){state.textContent='来店状況を取得できません。';if(active===null){start.disabled=false}say('通信を確認して再読み込みしてください。 '+e.message)}}
 finally{statusBusy=false}
}
function loadScanner(){if(typeof jsQR==='function')return Promise.resolve();if(loadPromise)return loadPromise;loadPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';script.onload=()=>typeof jsQR==='function'?resolve():reject(Error('QR読み取り機能を取得できません'));script.onerror=()=>reject(Error('QR読み取り機能を取得できません'));document.head.appendChild(script)}).catch(e=>{loadPromise=null;throw e});return loadPromise}
async function checkin(code){
 if(busy)return;busy=true;halt();buttons();say('チェックイン中…');
 try{const result=await visitRpc('nuts_member_self_checkin',{p_code:code});
 if(!['checked_in','already_checked_in'].includes(result))throw Error('チェックイン結果を確認できませんでした');
 active=true;say(result==='checked_in'?'✓ チェックイン完了！ご来店ありがとうございます。':'✓ すでにチェックイン済みです。');
 await refresh();window.nutsRefreshStoreStatus?.();window.nutsVisitActivityRefresh?.();
 }catch(e){say(e.message+' 最新の店舗QRを読み取るか、スタッフにお声がけください。')}
 finally{busy=false;buttons()}
}
async function scan(){
 if(busy||scanning||active===true||!logged())return;
 if(!navigator.mediaDevices?.getUserMedia){say('カメラが利用できません。スマホ標準のカメラで店舗QRを読み取るか、スタッフにお声がけください。');return}
 scanning=true;const own=++generation;buttons();say('カメラの利用を許可してください。');
 try{
 await loadScanner();if(own!==generation)return;
 const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:960},height:{ideal:720}},audio:false});
 if(own!==generation||!logged()||document.hidden){camera.getTracks().forEach(t=>t.stop());return}
 stream=camera;const video=document.createElement('video');video.autoplay=true;video.playsInline=true;video.muted=true;video.srcObject=stream;reader.append(video);reader.style.display='block';await video.play();
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});say('最新の店舗QRコードをカメラに映してください。');
 while(scanning&&own===generation){
  if(video.readyState>=2&&video.videoWidth>0){
   const ratio=Math.min(1,720/video.videoWidth);canvas.width=Math.round(video.videoWidth*ratio);canvas.height=Math.round(video.videoHeight*ratio);ctx.drawImage(video,0,0,canvas.width,canvas.height);
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),result=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
   if(result){const code=codeFrom(result.data);if(code){await checkin(code);break}else say('NUTS CLUBの最新の店舗QRを読み取ってください。')}
  }
  await new Promise(r=>setTimeout(r,180));
 }
 }catch(e){if(own!==generation)return;halt();say('カメラを起動できませんでした。端末のカメラ許可をご確認ください。標準カメラまたはスタッフ受付も利用できます。')}
}
start.addEventListener('click',scan);stop.addEventListener('click',()=>{halt();say('読み取りを終了しました。')});
checkout.addEventListener('click',async()=>{if(busy||!logged()||!confirm('チェックアウト（退店）しますか？'))return;busy=true;buttons();say('チェックアウト中…');try{const r=await visitRpc('nuts_member_self_checkout');if(!['checked_out','not_checked_in'].includes(r))throw Error('退店結果を確認できませんでした');active=false;say(r==='checked_out'?'✓ チェックアウト完了！またのご来店をお待ちしています。':'すでに退店済みです。');await refresh();window.nutsRefreshStoreStatus?.()}catch(e){say(e.message)}finally{busy=false;buttons()}});
new MutationObserver(()=>refresh()).observe($('member'),{attributes:true,attributeFilter:['hidden']});
document.addEventListener('visibilitychange',()=>{if(document.hidden)halt();else refresh()});
window.addEventListener('pagehide',halt);setInterval(()=>{if(!document.hidden)refresh()},10000);
buttons();refresh();
})();