alter table public.tenant_exit_debt_transfers
  add column if not exists exit_ym integer,
  add column if not exists exit_date_jalali text,
  add column if not exists description text;

alter table public.tenant_exit_debt_transfers
  alter column transaction_id drop not null,
  alter column tenant_transaction_id drop not null;

create index if not exists tenant_exit_debt_transfers_owner_period_idx
  on public.tenant_exit_debt_transfers(building_id, owner_account_id, exit_ym);
create index if not exists tenant_exit_debt_transfers_tenant_category_idx
  on public.tenant_exit_debt_transfers(building_id, tenant_account_id, category);

create or replace function public.app_transfer_tenant_exit_debt(
  p_token uuid, p_account_id uuid, p_category text,
  p_exit_date_jalali text, p_exit_date date, p_month_days integer
) returns jsonb
language plpgsql security definer set search_path=public
as $function$
declare
  me public.accounts; a public.accounts; owner_acc public.accounts;
  v_preview jsonb; v_due bigint; v_paid bigint; v_amount bigint;
  v_label text; v_ym integer; v_transfer_id uuid;
begin
  me := public.bm_admin(p_token);
  perform pg_advisory_xact_lock(hashtextextended('tenant-exit-debt:'||p_account_id::text,0));
  select * into a from public.accounts
   where id=p_account_id and building_id=me.building_id and is_active for update;
  if not found or a.occupancy<>'مستأجر' then raise exception 'حساب فعال مستأجر پیدا نشد'; end if;
  if p_category not in ('charge','water','gas','parking','repair','fixed') then raise exception 'نوع بدهی نامعتبر است'; end if;
  select * into owner_acc from public.accounts
   where building_id=me.building_id and unit_no=a.unit_no and is_active
     and occupancy in ('مالک','مالک ساکن')
   order by (occupancy='مالک ساکن') desc,is_primary desc,created_at desc
   limit 1 for update;
  if not found then raise exception 'حساب فعال مالک این واحد پیدا نشد'; end if;
  v_preview := public.app_preview_account_exit(
    p_token,p_account_id,p_exit_date_jalali,p_exit_date,p_month_days,null,null,null,null
  );
  case p_category
    when 'charge' then v_due:=coalesce((v_preview->'totals'->>'charge')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'charge_paid')::bigint,0); v_label:='شارژ';
    when 'water' then v_due:=coalesce((v_preview->'totals'->>'water')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'water_paid')::bigint,0); v_label:='قبض آب';
    when 'gas' then v_due:=coalesce((v_preview->'totals'->>'gas')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'gas_paid')::bigint,0); v_label:='قبض گاز';
    when 'parking' then v_due:=coalesce((v_preview->'totals'->>'parking')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'parking_paid')::bigint,0); v_label:='پارکینگ';
    when 'repair' then v_due:=coalesce((v_preview->'totals'->>'saving')::bigint,0)+coalesce((v_preview->'totals'->>'repair_expenses')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'saving_paid')::bigint,0); v_label:='پس‌انداز و تعمیرات';
    when 'fixed' then v_due:=coalesce((v_preview->'totals'->>'fixed')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'fixed_paid')::bigint,0); v_label:='سایر هزینه‌های ثابت';
  end case;
  v_amount:=greatest(v_due-v_paid,0);
  if v_amount<=0 then raise exception 'برای این ردیف بدهی قابل انتقالی باقی نمانده است'; end if;
  v_ym:=(v_preview->>'exit_ym')::integer;
  insert into public.tenant_exit_debt_transfers(
    building_id,tenant_account_id,owner_account_id,unit_no,category,amount,
    transaction_id,tenant_transaction_id,created_by,exit_ym,exit_date_jalali,description
  ) values (
    me.building_id,a.id,owner_acc.id,a.unit_no,p_category,v_amount,
    null,null,me.id,v_ym,p_exit_date_jalali,
    'بدهی '||v_label||' منتقل‌شده از مستأجر «'||coalesce(a.full_name,'')||'»'
  ) returning id into v_transfer_id;
  return jsonb_build_object('ok',true,'transfer_id',v_transfer_id,'amount',v_amount,
    'owner_account_id',owner_acc.id,'category',p_category,
    'description','بدهی '||v_label||' منتقل‌شده از مستأجر «'||coalesce(a.full_name,'')||'»',
    'transactions_created',0);
end
$function$;

do $migration$
declare v_def text; v_old text; v_new text;
begin
  v_def := pg_get_functiondef('public.app_preview_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure);
  v_old := $old$      and (t.account_id=a.id or t.account_id is null);
    v_total_paid := v_total_paid + v_paid;$old$;
  v_new := $new$      and (t.account_id=a.id or t.account_id is null);
    if a.occupancy='مستأجر' then
      v_paid := v_paid + coalesce((select sum(x.amount) from public.tenant_exit_debt_transfers x
        where x.building_id=me.building_id and x.tenant_account_id=a.id and x.category=v_cat),0);
    end if;
    v_total_paid := v_total_paid + v_paid;$new$;
  if position(v_old in v_def)=0 then raise exception 'Could not locate recurring-category paid calculation in app_preview_account_exit'; end if;
  v_def := replace(v_def,v_old,v_new);
  v_old := $old$     and t.category like 'fixed:%' and t.ym between v_start and v_exit_ym;
  v_total_paid := v_total_paid + v_fixed_paid;$old$;
  v_new := $new$     and t.category like 'fixed:%' and t.ym between v_start and v_exit_ym;
  if a.occupancy='مستأجر' then
    v_fixed_paid := v_fixed_paid + coalesce((select sum(x.amount) from public.tenant_exit_debt_transfers x
      where x.building_id=me.building_id and x.tenant_account_id=a.id and x.category='fixed'),0);
  end if;
  v_total_paid := v_total_paid + v_fixed_paid;$new$;
  if position(v_old in v_def)=0 then raise exception 'Could not locate fixed-category paid calculation in app_preview_account_exit'; end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;

  v_def := pg_get_functiondef('public.app_report(uuid,integer,integer)'::regprocedure);
  v_old := $old$  into transfer_charge,transfer_water,transfer_gas,transfer_repair,transfer_parking,transfer_fixed
  from public.transactions
  where building_id=me.building_id and account_id=a.id
    and tx_type='انتقال بدهی' and source='tenant_exit_selected_debt_transfer'
    and ym=v_ym;$old$;
  v_new := $new$  into transfer_charge,transfer_water,transfer_gas,transfer_repair,transfer_parking,transfer_fixed
  from public.tenant_exit_debt_transfers
  where building_id=me.building_id and owner_account_id=a.id and exit_ym=v_ym;$new$;
  if position(v_old in v_def)=0 then raise exception 'Could not locate current-period transfer aggregation in app_report'; end if;
  v_def := replace(v_def,v_old,v_new);
  v_old := $old$  due_prev:=due_prev+expense_due_prev+fixed_due_prev+
    coalesce((select sum(amount) from public.transactions t
      where t.building_id=me.building_id and t.account_id=a.id
        and t.tx_type='انتقال بدهی' and t.source='tenant_exit_selected_debt_transfer'
        and t.ym between greatest(v_start,coalesce(a.start_ym,v_start)) and v_prev),0);$old$;
  v_new := $new$  due_prev:=due_prev+expense_due_prev+fixed_due_prev+
    coalesce((select sum(amount) from public.tenant_exit_debt_transfers t
      where t.building_id=me.building_id and t.owner_account_id=a.id
        and t.exit_ym between greatest(v_start,coalesce(a.start_ym,v_start)) and v_prev),0);$new$;
  if position(v_old in v_def)=0 then raise exception 'Could not locate prior-period transfer aggregation in app_report'; end if;
  v_def := replace(v_def,v_old,v_new);
  execute v_def;
end
$migration$;

grant execute on function public.app_transfer_tenant_exit_debt(uuid,uuid,text,text,date,integer) to anon, authenticated;
revoke all on function public.app_transfer_tenant_exit_debt(uuid,uuid,text,text,date,integer) from public;
