(()=>{'use strict';
const APP_BUILD='20261226-vip1';
let updating=false,reg=null,refreshShown=false;
function reloadApp(){
 if(updating)return;updating=true;
 const url=new URL(location.href);url.searchParams.set('appv',APP_BUILD);
 if(url.href===location.href)location.reload();else location.replace(url.href);
}
function showUpdatePrompt(){
 if(refreshShown)return;refreshShown=true;
 const banner=document.createElement('aside');banner.id='nuts-version-update';banner.setAttribute('role','status');
 banner.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 12px);left:12px;right:12px;z-index:9999;max-width:470px;margin:auto;padding:12px;background:#18160f;border:1px solid #c6a466;border-radius:12px;color:#f5dfaf;box-shadow:0 6px 24px #0009;display:flex;align-items:center;gap:10px';
 const text=document.createElement('span');text.textContent='新しいアプリの更新があります';text.style.cssText='flex:1;font-size:14px;font-weight:700';
 const b=document.createElement('button');b.type='button';b.textContent='更新する';b.style.cssText='width:auto;margin:0;padding:10px 12px;font-size:14px;white-space:nowrap';b.onclick=reloadApp;
 const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','あとで更新');close.style.cssText='width:auto;margin:0;padding:8px;background:#302b24;color:#fff';close.onclick=()=>{banner.remove();refreshShown=false};banner.append(text,b,close);document.body.append(banner);
}
let checking=false;
async function checkUpdate(){
 if(document.hidden||checking)return;checking=true;
 try{
  const r=await fetch('/app-version.json',{cache:'no-store'});if(r.ok){const data=await r.json();if(data.version&&data.version!==APP_BUILD)showUpdatePrompt()}
  if(reg)await reg.update();
 }catch{}finally{checking=false}
}
document.addEventListener('DOMContentLoaded',()=>{document.getElementById('nuts-app-refresh')?.addEventListener('click',reloadApp)});
if('serviceWorker'in navigator){
 let existingController=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(existingController)checkUpdate();existingController=true});
 window.addEventListener('load',async()=>{try{reg=await navigator.serviceWorker.register('/service-worker.js',{updateViaCache:'none'});await checkUpdate()}catch{}});
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});
window.addEventListener('focus',checkUpdate);
setInterval(checkUpdate,120000);
let promptEvent=null;const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;if(standalone)return;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;show()});function show(){if(document.getElementById('nuts-install-hint'))return;const banner=document.createElement('aside');banner.id='nuts-install-hint';banner.setAttribute('aria-label','アプリの追加方法');banner.innerHTML='<div><strong>♠ NUTS CLUBをアプリに</strong><p id="nuts-install-message">ホーム画面に追加すると、アプリのように起動できます。</p></div><div class="nuts-install-actions"><button type="button" id="nuts-install-action">追加方法を見る</button><button type="button" class="secondary" id="nuts-install-close" aria-label="閉じる">×</button></div>';document.body.append(banner);banner.querySelector('#nuts-install-close').onclick=()=>{sessionStorage.setItem('nuts-install-dismissed','1');banner.remove()};banner.querySelector('#nuts-install-action').onclick=async()=>{if(promptEvent){const p=promptEvent;promptEvent=null;await p.prompt();return}const ios=/iPhone|iPad|iPod/.test(navigator.userAgent);banner.querySelector('#nuts-install-message').textContent=ios?'Safariで開いて共有ボタンから「ホーム画面に追加」を選んでね。':'ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選んでね。'};}if(sessionStorage.getItem('nuts-install-dismissed')==='1')return;window.addEventListener('load',()=>{setTimeout(show,1300)});window.addEventListener('appinstalled',()=>document.getElementById('nuts-install-hint')?.remove())})();