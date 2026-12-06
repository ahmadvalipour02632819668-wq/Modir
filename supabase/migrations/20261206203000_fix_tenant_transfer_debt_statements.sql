-- Keep tenant transferred obligations out of their remaining debt list.
-- Show transferred obligations on the owner's statement as unpaid, independently
-- of historical/general credits. No transaction rows are created or changed.
do $patch$
declare
  v_def text;
  v_tenant_adjust text := $tenant$
  if me.occupancy = 'مستأجر' then
    with src as (
      select e.value,e.ord,
        coalesce((e.value->>'amount')::bigint,0) original_amount,
        case
          when e.value->>'category' in ('charge','water','gas','parking') then
            coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr
              where tr.building_id=me.building_id and tr.tenant_account_id=me.id
                and tr.exit_ym=(e.value->>'ym')::int and tr.category=e.value->>'category'),0)
          when e.value->>'category'='repair' or e.value->>'category' like 'expense:%' then
            coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr
              where tr.building_id=me.building_id and tr.tenant_account_id=me.id
                and tr.exit_ym=(e.value->>'ym')::int and tr.category='repair'),0)
          else 0 end transfer_amount
      from jsonb_array_elements(raw_rows) with ordinality e(value,ord)
    ), adjusted as (
      select s.value,s.ord,
        case when s.value->>'category'='repair' or s.value->>'category' like 'expense:%'
          then greatest(s.original_amount-greatest(s.transfer_amount-
            coalesce((select sum(s2.original_amount) from src s2
              where s2.ord<s.ord and (s2.value->>'category'='repair' or s2.value->>'category' like 'expense:%')
                and s2.value->>'ym'=s.value->>'ym'),0),0),0)
          else greatest(s.original_amount-s.transfer_amount,0) end amount_after
      from src s
    )
    select coalesce(jsonb_agg(jsonb_set(value,'{amount}',to_jsonb(amount_after)) order by ord)
      filter(where amount_after>0),'[]'::jsonb) into raw_rows from adjusted;
  end if;
$tenant$;
  v_owner_append text := $owner$
  if me.occupancy <> 'مستأجر' then
    for d in select tr.category,tr.amount,tr.description,tr.exit_ym
      from public.tenant_exit_debt_transfers tr
      where tr.building_id=me.building_id and tr.owner_account_id=me.id and tr.exit_ym<=stop_ym
      order by tr.created_at
    loop
      out_rows:=out_rows||jsonb_build_array(jsonb_build_object(
        'ym',d.exit_ym,'year',d.exit_ym/100,'month',d.exit_ym%100,
        'month_name',public.bm_month_name(d.exit_ym%100),'category',d.category,
        'category_name',case d.category when 'gas' then 'قبض گاز - بدهی منتقل‌شده از مستأجر'
          when 'water' then 'قبض آب - بدهی منتقل‌شده از مستأجر'
          when 'charge' then 'شارژ - بدهی منتقل‌شده از مستأجر'
          when 'repair' then 'تعمیرات - بدهی منتقل‌شده از مستأجر'
          when 'parking' then 'پارکینگ - بدهی منتقل‌شده از مستأجر'
          else 'بدهی منتقل‌شده از مستأجر' end,
        'amount',d.amount,'original_amount',d.amount,'credit_applied',0,
        'transferred_from_tenant',true,'description',d.description));
    end loop;
  end if;
$owner$;
  v_admin_tenant text;
  v_admin_owner text;
begin
  v_def:=pg_get_functiondef('public.app_get_user_debts(uuid,integer)'::regprocedure);
  v_def:=replace(v_def,
    'if me.occupancy = ''مستأجر'' then' || substring(v_def from position('if me.occupancy = ''مستأجر'' then' in v_def) + length('if me.occupancy = ''مستأجر'' then') for position('  end if;' in substring(v_def from position('if me.occupancy = ''مستأجر'' then' in v_def)) - length('if me.occupancy = ''مستأجر'' then')),
    v_tenant_adjust);
  v_def:=replace(v_def,'  return out_rows;',v_owner_append || E'\n  return out_rows;');
  execute v_def;

  v_admin_tenant:=replace(v_tenant_adjust,'me.occupancy','acc.occupancy');
  v_admin_tenant:=replace(v_admin_tenant,'me.id','acc.id');
  v_admin_owner:=replace(v_owner_append,'me.occupancy','acc.occupancy');
  v_admin_owner:=replace(v_admin_owner,'me.id','acc.id');
  v_admin_owner:=replace(v_admin_owner,'out_rows','rows');
  v_def:=pg_get_functiondef('public.app_get_unit_account_debts_for_admin(uuid,integer,integer)'::regprocedure);
  v_def:=replace(v_def,
    'if acc.occupancy = ''مستأجر'' then' || substring(v_def from position('if acc.occupancy = ''مستأجر'' then' in v_def) + length('if acc.occupancy = ''مستأجر'' then') for position('  end if;' in substring(v_def from position('if acc.occupancy = ''مستأجر'' then' in v_def)) - length('if acc.occupancy = ''مستأجر'' then')),
    v_admin_tenant);
  v_def:=replace(v_def,'    accounts_json := accounts_json || jsonb_build_array(jsonb_build_object(',
    v_admin_owner || E'\n    accounts_json := accounts_json || jsonb_build_array(jsonb_build_object(');
  execute v_def;
end
$patch$;