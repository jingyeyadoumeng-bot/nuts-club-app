(()=>{'use strict';
const $=id=>document.getElementById(id),host=$('storeQR'),start=$('nutsStoreQrStart'),stop=$('nutsStoreQrStop'),close=$('nutsCloseVisits'),status=$('nutsStoreQrStatus');
if(!host||!start||!stop||!close||!status)return;
let enabled=false,loading=false,code=null,deadline=0,lastSync=0;
const visible=()=>!document.hidden&&!$('visits').hidden&&!$('workspace').hidden&&!!role&&!!session?.access_token;
function clear(message){enabled=false;code=null;deadline=0;host.replaceChildren();host.hidden=true;stop.hidden=true;start.hidden=false;status.textContent=message}
function expired(){host.replaceChildren();host.hidden=true;code=null;status.textContent='QR更新中…'}
function render(q){
 if(!q?.enabled){clear('店舗QRは停止中です。');return}
 if(typeof QRCode!=='function')throw Error('QR表示ライブラリが読み込めません。ページを再読み込みしてください。');
 enabled=true;deadline=Date.now()+Math.max(0,Number(q.remaining_seconds||0)*1000);start.hidden=true;stop.hidden=false;
 if(!q.code||deadline<=Date.now()){expired();return}
 if(code!==q.code){const url=new URL('/checkin.html',location.origin);url.hash='code='+encodeURIComponent(q.code);host.replaceChildren();new QRCode(host,{text:url.href,width:220,height:220,colorDark:'#101010',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});code=q.code}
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
document.addEventListener('visibilitychange',()=>{if(document.hidden){host.hidden=true}else if(enabled&&visible()){expired();sync('refresh')}});
})();