const vipRanks=[['BRONZE',0],['SILVER',5000],['GOLD',25000],['PLATINUM',100000],['BLACK VIP',300000]];
let vipRefreshSequence=0;
function vipRankView(profile,activity){
 const points=Math.max(0,Number(profile.total_points)||0);
 const earned=vipRanks.filter(r=>points>=r[1]).at(-1);
 const override=vipRanks.find(r=>r[0]===profile.vip_tier_override);
 const current=override||vipRanks.find(r=>r[0]===activity?.current_tier)||earned;
 const next=vipRanks[vipRanks.indexOf(current)+1];
 const demoted=!override&&vipRanks.find(r=>r[0]===activity?.demoted_from);
 let progress=next?Math.max(0,Math.min(100,Math.round((points-current[1])/(next[1]-current[1])*100))):100;
 let label=next?'NEXT RANK · '+next[0]:'MAX RANK · BLACK VIP';
 let detail=next?'あと '+Math.max(0,next[1]-points).toLocaleString()+' NP で '+next[0]+' に昇格':'最高ランクに到達しています ✦';
 if(override){label='STAFF RANK · '+current[0];detail='スタッフ設定ランク適用中（自動昇格・維持判定は停止）';progress=100}
 else if(demoted){
  const target=demoted[0]==='BLACK VIP'?40000:15000,earned30=Math.max(0,Number(activity.earned30)||0);
  progress=Math.min(100,Math.round(Math.min(earned30/target,points/demoted[1])*100));
  label='COMEBACK · '+demoted[0];
  detail='復帰条件：直近30日であと '+Math.max(0,target-earned30).toLocaleString()+' NP ＋ 累計NPあと '+Math.max(0,demoted[1]-points).toLocaleString()+' NP';
  if(progress===100)detail='復帰条件達成・次回自動判定で復帰';
 }
 return {points,tier:current[0],progress,label,detail,override:!!override};
}
async function refreshVipRank(){
 const id=session?.user?.id;
 if(!id||document.getElementById('member')?.hidden)return;
 const seq=++vipRefreshSequence;
 try{
  const rows=await request('/rest/v1/profiles?select=total_points,vip_tier_override&id=eq.'+encodeURIComponent(id));
  const profile=rows[0];if(!profile)return;
  const activity=(await request('/rest/v1/rpc/nuts_member_vip_progress','POST',{}))?.[0]||null;
  if(seq!==vipRefreshSequence||session?.user?.id!==id||document.getElementById('member')?.hidden)return;
  const view=vipRankView(profile,activity);
  document.getElementById('tier').textContent=view.tier;
  document.getElementById('vip-card').dataset.tier=view.tier;
  document.getElementById('points').textContent=view.points.toLocaleString();
  document.getElementById('vip-current-rank').textContent=view.tier;
  document.getElementById('vip-progress-fill').style.width=view.progress+'%';
  document.getElementById('vip-progress-track').setAttribute('aria-valuenow',String(view.progress));
  document.getElementById('vip-progress-label').textContent=view.label;
  document.getElementById('vip-progress-detail').textContent=view.detail;
  document.querySelectorAll('.vip-tier-row').forEach(row=>row.classList.toggle('active',row.dataset.rank===view.tier));
  if(typeof window.nutsRenderVipActivity==='function')window.nutsRenderVipActivity(activity,view);
 }catch(e){console.warn('VIP rank:',e.message);if(seq===vipRefreshSequence)document.getElementById('vip-progress-detail').textContent='ランクを取得できませんでした。再読み込みしてください。'}
}
document.addEventListener('DOMContentLoaded',()=>{
 const member=document.getElementById('member');if(!member)return;
 document.getElementById('reload')?.addEventListener('click',refreshVipRank);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshVipRank()});
 setInterval(()=>{if(!document.hidden)refreshVipRank()},30000);
});
