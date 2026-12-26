(()=>{'use strict';
const $=id=>document.getElementById(id),host=$('storeQR'),start=$('nutsStoreQrStart'),stop=$('nutsStoreQrStop'),close=$('nutsCloseVisits'),status=$('nutsStoreQrStatus'),shortCode=$('nutsShortCode'),shortPanel=$('nutsShortCodePanel');
if(!host||!start||!stop||!close||!status)return;
let enabled=false,loading=false,code=null,deadline=0,lastSync=0;
const visible=()=>!document.hidden&&!$('visits').hidden&&!$('workspace').hidden&&!!role&&!!session?.access_token;
function clear(message){enabled=false;code=null;deadline=0;host.replaceChildren();host.hidden=true;shortPanel.hidden=true;shortCode.textContent='';stop.hidden=true;start.hidden=false;status.textContent=message}
function expired(){host.replaceChildren();host.hidden=true;shortPanel.hidden=true;shortCode.textContent='';code=null;status.textContent='QR更新中…'}
function render(q){
 if(!q?.enabled){clear('店舗QRは停止中です。');return}
 if(typeof QRCode!=='function')throw Error('QR表示ライブラリが読み込めません。ページを再読み込みしてください。');
 enabled=true;deadline=Date.now()+Math.max(0,Number(q.remaining_seconds||0)*1000);start.hidden=true;stop.hidden=false;
 if(!q.code||deadline<=Date.now()){expired();return}
 if(code!==q.code){
  const url=new URL('/checkin.html','https://nuts-club-app.onrender.com');url.hash='code='+encodeURIComponent(q.code);
  // Render exact integer-pixel modules with a four-module quiet zone. The encoder is pinned locally.
  const qr=new QRCode(document.createElement('div'),{text:url.href,width:320,height:320,correctLevel:QRCode.CorrectLevel.M});
  const matrix=qr._oQRCode,n=matrix.getModuleCount(),scale=Math.max(4,Math.floor(340/(n+8))),canvas=document.createElement('canvas');
  canvas.width=canvas.height=(n+8)*scale;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#000';for(let row=0;row<n;row++)for(let col=0;col<n;col++)if(matrix.isDark(row,col))ctx.fillRect((col+4)*scale,(row+4)*scale,scale,scale);
  canvas.style.cssText='display:block;width:100%;height:auto;image-rendering:pixelated';canvas.setAttribute('aria-label','店舗チェックインQRコード');
  host.replaceChildren(canvas);code=q.code;shortCode.textContent=q.code.replaceAll('-','').slice(0,12).toUpperCase().match(/.{4}/g).join('-');
 }shortPanel.hidden=false;
 host.hidden=false;tick();
}
function tick(){
 if(!enabled)return;
 const seconds=Math.ceil((deadline-Date.now())/1000);
 if(seconds<=0){expired();return}
 status.textContent='有効期限まで '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+'　自動更新中';
}
async function sync(action){
 if(loading||!visible())return;
 loading=true;start.disabled=true;stop.disabled=true;close.disabled=true;
 try{const q=await rpc('nuts_staff_store_qr',{p_action:action});lastSync=Date.now();if(visible())render(q);else clear('店舗QRを表示するには開始を押してください。')}
 catch(e){clear('QRを表示・更新できませんでした：'+e.message)}
 finally{loading=false;start.disabled=false;stop.disabled=false;close.disabled=false}
}
start.onclick=()=>sync('start');stop.onclick=()=>sync('stop');
close.onclick=async()=>{
 if(loading||!visible()||!confirm('全員を退店処理し、店舗QRを停止しますか？来店履歴は保存されます。'))return;
 loading=true;close.disabled=true;start.disabled=true;stop.disabled=true;
 try{const q=await rpc('nuts_staff_close_visits',{});clear('閉店処理完了：QRを停止しました。');$('nutsVisitMessage').textContent=q.closed+'名の退店処理が完了しました。';await window.nutsStaffVisitRefresh?.()}
 catch(e){$('nutsVisitMessage').textContent='閉店処理に失敗：'+e.message}
 finally{loading=false;close.disabled=false;start.disabled=false;stop.disabled=false}
};
setInterval(()=>{
 if(!visible()){if(enabled)clear('店舗QRを表示するには開始を押してください。');return}
 if(!enabled)return;tick();if(deadline-Date.now()<=0||Date.now()-lastSync>=10000)sync('refresh')
},1000);
$('signout').addEventListener('click',()=>clear('店舗QRを表示するには開始を押してください。'));
document.addEventListener('visibilitychange',()=>{if(document.hidden){host.hidden=true;shortPanel.hidden=true}else if(enabled&&visible()){expired();sync('refresh')}});
})();