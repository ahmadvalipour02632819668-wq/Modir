do $m$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.app_report(uuid,integer,integer)'::regprocedure);
 if position($x$'repair',coalesce(d.repair,0)+transfer_repair,'parking'$x$ in v_def)=0 then
   raise exception 'repair amount fragment not found';
 end if;
 v_def:=replace(v_def,$x$'repair',coalesce(d.repair,0)+transfer_repair,'parking'$x$,$x$'repair',coalesce(d.repair,0),'parking'$x$);
 if position($x$'ok_repair',prepair+credit_repair>=coalesce(d.repair,0)+transfer_repair,'ok_parking'$x$ in v_def)=0 then
   raise exception 'repair status fragment not found';
 end if;
 v_def:=replace(v_def,$x$'ok_repair',prepair+credit_repair>=coalesce(d.repair,0)+transfer_repair,'ok_parking'$x$,$x$'ok_repair',prepair+credit_repair>=coalesce(d.repair,0),'ok_parking'$x$);
 if position($x$expense_items:=coalesce(expense_items,'[]'::jsonb)||coalesce(fixed_items,'[]'::jsonb);$x$ in v_def)=0 then
   raise exception 'expense aggregation point not found';
 end if;
 v_def:=replace(v_def,$x$expense_items:=coalesce(expense_items,'[]'::jsonb)||coalesce(fixed_items,'[]'::jsonb);$x$,
 $x$expense_items:=coalesce(expense_items,'[]'::jsonb)||coalesce(fixed_items,'[]'::jsonb)
    ||coalesce((select jsonb_agg(jsonb_build_object(
       'transaction_id',null,'transfer_id',tr.id,'description',tr.description,
       'category_name','هزینه تعمیرات منتقل‌شده','amount',tr.amount
     ) order by tr.created_at)
     from public.tenant_exit_debt_transfers tr
     where tr.building_id=me.building_id and tr.owner_account_id=a.id
       and tr.exit_ym=v_ym and tr.category='repair'),'[]'::jsonb);$x$);
 execute v_def;
end
$m$;