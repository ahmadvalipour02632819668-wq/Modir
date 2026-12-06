-- Tenant exit transfers are non-cash reclassifications.
-- Allocate each transferred category against the tenant's original obligations
-- oldest-first, independent of the exit date; preserve transfer metadata for UI.
do $fix$
declare f text; old_block text; new_block text; st int; en int;
begin
 new_block := $tenant$
  if me.occupancy = 'مستأجر' then
    with src as (
      select e.value,e.ord,coalesce((e.value->>'amount')::bigint,0) original_amount,
        tx.category source_category,
        case
          when e.value->>'category' in ('charge','water','gas','parking') then
            coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr where tr.building_id=me.building_id and tr.tenant_account_id=me.id and tr.category=e.value->>'category'),0)
          when e.value->>'category'='repair' or (e.value->>'category' like 'expense:%' and tx.category in ('repair_pay','building_repair','repair')) then
            coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr where tr.building_id=me.building_id and tr.tenant_account_id=me.id and tr.category='repair'),0)
          when e.value->>'category' like 'expense:%' and tx.category='gas' then
            coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr where tr.building_id=me.building_id and tr.tenant_account_id=me.id and tr.category='gas'),0)
          else 0 end transfer_amount
      from jsonb_array_elements(raw_rows) with ordinality e(value,ord)
      left join public.transactions tx on e.value->>'category' like 'expense:%'
        and tx.id=case when e.value->>'category' like 'expense:%' then (substring(e.value->>'category' from 9))::bigint else null end
    ), adjusted as (
      select s.value,s.ord,
        case
          when s.value->>'category' like 'expense:%' and s.source_category in ('repair_pay','building_repair','repair','gas') then
            least(s.original_amount,greatest(s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2 where s2.ord<s.ord and s2.source_category=s.source_category),0),0))
          when s.value->>'category'='repair' then
            least(s.original_amount,greatest(s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2 where s2.value->>'category' like 'expense:%' and s2.source_category in ('repair_pay','building_repair','repair')),0),0))
          when s.value->>'category' in ('charge','water','gas','parking') then
            least(s.original_amount,greatest(s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2 where s2.ord<s.ord and s2.value->>'category'=s.value->>'category'),0),0))
          else 0 end transfer_applied,
        case
          when s.value->>'category' like 'expense:%' and s.source_category in ('repair_pay','building_repair','repair','gas') then
            greatest(s.original_amount-least(s.original_amount,greatest(s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2 where s2.ord<s.ord and s2.source_category=s.source_category),0),0)),0)
          when s.value->>'category'='repair' then
            greatest(s.original_amount-least(s.original_amount,greatest(s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2 where s2.value->>'category' like 'expense:%' and s2.source_category in ('repair_pay','building_repair','repair')),0),0)),0)
          when s.value->>'category' in ('charge','water','gas','parking') then
            greatest(s.original_amount-least(s.original_amount,greatest(s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2 where s2.ord<s.ord and s2.value->>'category'=s.value->>'category'),0),0)),0)
          else s.original_amount end amount_after
      from src s
    )
    select coalesce(jsonb_agg(jsonb_set(jsonb_set(value,'{amount}',to_jsonb(amount_after)),'{transferred_amount}',to_jsonb(transfer_applied)) order by ord)
      filter(where amount_after>0 or transfer_applied>0 or (value->>'ym')::int=stop_ym),'[]'::jsonb) into raw_rows from adjusted;
  end if;
$tenant$;
 f:=pg_get_functiondef('public.app_get_user_debts(uuid,integer)'::regprocedure);
 st:=strpos(f,'  if me.occupancy = ''مستأجر'' then');
 if st=0 then raise exception 'user tenant block missing'; end if;
 en:=st+strpos(substr(f,st),'  end if;')-1+length('  end if;');
 old_block:=substr(f,st,en-st); f:=replace(f,old_block,new_block); execute f;
 new_block:=replace(new_block,'me.occupancy','acc.occupancy');
 new_block:=replace(new_block,'me.id','acc.id');
 f:=pg_get_functiondef('public.app_get_unit_account_debts_for_admin(uuid,integer,integer)'::regprocedure);
 st:=strpos(f,'  if acc.occupancy = ''مستأجر'' then');
 if st=0 then raise exception 'admin tenant block missing'; end if;
 en:=st+strpos(substr(f,st),'  end if;')-1+length('  end if;');
 old_block:=substr(f,st,en-st); f:=replace(f,old_block,new_block); execute f;
end $fix$;
