-- Manual, itemized transfer of a tenant's unpaid exit debts to the unit owner.
-- The tenant account cannot be archived until every positive debt category is transferred or paid.
create table if not exists public.tenant_exit_debt_transfers (
 id uuid primary key default gen_random_uuid(), building_id integer not null,
 tenant_account_id uuid not null references public.accounts(id), owner_account_id uuid not null references public.accounts(id),
 unit_no integer not null, category text not null check(category in ('charge','water','gas','parking','repair','fixed')),
 amount bigint not null check(amount>0), transaction_id bigint not null references public.transactions(id),
 created_by uuid, created_at timestamptz not null default now()
);
create index if not exists tenant_exit_debt_transfers_account_idx on public.tenant_exit_debt_transfers(building_id,tenant_account_id,category);
alter table public.tenant_exit_debt_transfers enable row level security;
revoke all on public.tenant_exit_debt_transfers from anon,authenticated;

create or replace function public.app_preview_tenant_exit_debts(
 p_token uuid,p_account_id uuid,p_exit_date_jalali text,p_exit_date date,p_month_days integer,
 p_next_occupancy text default null,p_next_start_date_jalali text default null,p_next_start_date date default null,p_next_persons integer default null
) returns jsonb language plpgsql security definer set search_path=public as $$
declare me public.accounts; a public.accounts; v_preview jsonb; v_items jsonb;
begin
 me:=public.bm_admin(p_token);
 select * into a from public.accounts where id=p_account_id and building_id=me.building_id and is_active;
 if not found or a.occupancy<>'مستأجر' then raise exception 'این فرایند فقط برای حساب فعال مستأجر است'; end if;
 v_preview:=public.app_preview_account_exit(p_token,p_account_id,p_exit_date_jalali,p_exit_date,p_month_days,p_next_occupancy,p_next_start_date_jalali,p_next_start_date,p_next_persons);
 select coalesce(jsonb_agg(jsonb_build_object('category',d.category,'title',d.title,'amount',d.amount,'transferred',d.transferred,'remaining',greatest(d.amount-d.transferred,0)) order by d.sort_order),'[]'::jsonb)
 into v_items from (
  select x.category,x.title,x.amount,coalesce((select sum(t.amount) from public.tenant_exit_debt_transfers t where t.building_id=me.building_id and t.tenant_account_id=a.id and t.category=x.category),0) transferred,x.sort_order
  from (values
   ('charge'::text,'شارژ'::text,greatest(coalesce((v_preview->'totals'->>'charge')::bigint,0)-coalesce((v_preview->'totals'->>'charge_paid')::bigint,0),0),1),
   ('water','قبض آب',greatest(coalesce((v_preview->'totals'->>'water')::bigint,0)-coalesce((v_preview->'totals'->>'water_paid')::bigint,0),0),2),
   ('gas','قبض گاز',greatest(coalesce((v_preview->'totals'->>'gas')::bigint,0)-coalesce((v_preview->'totals'->>'gas_paid')::bigint,0),0),3),
   ('parking','پارکینگ',greatest(coalesce((v_preview->'totals'->>'parking')::bigint,0)-coalesce((v_preview->'totals'->>'parking_paid')::bigint,0),0),4),
   ('repair','پس‌انداز و تعمیرات',greatest(coalesce((v_preview->'totals'->>'saving')::bigint,0)+coalesce((v_preview->'totals'->>'repair_expenses')::bigint,0)-coalesce((v_preview->'totals'->>'saving_paid')::bigint,0),0),5),
   ('fixed','سایر هزینه‌های ثابت',greatest(coalesce((v_preview->'totals'->>'fixed')::bigint,0)-coalesce((v_preview->'totals'->>'fixed_paid')::bigint,0),0),6)
  ) x(category,title,amount,sort_order)
 ) d;
 return v_preview||jsonb_build_object('debt_items',v_items,'debt_remaining_total',(select coalesce(sum((z->>'remaining')::bigint),0) from jsonb_array_elements(v_items) z));
end $$;

create or replace function public.app_transfer_tenant_exit_debt(
 p_token uuid,p_account_id uuid,p_category text,p_exit_date_jalali text,p_exit_date date,p_month_days integer
) returns jsonb language plpgsql security definer set search_path=public as $$
declare me public.accounts; a public.accounts; owner_acc public.accounts; v_preview jsonb; v_due bigint; v_paid bigint; v_already bigint; v_amount bigint; v_label text; v_tx bigint; v_ym integer; v_day integer;
begin
 me:=public.bm_admin(p_token);
 perform pg_advisory_xact_lock(hashtextextended('tenant-exit-debt:'||p_account_id::text,0));
 select * into a from public.accounts where id=p_account_id and building_id=me.building_id and is_active for update;
 if not found or a.occupancy<>'مستأجر' then raise exception 'حساب فعال مستأجر پیدا نشد'; end if;
 if p_category not in ('charge','water','gas','parking','repair','fixed') then raise exception 'نوع بدهی نامعتبر است'; end if;
 select * into owner_acc from public.accounts where building_id=me.building_id and unit_no=a.unit_no and is_active and occupancy in ('مالک','مالک ساکن') order by (occupancy='مالک ساکن') desc,is_primary desc,created_at desc limit 1 for update;
 if not found then raise exception 'حساب فعال مالک این واحد پیدا نشد'; end if;
 v_preview:=public.app_preview_account_exit(p_token,p_account_id,p_exit_date_jalali,p_exit_date,p_month_days,null,null,null,null);
 case p_category
 when 'charge' then v_due:=coalesce((v_preview->'totals'->>'charge')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'charge_paid')::bigint,0); v_label:='شارژ';
 when 'water' then v_due:=coalesce((v_preview->'totals'->>'water')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'water_paid')::bigint,0); v_label:='قبض آب';
 when 'gas' then v_due:=coalesce((v_preview->'totals'->>'gas')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'gas_paid')::bigint,0); v_label:='قبض گاز';
 when 'parking' then v_due:=coalesce((v_preview->'totals'->>'parking')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'parking_paid')::bigint,0); v_label:='پارکینگ';
 when 'repair' then v_due:=coalesce((v_preview->'totals'->>'saving')::bigint,0)+coalesce((v_preview->'totals'->>'repair_expenses')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'saving_paid')::bigint,0); v_label:='پس‌انداز و تعمیرات';
 when 'fixed' then v_due:=coalesce((v_preview->'totals'->>'fixed')::bigint,0); v_paid:=coalesce((v_preview->'totals'->>'fixed_paid')::bigint,0); v_label:='سایر هزینه‌های ثابت';
 end case;
 select coalesce(sum(amount),0) into v_already from public.tenant_exit_debt_transfers where building_id=me.building_id and tenant_account_id=a.id and category=p_category;
 v_amount:=greatest(v_due-v_paid-v_already,0);
 if v_amount<=0 then raise exception 'برای این ردیف بدهی قابل انتقالی باقی نمانده است'; end if;
 v_ym:=(v_preview->>'exit_ym')::integer; v_day:=(v_preview->>'exit_day')::integer;
 insert into public.transactions(tx_date,year,month,day,month_name,unit_no,tx_type,description,amount,occupancy,category,source,created_by,building_id,account_id)
 values(p_exit_date_jalali,v_ym/100,v_ym%100,v_day,public.bm_month_name(v_ym%100),a.unit_no,'انتقال مانده مالک',
 'انتقال بدهی پرداخت‌نشده مستأجر «'||coalesce(a.full_name,'')||'» بابت '||v_label||' به حساب مالک',
 -v_amount,owner_acc.occupancy,'owner_balance_transfer_debt','tenant_exit_selected_debt_transfer',me.id,me.building_id,owner_acc.id) returning id into v_tx;
 insert into public.tenant_exit_debt_transfers(building_id,tenant_account_id,owner_account_id,unit_no,category,amount,transaction_id,created_by) values(me.building_id,a.id,owner_acc.id,a.unit_no,p_category,v_amount,v_tx,me.id);
 return jsonb_build_object('ok',true,'amount',v_amount,'transaction_id',v_tx,'owner_account_id',owner_acc.id,'category',p_category);
end $$;

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.app_confirm_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure) into v_def;
 if position('v_refund := 0; -- Do not transfer tenant credits or overpayments to the owner.' in v_def)=0 then raise exception 'Refund anchor missing'; end if;
 v_def:=replace(v_def,
 $old$v_refund := 0; -- Do not transfer tenant credits or overpayments to the owner.
  v_balance := coalesce((v_preview->>'balance')::bigint,0);$old$,
 $new$v_refund := 0; -- Tenant credits and overpayments are never transferred.
  if a.occupancy='مستأجر' then
    if exists (select 1 from (values
      ('charge'::text,greatest(coalesce((v_preview->'totals'->>'charge')::bigint,0)-coalesce((v_preview->'totals'->>'charge_paid')::bigint,0),0)),
      ('water',greatest(coalesce((v_preview->'totals'->>'water')::bigint,0)-coalesce((v_preview->'totals'->>'water_paid')::bigint,0),0)),
      ('gas',greatest(coalesce((v_preview->'totals'->>'gas')::bigint,0)-coalesce((v_preview->'totals'->>'gas_paid')::bigint,0),0)),
      ('parking',greatest(coalesce((v_preview->'totals'->>'parking')::bigint,0)-coalesce((v_preview->'totals'->>'parking_paid')::bigint,0),0)),
      ('repair',greatest(coalesce((v_preview->'totals'->>'saving')::bigint,0)+coalesce((v_preview->'totals'->>'repair_expenses')::bigint,0)-coalesce((v_preview->'totals'->>'saving_paid')::bigint,0),0)),
      ('fixed',greatest(coalesce((v_preview->'totals'->>'fixed')::bigint,0)-coalesce((v_preview->'totals'->>'fixed_paid')::bigint,0),0))
    ) d(category,amount)
    where d.amount>coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr where tr.building_id=me.building_id and tr.tenant_account_id=a.id and tr.category=d.category),0))
    then raise exception 'ابتدا تمام بدهی‌های مستأجر را تعیین تکلیف کنید؛ انتقال بدهی‌های باقی‌مانده به حساب مالک لازم است.'; end if;
    v_balance:=0; -- No automatic tenant debt transfer during archive.
  else
    v_balance:=coalesce((v_preview->>'balance')::bigint,0);
  end if;$new$);
 if position('No automatic tenant debt transfer during archive' in v_def)=0 then raise exception 'Failed to patch account-exit debt guard'; end if;
 execute v_def;
end $$;


-- Mirror each transfer in the tenant ledger as a non-cash transfer credit.
-- This preserves the tenant's history while clearing the tenant's live balance.
alter table public.tenant_exit_debt_transfers
  add column if not exists tenant_transaction_id bigint references public.transactions(id);

do $$
declare v_def text;
begin
 select pg_get_functiondef('public.app_preview_tenant_exit_debts(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure) into v_def;
 v_def:=replace(v_def,
 $old$select x.category,x.title,x.amount,coalesce((select sum(t.amount) from public.tenant_exit_debt_transfers t where t.building_id=me.building_id and t.tenant_account_id=a.id and t.category=x.category),0) transferred,x.sort_order$old$,
 $new$select x.category,x.title,x.amount+coalesce((select sum(t.amount) from public.tenant_exit_debt_transfers t where t.building_id=me.building_id and t.tenant_account_id=a.id and t.category=x.category),0) amount,coalesce((select sum(t.amount) from public.tenant_exit_debt_transfers t where t.building_id=me.building_id and t.tenant_account_id=a.id and t.category=x.category),0) transferred,x.sort_order$new$);
 if position('x.amount+coalesce' in v_def)=0 then raise exception 'Could not adjust transfer display totals'; end if;
 execute v_def;

 select pg_get_functiondef('public.app_transfer_tenant_exit_debt(uuid,uuid,text,text,date,integer)'::regprocedure) into v_def;
 v_def:=replace(v_def,'v_tx bigint;','v_tx bigint; v_tenant_tx bigint;');
 v_def:=replace(v_def,'v_amount:=greatest(v_due-v_paid-v_already,0);','v_amount:=greatest(v_due-v_paid,0);');
 if position('v_amount:=greatest(v_due-v_paid,0);' in v_def)=0 then raise exception 'Could not update transfer amount calculation'; end if;
 v_def:=replace(v_def,
 $old$ insert into public.transactions(tx_date,year,month,day,month_name,unit_no,tx_type,description,amount,occupancy,category,source,created_by,building_id,account_id)
 values(p_exit_date_jalali,v_ym/100,v_ym%100,v_day,public.bm_month_name(v_ym%100),a.unit_no,'انتقال مانده مالک',
 'انتقال بدهی پرداخت‌نشده مستأجر «'||coalesce(a.full_name,'')||'» بابت '||v_label||' به حساب مالک',
 -v_amount,owner_acc.occupancy,'owner_balance_transfer_debt','tenant_exit_selected_debt_transfer',me.id,me.building_id,owner_acc.id) returning id into v_tx;
 insert into public.tenant_exit_debt_transfers(building_id,tenant_account_id,owner_account_id,unit_no,category,amount,transaction_id,created_by) values(me.building_id,a.id,owner_acc.id,a.unit_no,p_category,v_amount,v_tx,me.id);$old$,
 $new$ insert into public.transactions(tx_date,year,month,day,month_name,unit_no,tx_type,description,amount,occupancy,category,source,created_by,building_id,account_id)
 values(p_exit_date_jalali,v_ym/100,v_ym%100,v_day,public.bm_month_name(v_ym%100),a.unit_no,'انتقال بستانکاری',
 'انتقال بدهی پرداخت‌نشده مستأجر به حساب مالک بابت '||v_label,v_amount,a.occupancy,
 case when p_category='fixed' then 'fixed:tenant_exit_transfer' when p_category='repair' then 'repair' else p_category end,
 'tenant_exit_debt_transfer_out',me.id,me.building_id,a.id) returning id into v_tenant_tx;
 insert into public.transactions(tx_date,year,month,day,month_name,unit_no,tx_type,description,amount,occupancy,category,source,created_by,building_id,account_id)
 values(p_exit_date_jalali,v_ym/100,v_ym%100,v_day,public.bm_month_name(v_ym%100),a.unit_no,'انتقال مانده مالک',
 'انتقال بدهی پرداخت‌نشده مستأجر «'||coalesce(a.full_name,'')||'» بابت '||v_label||' به حساب مالک',
 -v_amount,owner_acc.occupancy,'owner_balance_transfer_debt','tenant_exit_selected_debt_transfer',me.id,me.building_id,owner_acc.id) returning id into v_tx;
 insert into public.tenant_exit_debt_transfers(building_id,tenant_account_id,owner_account_id,unit_no,category,amount,transaction_id,tenant_transaction_id,created_by)
 values(me.building_id,a.id,owner_acc.id,a.unit_no,p_category,v_amount,v_tx,v_tenant_tx,me.id);$new$);
 if position('tenant_exit_debt_transfer_out' in v_def)=0 or position('tenant_transaction_id' in v_def)=0 then raise exception 'Could not add tenant-side transfer journal'; end if;
 execute v_def;

 select pg_get_functiondef('public.app_confirm_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure) into v_def;
 v_def:=replace(v_def,
 $old$where d.amount > coalesce((select sum(tr.amount) from public.tenant_exit_debt_transfers tr where tr.building_id=me.building_id and tr.tenant_account_id=a.id and tr.category=d.category),0)$old$,
 $new$where d.amount > 0$new$);
 if position('where d.amount > 0' in v_def)=0 then raise exception 'Could not simplify archive debt guard'; end if;
 execute v_def;
end $$;


-- Prevent legacy account-edit flows from bypassing the tenant settlement wizard.
do $$
declare v_def text;
begin
 select pg_get_functiondef('public.app_admin_save_account(uuid,uuid,integer,text,text,text,text,boolean,boolean,text,integer,text)'::regprocedure) into v_def;
 if position('v_old_occupancy' in v_def)=0 then
   v_def:=replace(v_def,'v_old_unit_no integer;','v_old_unit_no integer;'||chr(10)||'  v_old_occupancy text;');
 end if;
 v_def:=replace(v_def,
 'select a.unit_no,a.is_active,a.is_admin into v_old_unit_no,v_old_active,v_old_is_admin',
 'select a.unit_no,a.is_active,a.is_admin,a.occupancy into v_old_unit_no,v_old_active,v_old_is_admin,v_old_occupancy');
 v_def:=replace(v_def,
 'if v_old_is_admin and coalesce(p_is_active,true)=false then',
 'if v_old_active and v_old_occupancy=''مستأجر'' and coalesce(p_is_active,true)=false then raise exception ''برای آرشیو مستأجر، ابتدا بدهی‌ها را از مسیر آرشیو حساب تعیین تکلیف کنید''; end if;'||chr(10)||'   if v_old_is_admin and coalesce(p_is_active,true)=false then');
 if position('برای آرشیو مستأجر' in v_def)=0 or position('v_old_occupancy' in v_def)=0 then raise exception 'Could not add tenant archive-only guard'; end if;
 execute v_def;
end $$;


-- Resident Manager invokes manager RPCs with the anon API role; bm_admin validates the manager token.
-- Keep token validation inside each SECURITY DEFINER function; do not grant table access.
grant execute on function public.app_preview_tenant_exit_debts(uuid,uuid,text,date,integer,text,text,date,integer) to anon, authenticated;
grant execute on function public.app_transfer_tenant_exit_debt(uuid,uuid,text,text,date,integer) to anon, authenticated;
