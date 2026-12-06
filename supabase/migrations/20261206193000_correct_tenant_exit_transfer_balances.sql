-- Tenant exit transfer accounting: clear tenant balance and keep transferred debt unpaid on owner side.
do $m$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.app_preview_tenant_exit_debts(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure);
 v_def:=replace(v_def,
 $old$x.category,x.title,x.amount+coalesce((select sum(t.amount)$old$,
 $new$x.category,x.title,x.amount-coalesce((select sum(t.amount)$new$);
 execute v_def;
end
$m$;

do $m$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.app_report(uuid,integer,integer)'::regprocedure);
 v_def:=replace(v_def,$old$ credit_parking bigint;
begin$old$,$new$ credit_parking bigint;
 tenant_transfer_charge bigint:=0; tenant_transfer_water bigint:=0;
 tenant_transfer_gas bigint:=0; tenant_transfer_repair bigint:=0;
 tenant_transfer_parking bigint:=0; tenant_transfer_fixed bigint:=0;
begin$new$);
 v_def:=replace(v_def,$old$  select coalesce(sum(-t.amount),0) into owner_transfer_debt$old$,$new$  select coalesce(sum(t.amount) filter(where category='charge'),0),
         coalesce(sum(t.amount) filter(where category='water'),0),
         coalesce(sum(t.amount) filter(where category='gas'),0),
         coalesce(sum(t.amount) filter(where category='repair'),0),
         coalesce(sum(t.amount) filter(where category='parking'),0),
         coalesce(sum(t.amount) filter(where category like 'fixed:%'),0)
    into tenant_transfer_charge,tenant_transfer_water,tenant_transfer_gas,
         tenant_transfer_repair,tenant_transfer_parking,tenant_transfer_fixed
    from public.tenant_exit_debt_transfers
   where building_id=me.building_id and tenant_account_id=a.id and exit_ym=v_ym;

  select coalesce(sum(-t.amount),0) into owner_transfer_debt$new$);
 v_def:=replace(v_def,
 $old$due_cur:=coalesce(d.charge,0)+transfer_charge+
    coalesce(d.repair,0)+transfer_repair+
    coalesce(d.parking,0)+transfer_parking+
    coalesce(d.water,0)+transfer_water+
    coalesce(d.gas,0)+transfer_gas+owner_transfer_debt;$old$,
 $new$due_cur:=greatest(coalesce(d.charge,0)-tenant_transfer_charge,0)+transfer_charge+
    greatest(coalesce(d.repair,0)-tenant_transfer_repair,0)+transfer_repair+
    greatest(coalesce(d.parking,0)-tenant_transfer_parking,0)+transfer_parking+
    greatest(coalesce(d.water,0)-tenant_transfer_water,0)+transfer_water+
    greatest(coalesce(d.gas,0)-tenant_transfer_gas,0)+transfer_gas+owner_transfer_debt;$new$);
 v_def:=replace(v_def,
 $old$'charge',coalesce(d.charge,0)+transfer_charge,'water',coalesce(d.water,0)+transfer_water,$old$,
 $new$'charge',greatest(coalesce(d.charge,0)-tenant_transfer_charge,0)+transfer_charge,'water',greatest(coalesce(d.water,0)-tenant_transfer_water,0)+transfer_water,$new$);
 v_def:=replace(v_def,
 $old$'gas',coalesce(d.gas,0)+transfer_gas,'repair',coalesce(d.repair,0),'parking',coalesce(d.parking,0)+transfer_parking,$old$,
 $new$'gas',greatest(coalesce(d.gas,0)-tenant_transfer_gas,0)+transfer_gas,'repair',greatest(coalesce(d.repair,0)-tenant_transfer_repair,0),'parking',greatest(coalesce(d.parking,0)-tenant_transfer_parking,0)+transfer_parking,$new$);
 v_def:=replace(v_def,
 $old$'ok_charge',pcharge+credit_charge>=coalesce(d.charge,0)+transfer_charge,'ok_water',pwater+credit_water>=coalesce(d.water,0)+transfer_water,'ok_gas',pgas+credit_gas>=coalesce(d.gas,0)+transfer_gas,'ok_repair',prepair+credit_repair>=coalesce(d.repair,0),'ok_parking',pparking+credit_parking>=coalesce(d.parking,0)+transfer_parking,$old$,
 $new$'ok_charge',pcharge+credit_charge>=greatest(coalesce(d.charge,0)-tenant_transfer_charge,0)+transfer_charge and transfer_charge=0,
   'ok_water',pwater+credit_water>=greatest(coalesce(d.water,0)-tenant_transfer_water,0)+transfer_water and transfer_water=0,
   'ok_gas',pgas+credit_gas>=greatest(coalesce(d.gas,0)-tenant_transfer_gas,0)+transfer_gas and transfer_gas=0,
   'ok_repair',prepair+credit_repair>=greatest(coalesce(d.repair,0)-tenant_transfer_repair,0) and transfer_repair=0,
   'ok_parking',pparking+credit_parking>=greatest(coalesce(d.parking,0)-tenant_transfer_parking,0)+transfer_parking and transfer_parking=0,$new$);
 execute v_def;
end
$m$;
-- The preview amount is already the remaining amount after transfer; do not subtract twice.
do $m$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.app_preview_tenant_exit_debts(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure);
 v_def:=replace(v_def,
 $old$'remaining',greatest(d.amount-d.transferred,0)$old$,
 $new$'remaining',greatest(d.amount,0)$new$);
 execute v_def;
end
$m$;

-- Qualify the transfer-table alias used by the tenant-side aggregation.
do $m$
declare v_def text;
begin
 v_def:=pg_get_functiondef('public.app_report(uuid,integer,integer)'::regprocedure);
 v_def:=replace(v_def,
 $old$from public.tenant_exit_debt_transfers
   where building_id=me.building_id and tenant_account_id=a.id and exit_ym=v_ym;$old$,
 $new$from public.tenant_exit_debt_transfers t
   where t.building_id=me.building_id and t.tenant_account_id=a.id and t.exit_ym=v_ym;$new$);
 execute v_def;
end
$m$;
