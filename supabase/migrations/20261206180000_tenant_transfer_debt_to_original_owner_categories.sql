do $migration$
declare
  f text;
  v_old text;
  v_new text;
begin
  f := pg_get_functiondef('public.app_transfer_tenant_exit_debt(uuid,uuid,text,text,date,integer)'::regprocedure);
  v_old := $a$'انتقال مانده مالک',
 'انتقال بدهی پرداخت‌نشده مستأجر «'||coalesce(a.full_name,'')||'» بابت '||v_label||' به حساب مالک',
 -v_amount,owner_acc.occupancy,'owner_balance_transfer_debt','tenant_exit_selected_debt_transfer'$a$;
  v_new := $b$'انتقال بدهی',
 'بدهی '||v_label||' منتقل‌شده از مستأجر «'||coalesce(a.full_name,'')||'» به حساب مالک',
 v_amount,owner_acc.occupancy,
 case when p_category='fixed' then 'fixed:tenant_exit_transfer' else p_category end,
 'tenant_exit_selected_debt_transfer'$b$;
  if position(v_old in f)=0 then raise exception 'Transfer function patch point not found'; end if;
  f := replace(f,v_old,v_new);
  execute f;

  f := pg_get_functiondef('public.app_report(uuid,integer,integer)'::regprocedure);
  v_old := $a$owner_transfer_debt bigint;$a$;
  v_new := $b$owner_transfer_debt bigint;
 transfer_charge bigint:=0; transfer_water bigint:=0; transfer_gas bigint:=0;
 transfer_repair bigint:=0; transfer_parking bigint:=0; transfer_fixed bigint:=0;$b$;
  if position(v_old in f)=0 then raise exception 'Report declaration patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$select * into d from public.bm2_account_month_due(me.building_id,a.id,v_ym);$a$;
  v_new := $b$select * into d from public.bm2_account_month_due(me.building_id,a.id,v_ym);
  select
    coalesce(sum(amount) filter(where category='charge'),0),
    coalesce(sum(amount) filter(where category='water'),0),
    coalesce(sum(amount) filter(where category='gas'),0),
    coalesce(sum(amount) filter(where category='repair'),0),
    coalesce(sum(amount) filter(where category='parking'),0),
    coalesce(sum(amount) filter(where category like 'fixed:%'),0)
  into transfer_charge,transfer_water,transfer_gas,transfer_repair,transfer_parking,transfer_fixed
  from public.transactions
  where building_id=me.building_id and account_id=a.id
    and tx_type='انتقال بدهی' and source='tenant_exit_selected_debt_transfer'
    and ym=v_ym;$b$;
  if position(v_old in f)=0 then raise exception 'Report current transfer patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$due_cur:=coalesce(d.charge,0)+coalesce(d.repair,0)+coalesce(d.parking,0)+coalesce(d.water,0)+coalesce(d.gas,0)+owner_transfer_debt;$a$;
  v_new := $b$due_cur:=coalesce(d.charge,0)+transfer_charge+
    coalesce(d.repair,0)+transfer_repair+
    coalesce(d.parking,0)+transfer_parking+
    coalesce(d.water,0)+transfer_water+
    coalesce(d.gas,0)+transfer_gas+owner_transfer_debt;$b$;
  if position(v_old in f)=0 then raise exception 'Report due current patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$due_cur:=due_cur+expense_due_cur+fixed_due_cur;$a$;
  v_new := $b$due_cur:=due_cur+expense_due_cur+fixed_due_cur+transfer_fixed;$b$;
  if position(v_old in f)=0 then raise exception 'Report fixed current patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$due_prev:=due_prev+expense_due_prev+fixed_due_prev;$a$;
  v_new := $b$due_prev:=due_prev+expense_due_prev+fixed_due_prev+
    coalesce((select sum(amount) from public.transactions t
      where t.building_id=me.building_id and t.account_id=a.id
        and t.tx_type='انتقال بدهی' and t.source='tenant_exit_selected_debt_transfer'
        and t.ym between greatest(v_start,coalesce(a.start_ym,v_start)) and v_prev),0);$b$;
  if position(v_old in f)=0 then raise exception 'Report previous due patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$credit_charge := least(greatest(0,coalesce(d.charge,0)), credit_remaining);$a$;
  v_new := $b$credit_charge := least(greatest(0,coalesce(d.charge,0)+transfer_charge), credit_remaining);$b$;
  if position(v_old in f)=0 then raise exception 'Report charge credit patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$credit_water := least(greatest(0,coalesce(d.water,0)), credit_remaining);$a$;
  v_new := $b$credit_water := least(greatest(0,coalesce(d.water,0)+transfer_water), credit_remaining);$b$;
  if position(v_old in f)=0 then raise exception 'Report water credit patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$credit_gas := least(greatest(0,coalesce(d.gas,0)), credit_remaining);$a$;
  v_new := $b$credit_gas := least(greatest(0,coalesce(d.gas,0)+transfer_gas), credit_remaining);$b$;
  if position(v_old in f)=0 then raise exception 'Report gas credit patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$credit_repair := least(greatest(0,coalesce(d.repair,0)), credit_remaining);$a$;
  v_new := $b$credit_repair := least(greatest(0,coalesce(d.repair,0)+transfer_repair), credit_remaining);$b$;
  if position(v_old in f)=0 then raise exception 'Report repair credit patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$credit_parking := least(greatest(0,coalesce(d.parking,0)), credit_remaining);$a$;
  v_new := $b$credit_parking := least(greatest(0,coalesce(d.parking,0)+transfer_parking), credit_remaining);$b$;
  if position(v_old in f)=0 then raise exception 'Report parking credit patch point not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$'charge',coalesce(d.charge,0),'water',coalesce(d.water,0),$a$;
  v_new := $b$'charge',coalesce(d.charge,0)+transfer_charge,'water',coalesce(d.water,0)+transfer_water,$b$;
  if position(v_old in f)=0 then raise exception 'Report category fields patch point 1 not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$'gas',coalesce(d.gas,0),'repair',coalesce(d.repair,0),'parking',coalesce(d.parking,0),$a$;
  v_new := $b$'gas',coalesce(d.gas,0)+transfer_gas,'repair',coalesce(d.repair,0)+transfer_repair,'parking',coalesce(d.parking,0)+transfer_parking,$b$;
  if position(v_old in f)=0 then raise exception 'Report category fields patch point 2 not found'; end if;
  f := replace(f,v_old,v_new);

  v_old := $a$'ok_charge',pcharge+credit_charge>=coalesce(d.charge,0),'ok_water',pwater+credit_water>=coalesce(d.water,0),'ok_gas',pgas+credit_gas>=coalesce(d.gas,0),'ok_repair',prepair+credit_repair>=coalesce(d.repair,0),'ok_parking',pparking+credit_parking>=coalesce(d.parking,0),$a$;
  v_new := $b$'ok_charge',pcharge+credit_charge>=coalesce(d.charge,0)+transfer_charge,'ok_water',pwater+credit_water>=coalesce(d.water,0)+transfer_water,'ok_gas',pgas+credit_gas>=coalesce(d.gas,0)+transfer_gas,'ok_repair',prepair+credit_repair>=coalesce(d.repair,0)+transfer_repair,'ok_parking',pparking+credit_parking>=coalesce(d.parking,0)+transfer_parking,$b$;
  if position(v_old in f)=0 then raise exception 'Report category status patch point not found'; end if;
  f := replace(f,v_old,v_new);
  execute f;
end
$migration$;
