-- Fix the actual statement RPCs for manual tenant-debt transfers.
-- Transfers are balance reclassifications only: never create cash transactions.
do $fix$
declare f text; old_block text; new_block text; anchor text; st int; en int; p int; r int;
begin
 new_block := $tenant$
  if me.occupancy = 'مستأجر' then
    with src as (
      select e.value,e.ord,coalesce((e.value->>'amount')::bigint,0) original_amount,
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
        case
          when s.value->>'category' like 'expense:%' then
            greatest(s.original_amount-greatest(least(s.original_amount,
              s.transfer_amount-coalesce((select sum(s2.original_amount) from src s2
                where s2.ord<s.ord and s2.value->>'ym'=s.value->>'ym'
                  and s2.value->>'category' like 'expense:%'),0)),0),0)
          when s.value->>'category'='repair' then
            greatest(s.original_amount-greatest(s.transfer_amount-
              coalesce((select sum(s2.original_amount) from src s2
                where s2.value->>'ym'=s.value->>'ym'
                  and s2.value->>'category' like 'expense:%'),0),0),0)
          else greatest(s.original_amount-s.transfer_amount,0)
        end amount_after
      from src s
    )
    select coalesce(jsonb_agg(jsonb_set(value,'{amount}',to_jsonb(amount_after)) order by ord)
      filter(where amount_after>0),'[]'::jsonb) into raw_rows from adjusted;
  end if;
$tenant$;

 f:=pg_get_functiondef('public.app_get_user_debts(uuid,integer)'::regprocedure);
 st:=strpos(f,'  if me.occupancy = ''مستأجر'' then');
 if st=0 then raise exception 'user tenant block missing'; end if;
 en:=st+strpos(substr(f,st),'  end if;')-1+length('  end if;');
 old_block:=substr(f,st,en-st);
 f:=replace(f,old_block,new_block);
 execute f;

 new_block:=replace(new_block,'me.occupancy','acc.occupancy');
 new_block:=replace(new_block,'me.id','acc.id');
 f:=pg_get_functiondef('public.app_get_unit_account_debts_for_admin(uuid,integer,integer)'::regprocedure);
 st:=strpos(f,'  if acc.occupancy = ''مستأجر'' then');
 if st=0 then raise exception 'admin tenant block missing'; end if;
 en:=st+strpos(substr(f,st),'  end if;')-1+length('  end if;');
 old_block:=substr(f,st,en-st);
 f:=replace(f,old_block,new_block);

 st:=strpos(f,'  if acc.occupancy <> ''مستأجر'' then');
 if st>0 then
   en:=st+strpos(substr(f,st),'  end if;')-1+length('  end if;');
   old_block:=substr(f,st,en-st);
   f:=replace(f,old_block,'');
   anchor:='    accounts_json := accounts_json || jsonb_build_array(jsonb_build_object(';
   r:=strpos(reverse(f),reverse(anchor));
   if r=0 then raise exception 'admin final account append missing'; end if;
   p:=length(f)-r-length(anchor)+2;
   f:=substr(f,1,p-1)||old_block||E'\n'||substr(f,p);
 end if;
 execute f;
end $fix$;