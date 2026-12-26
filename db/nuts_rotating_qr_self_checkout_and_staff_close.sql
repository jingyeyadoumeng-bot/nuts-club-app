-- NUTS CLUB rotating store QR, member checkout and staff closing.
create schema if not exists nuts_checkin_private;
revoke all on schema nuts_checkin_private from public, anon, authenticated;
grant usage on schema nuts_checkin_private to authenticated;
create table if not exists nuts_checkin_private.store_qr (
  id integer primary key check (id=1),
  enabled boolean not null default false,
  token text,
  expires_at timestamptz
);
alter table nuts_checkin_private.store_qr enable row level security;
revoke all on nuts_checkin_private.store_qr from public, anon, authenticated;
insert into nuts_checkin_private.store_qr(id) values(1) on conflict do nothing;

create or replace function nuts_checkin_private.visit_action(p_action text,p_member_id uuid,p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  v_id bigint;
  v_qr nuts_checkin_private.store_qr%rowtype;
  v_staff boolean;
  v_target uuid;
  v_count integer;
  v_now timestamptz;
  v_since timestamptz;
begin
  if v_uid is null then raise exception 'ログインが必要です'; end if;
  select exists(select 1 from public.staff_members where user_id=v_uid and role in ('owner','admin','manager','staff')) into v_staff;
  if p_action in ('staff_checkin','staff_checkout','qr_start','qr_refresh','qr_stop','close') and not v_staff then
    raise exception 'スタッフ権限が必要です';
  end if;
  if p_action='status' then
    select checked_in_at into v_since from public.nuts_visits where member_id=v_uid and checked_out_at is null;
    return jsonb_build_object('checked_in',v_since is not null,'checked_in_at',v_since,
      'visit_count',(select count(*) from public.nuts_visits where member_id=v_uid),
      'current_guests',(select current_guests from public.club_settings where id=1));
  end if;
  -- Serialize mutations before changing or counting visits; prevents stale concurrent counts.
  perform pg_advisory_xact_lock(71026012,1);
  v_now:=clock_timestamp();
  if p_action in ('qr_start','qr_refresh','qr_stop','close','member_checkin') then
    select * into v_qr from nuts_checkin_private.store_qr where id=1 for update;
  end if;
  if p_action='qr_start' or p_action='qr_refresh' then
    if p_action='qr_refresh' and not v_qr.enabled then return jsonb_build_object('enabled',false); end if;
    if not v_qr.enabled or v_qr.expires_at is null or v_qr.expires_at<=v_now then
      update nuts_checkin_private.store_qr set enabled=true,token=gen_random_uuid()::text,expires_at=v_now+interval '2 minutes' where id=1 returning * into v_qr;
    end if;
    return jsonb_build_object('enabled',true,'code',v_qr.token,'expires_at',v_qr.expires_at,
      'remaining_seconds',greatest(0,extract(epoch from v_qr.expires_at-v_now)));
  elsif p_action='qr_stop' or p_action='close' then
    update nuts_checkin_private.store_qr set enabled=false,token=null,expires_at=null where id=1;
    if p_action='qr_stop' then return jsonb_build_object('enabled',false); end if;
    update public.nuts_visits set checked_out_at=v_now,checked_out_by=v_uid where checked_out_at is null;
    get diagnostics v_count=row_count;
    return jsonb_build_object('closed',v_count);
  end if;
  if p_action in ('member_checkin','member_checkout') then v_target:=v_uid;
  elsif p_action in ('staff_checkin','staff_checkout') then v_target:=p_member_id;
  else raise exception '不明な操作です';
  end if;
  if p_action in ('member_checkin','staff_checkin') then
    if not exists(select 1 from public.profiles where id=v_target) then raise exception '会員情報が見つかりません'; end if;
    if p_action='member_checkin' then
      if not v_qr.enabled or v_qr.expires_at is null or v_qr.expires_at<=v_now or p_code is null or p_code is distinct from v_qr.token then
        raise exception 'QRコードが無効または期限切れです。最新の店舗QRを読み取ってください';
      end if;
    end if;
    insert into public.nuts_visits(member_id,checked_in_by) values(v_target,case when p_action='staff_checkin' then v_uid else null end)
      on conflict(member_id) where checked_out_at is null do nothing returning id into v_id;
    return jsonb_build_object('result',case when v_id is null then 'already_checked_in' else 'checked_in' end);
  else
    update public.nuts_visits set checked_out_at=v_now,checked_out_by=case when p_action='staff_checkout' then v_uid else null end
      where member_id=v_target and checked_out_at is null returning id into v_id;
    return jsonb_build_object('result',case when v_id is null then 'not_checked_in' else 'checked_out' end);
  end if;
end $$;
revoke all on function nuts_checkin_private.visit_action(text,uuid,text) from public,anon,authenticated;
grant execute on function nuts_checkin_private.visit_action(text,uuid,text) to authenticated;

create or replace function public.nuts_member_self_checkin(p_code text)
returns text language sql security invoker set search_path='' as $$
select nuts_checkin_private.visit_action('member_checkin',null,p_code)->>'result'
$$;
create or replace function public.nuts_member_self_checkout()
returns text language sql security invoker set search_path='' as $$
select nuts_checkin_private.visit_action('member_checkout',null,null)->>'result'
$$;
create or replace function public.nuts_member_visit_status()
returns jsonb language sql security invoker set search_path='' as $$
select nuts_checkin_private.visit_action('status',null,null)
$$;
create or replace function public.nuts_staff_visit(p_member_id uuid,p_action text)
returns text language sql security invoker set search_path='' as $$
select nuts_checkin_private.visit_action(case p_action when 'checkin' then 'staff_checkin' when 'checkout' then 'staff_checkout' else 'invalid' end,p_member_id,null)->>'result'
$$;
create or replace function public.nuts_staff_store_qr(p_action text)
returns jsonb language sql security invoker set search_path='' as $$
select nuts_checkin_private.visit_action(case p_action when 'start' then 'qr_start' when 'refresh' then 'qr_refresh' when 'stop' then 'qr_stop' else 'invalid' end,null,null)
$$;
create or replace function public.nuts_staff_close_visits()
returns jsonb language sql security invoker set search_path='' as $$
select nuts_checkin_private.visit_action('close',null,null)
$$;
revoke execute on function public.nuts_member_self_checkin(text),public.nuts_member_self_checkout(),public.nuts_member_visit_status(),public.nuts_staff_visit(uuid,text),public.nuts_staff_store_qr(text),public.nuts_staff_close_visits() from public,anon,authenticated;
grant execute on function public.nuts_member_self_checkin(text),public.nuts_member_self_checkout(),public.nuts_member_visit_status(),public.nuts_staff_visit(uuid,text),public.nuts_staff_store_qr(text),public.nuts_staff_close_visits() to authenticated;
