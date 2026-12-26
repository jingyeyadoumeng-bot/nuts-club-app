CREATE OR REPLACE FUNCTION nuts_checkin_private.visit_action(p_action text, p_member_id uuid, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      if not v_qr.enabled or v_qr.expires_at is null or v_qr.expires_at<=v_now or p_code is null or (lower(p_code) is distinct from v_qr.token and lower(p_code) is distinct from left(replace(v_qr.token,'-',''),12)) then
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
end $function$
;
