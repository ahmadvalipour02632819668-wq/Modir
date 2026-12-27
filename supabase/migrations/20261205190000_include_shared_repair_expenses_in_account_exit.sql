-- Include shared repair expenses (for example, garage-door motor repairs)
-- in account-exit settlement previews and their matching payment totals.
do $migration$
declare
  v_oid oid;
  v_def text;
  v_new text;
  v_old text;
  v_replacement text;
  v_count integer;
begin
  select 'public.app_preview_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure::oid
    into v_oid;
  v_def := pg_get_functiondef(v_oid);

  v_old := $old$  v_saving bigint := 0;$old$;
  v_replacement := $new$  v_saving bigint := 0;
  v_alloc_repair bigint := 0;$new$;
  if position(v_old in v_def)=0 or position('v_alloc_repair' in v_def)>0 then
    raise exception 'Unexpected app_preview_account_exit declaration; refusing patch';
  end if;
  v_def := replace(v_def,v_old,v_replacement);

  v_old := $old$    -- Repair and reconstruction obligations are never prorated by occupancy days.
    v_due_amt := coalesce(v_due.repair,0);
    v_saving := v_saving + v_due_amt;$old$;
  v_replacement := $new$    -- Repair and reconstruction obligations are never prorated by occupancy days.
    v_due_amt := coalesce(v_due.repair,0);
    select coalesce(sum((sh.value->>'amount')::bigint),0) into v_alloc_repair
      from public.transactions ex
      cross join lateral jsonb_array_elements(coalesce(ex.expense_shares,'[]'::jsonb)) sh(value)
     where ex.building_id=me.building_id and ex.ym=v_cur and ex.tx_type='هزینه'
       and ex.category='repair_pay' and ex.expense_kind='shared'
       and sh.value->>'account_id'=a.id::text;
    v_due_amt := v_due_amt + v_alloc_repair;
    v_saving := v_saving + v_due_amt;$new$;
  if position(v_old in v_def)=0 then
    raise exception 'Repair obligation calculation anchor not found; refusing patch';
  end if;
  v_def := replace(v_def,v_old,v_replacement);

  v_old := $old$      'saving',coalesce(v_due.repair,0),$old$;
  v_replacement := $new$      'saving',coalesce(v_due.repair,0)+coalesce(v_alloc_repair,0),$new$;
  if position(v_old in v_def)=0 then
    raise exception 'Monthly repair preview anchor not found; refusing patch';
  end if;
  v_def := replace(v_def,v_old,v_replacement);

  v_old := $old$      and (t.category=v_cat OR (v_cat in ('water','gas') AND EXISTS (
        select 1 from public.transactions ex
        cross join lateral jsonb_array_elements(coalesce(ex.expense_shares,'[]'::jsonb)) sh(value)
        where ex.building_id=me.building_id and ex.ym=t.ym and ex.tx_type='هزینه'
          and ex.category=v_cat and ex.expense_kind='shared'
          and t.category='expense:'||ex.id::text and sh.value->>'account_id'=a.id::text
      )))$old$;
  v_replacement := $new$      and (t.category=v_cat
        OR (v_cat in ('water','gas') AND EXISTS (
          select 1 from public.transactions ex
          cross join lateral jsonb_array_elements(coalesce(ex.expense_shares,'[]'::jsonb)) sh(value)
          where ex.building_id=me.building_id and ex.ym=t.ym and ex.tx_type='هزینه'
            and ex.category=v_cat and ex.expense_kind='shared'
            and t.category='expense:'||ex.id::text and sh.value->>'account_id'=a.id::text
        ))
        OR (v_cat='repair' AND EXISTS (
          select 1 from public.transactions ex
          cross join lateral jsonb_array_elements(coalesce(ex.expense_shares,'[]'::jsonb)) sh(value)
          where ex.building_id=me.building_id and ex.ym=t.ym and ex.tx_type='هزینه'
            and ex.category='repair_pay' and ex.expense_kind='shared'
            and t.category='expense:'||ex.id::text and sh.value->>'account_id'=a.id::text
        )))$new$;
  if position(v_old in v_def)=0 then
    raise exception 'Repair payment matching anchor not found; refusing patch';
  end if;
  v_def := replace(v_def,v_old,v_replacement);

  if position('v_alloc_repair' in v_def)=0
     or position('ex.category=''repair_pay''' in v_def)=0
     or position('v_cat=''repair''' in v_def)=0 then
    raise exception 'Shared repair expense patch verification failed';
  end if;
  execute v_def;
end
$migration$;
