-- Keep shared repair allocations out of the savings line in exit previews.
-- Return the original expense descriptions and show the tenant's net settlement clearly.
do $migration$
declare
  v_oid oid;
  v_def text;
  v_old text;
  v_new text;
begin
  select 'public.app_preview_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure::oid into v_oid;
  v_def := pg_get_functiondef(v_oid);

  v_old := $old$  v_saving bigint := 0;
  v_alloc_repair bigint := 0;$old$;
  v_new := $new$  v_saving bigint := 0;
  v_alloc_repair bigint := 0;
  v_repair_expenses bigint := 0;
  v_repair_items jsonb := '[]'::jsonb;
  v_month_repair_items jsonb := '[]'::jsonb;$new$;
  if position(v_old in v_def)=0 then raise exception 'Variable declaration anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$    select coalesce(sum((sh.value->>'amount')::bigint),0) into v_alloc_repair
      from public.transactions ex
      cross join lateral jsonb_array_elements(coalesce(ex.expense_shares,'[]'::jsonb)) sh(value)
     where ex.building_id=me.building_id and ex.ym=v_cur and ex.tx_type='هزینه'
       and ex.category='repair_pay' and ex.expense_kind='shared'
       and sh.value->>'account_id'=a.id::text;
    v_due_amt := v_due_amt + v_alloc_repair;
    v_saving := v_saving + v_due_amt;$old$;
  v_new := $new$    select coalesce(sum((sh.value->>'amount')::bigint),0),
           coalesce(jsonb_agg(jsonb_build_object(
             'title',coalesce(nullif(ex.description,''),'هزینه تعمیرات مشترک'),
             'amount',(sh.value->>'amount')::bigint,
             'ym',v_cur,
             'transaction_id',ex.id
           ) order by ex.id),'[]'::jsonb)
      into v_alloc_repair,v_month_repair_items
      from public.transactions ex
      cross join lateral jsonb_array_elements(coalesce(ex.expense_shares,'[]'::jsonb)) sh(value)
     where ex.building_id=me.building_id and ex.ym=v_cur and ex.tx_type='هزینه'
       and ex.category='repair_pay' and ex.expense_kind='shared'
       and sh.value->>'account_id'=a.id::text;
    v_repair_expenses := v_repair_expenses + v_alloc_repair;
    v_repair_items := v_repair_items || v_month_repair_items;
    v_saving := v_saving + coalesce(v_due.repair,0);$new$;
  if position(v_old in v_def)=0 then raise exception 'Repair allocation block anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$      'saving',coalesce(v_due.repair,0)+coalesce(v_alloc_repair,0),$old$;
  v_new := $new$      'saving',coalesce(v_due.repair,0),
      'repair_items',v_month_repair_items,$new$;
  if position(v_old in v_def)=0 then raise exception 'Monthly preview anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$  v_totals := jsonb_build_object('charge',v_charge,'saving',v_saving,'water',v_water,'gas',v_gas,'parking',v_parking,'fixed',v_fixed_total);$old$;
  v_new := $new$  v_totals := jsonb_build_object('charge',v_charge,'saving',v_saving,'repair_expenses',v_repair_expenses,'water',v_water,'gas',v_gas,'parking',v_parking,'fixed',v_fixed_total);$new$;
  if position(v_old in v_def)=0 then raise exception 'Totals anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$    elsif v_cat='repair' then v_total_due:=v_total_due+v_saving;$old$;
  v_new := $new$    elsif v_cat='repair' then v_total_due:=v_total_due+v_saving+v_repair_expenses;$new$;
  if position(v_old in v_def)=0 then raise exception 'Repair total anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$    'months',v_months,'totals',v_totals,$old$;
  v_new := $new$    'months',v_months,'totals',v_totals,
    'repair_items',v_repair_items,'repair_expenses_total',v_repair_expenses,$new$;
  if position(v_old in v_def)=0 then raise exception 'Return JSON anchor not found'; end if;
  v_def := replace(v_def,v_old,v_new);

  if position('v_repair_items' in v_def)=0
     or position('repair_expenses_total' in v_def)=0
     or position('v_saving := v_saving + coalesce(v_due.repair,0)' in v_def)=0 then
    raise exception 'Repair display patch verification failed';
  end if;
  execute v_def;
end
$migration$;
