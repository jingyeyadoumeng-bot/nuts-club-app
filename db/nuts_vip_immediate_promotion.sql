
-- Keep existing points and staff overrides; automatically promote normal ranks.
-- Only trusted server-side balance routines may write points or rank overrides.
revoke insert, update on public.profiles from anon, authenticated;
revoke insert (total_points, vip_tier_override, store_currency), update (total_points, vip_tier_override, store_currency) on public.profiles from anon, authenticated;
grant insert (id,display_name,gender), update (display_name,gender) on public.profiles to authenticated;

create or replace function public.nuts_vip_promote_on_points()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare target text; ranks constant text[] := array['BRONZE','SILVER','GOLD','PLATINUM','BLACK VIP'];
begin
 if new.vip_tier_override is not null then return new; end if;
 target := public.get_vip_rank(new.total_points);
 insert into public.nuts_vip_status as s(member_id,current_tier)
 values(new.id,target)
 on conflict(member_id) do update set current_tier=excluded.current_tier,review_from=now(),updated_at=now()
 where s.demoted_from is null and array_position(ranks,excluded.current_tier)>array_position(ranks,s.current_tier);
 return new;
end $$;
revoke all on function public.nuts_vip_promote_on_points() from public, anon, authenticated;
create trigger nuts_vip_promote_on_points after update of total_points,vip_tier_override on public.profiles
for each row when (old.total_points is distinct from new.total_points or old.vip_tier_override is distinct from new.vip_tier_override)
execute function public.nuts_vip_promote_on_points();

create or replace function public.nuts_vip_review()
returns integer language plpgsql security invoker set search_path = '' as $$
declare p record; s record; earned90 bigint; earned30 bigint; visits90 integer;
 target text; next_tier text; new_demoted text; changed integer:=0;
 ranks constant text[] := array['BRONZE','SILVER','GOLD','PLATINUM','BLACK VIP'];
begin
 for p in select id,total_points,vip_tier_override from public.profiles order by id for update loop
   target:=public.get_vip_rank(p.total_points);
   insert into public.nuts_vip_status(member_id,current_tier) values(p.id,target) on conflict do nothing;
   if p.vip_tier_override is not null then continue; end if;
   select * into s from public.nuts_vip_status where member_id=p.id for update;
   next_tier:=s.current_tier; new_demoted:=s.demoted_from;
   if s.demoted_from is null and array_position(ranks,target)>array_position(ranks,s.current_tier) then
     next_tier:=target;
   else
     select coalesce(sum(delta),0) into earned90 from public.club_balance_log where member_id=p.id and balance_type='points' and delta>0 and created_at>=now()-interval '90 days';
     select earned90+coalesce(sum(reward_points),0) into earned90 from public.quest_claims where member_id=p.id and status='approved' and reviewed_at>=now()-interval '90 days';
     select coalesce(sum(delta),0) into earned30 from public.club_balance_log where member_id=p.id and balance_type='points' and delta>0 and created_at>=now()-interval '30 days';
     select earned30+coalesce(sum(reward_points),0) into earned30 from public.quest_claims where member_id=p.id and status='approved' and reviewed_at>=now()-interval '30 days';
     select count(*) into visits90 from public.nuts_visits where member_id=p.id and checked_in_at>=now()-interval '90 days';
     if s.demoted_from='BLACK VIP' and earned30>=40000 and p.total_points>=300000 then next_tier:='BLACK VIP';new_demoted:=null;
     elsif s.demoted_from='PLATINUM' and earned30>=15000 and p.total_points>=100000 then next_tier:='PLATINUM';new_demoted:=null;
     elsif s.review_from<=now()-interval '90 days' then
       if s.current_tier='BLACK VIP' and (earned90<40000 or visits90<12) then next_tier:='PLATINUM';new_demoted:='BLACK VIP';
       elsif s.current_tier='PLATINUM' and (earned90<15000 or visits90<6) then next_tier:='GOLD';new_demoted:='PLATINUM';
       end if;
     end if;
   end if;
   if next_tier<>s.current_tier then
     update public.nuts_vip_status set current_tier=next_tier,demoted_from=new_demoted,review_from=now(),updated_at=now() where member_id=p.id;
     changed:=changed+1;
   elsif s.current_tier in ('PLATINUM','BLACK VIP') and s.review_from<=now()-interval '90 days' then
     update public.nuts_vip_status set review_from=now(),updated_at=now() where member_id=p.id;
   end if;
 end loop;
 return changed;
end $$;
revoke all on function public.nuts_vip_review() from public, anon, authenticated;

-- All existing profiles are reassessed once, without changing any balances or overrides.
select public.nuts_vip_review();
