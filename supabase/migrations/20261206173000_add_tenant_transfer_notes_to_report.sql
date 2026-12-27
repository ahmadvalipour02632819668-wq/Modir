do $m$
declare v_def text; v_old text; v_new text;
begin
 v_def:=pg_get_functiondef('public.app_report(uuid,integer,integer)'::regprocedure);
 v_old:=$old$   'credit_for_shared',credit_remaining,'expenses',coalesce(expense_items,'[]'::jsonb),'exempt_gas',public.bm_exempt(me.building_id,a.unit_no,'gas'),$old$;
 v_new:=$new$   'credit_for_shared',credit_remaining,'expenses',coalesce(expense_items,'[]'::jsonb),
   'transferred_debts',coalesce((select jsonb_agg(jsonb_build_object(
      'category',tr.category,'amount',tr.amount,'description',tr.description,
      'tenant_account_id',tr.tenant_account_id
    ) order by tr.created_at) from public.tenant_exit_debt_transfers tr
    where tr.building_id=me.building_id and tr.owner_account_id=a.id and tr.exit_ym=v_ym),'[]'::jsonb),
   'exempt_gas',public.bm_exempt(me.building_id,a.unit_no,'gas'),$new$;
 if position(v_old in v_def)=0 then raise exception 'Could not locate app_report row JSON insertion point'; end if;
 execute replace(v_def,v_old,v_new);
end
$m$;