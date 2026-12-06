create or replace function public.bm2_account_month_due(p_building_id integer, p_account_id uuid, p_ym integer)
returns table(charge bigint, repair bigint, parking bigint, water bigint, gas bigint)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_unit integer;
  v_occ text;
  v_start integer;
  v_is_primary boolean;
  v_persons integer;
  v_has_parking boolean;
  v_prior_tenant_charge_paid bigint := 0;
  r public.rates;
  wt numeric := 0;
  gt numeric := 0;
  wd numeric := 0;
  gd numeric := 0;
begin
  select unit_no, occupancy, coalesce(start_ym,140406), coalesce(is_primary,false)
    into v_unit, v_occ, v_start, v_is_primary
    from public.accounts
   where id=p_account_id and building_id=p_building_id;

  if v_unit is null or p_ym<v_start then
    charge:=0; repair:=0; parking:=0; water:=0; gas:=0;
    return next; return;
  end if;

  select coalesce(
    (select h.persons from public.unit_person_history h
      where h.building_id=p_building_id and h.unit_no=v_unit and h.effective_ym<=p_ym
      order by h.effective_ym desc limit 1),
    u.persons,0
  ), u.has_parking
    into v_persons, v_has_parking
    from public.units u where u.building_id=p_building_id and u.unit_no=v_unit;

  select * into r from public.rates
   where building_id=p_building_id and year=p_ym/100 and month=p_ym%100;

  if not found then
    charge:=0; repair:=0; parking:=0; water:=0; gas:=0;
    return next; return;
  end if;

  select public.bm2_account_month_charge(
    p_building_id,p_account_id,p_ym,coalesce(r.charge,0),r.payer_charge
  ) into charge;

  -- A charge payment made by an archived former tenant remains a payment
  -- of this unit/month. Apply it once to the current primary non-tenant
  -- account; do not reassign any water, gas, repair or parking payments.
  if v_is_primary and v_occ <> 'مستأجر' and coalesce(charge,0)>0 then
    select coalesce(sum(greatest(
      t.amount - coalesce((
        select sum(pc.amount)
          from public.payment_corrections pc
         where pc.original_transaction_id=t.id
      ),0),0)),0)
      into v_prior_tenant_charge_paid
      from public.transactions t
      join public.accounts former
        on former.id=t.account_id
       and former.building_id=t.building_id
     where t.building_id=p_building_id
       and t.unit_no=v_unit
       and t.ym=p_ym
       and t.tx_type='درآمد'
       and t.category='charge'
       and t.amount>0
       and former.occupancy='مستأجر'
       and former.is_active=false;

    charge:=greatest(coalesce(charge,0)-v_prior_tenant_charge_paid,0);
  end if;

  repair:=case
    when public.bm_exempt(p_building_id,v_unit,'repair')
      or (r.payer_repair is not null and not(v_occ=any(r.payer_repair)))
    then 0 else coalesce(r.repair,0) end;

  parking:=case
    when not coalesce(v_has_parking,false)
      or public.bm_exempt(p_building_id,v_unit,'parking')
      or (r.payer_parking is not null and not(v_occ=any(r.payer_parking)))
    then 0 else coalesce(r.parking,0) end;

  select coalesce(sum(amount),0) into wt
    from public.transactions
   where building_id=p_building_id and ym=p_ym
     and unit_no is null and tx_type='هزینه' and category='water'
     and coalesce(expense_kind,'') = '';

  select coalesce(sum(amount),0) into gt
    from public.transactions
   where building_id=p_building_id and ym=p_ym
     and unit_no is null and tx_type='هزینه' and category='gas'
     and coalesce(expense_kind,'') = '';

  select coalesce(sum(coalesce(
    (select h.persons from public.unit_person_history h
      where h.building_id=u.building_id and h.unit_no=u.unit_no and h.effective_ym<=p_ym
      order by h.effective_ym desc limit 1),u.persons,0
  )),0) into wd
    from public.units u
   where u.building_id=p_building_id
     and not exists(select 1 from public.exemptions e
       where e.building_id=p_building_id and e.unit_no=u.unit_no and e.category='water');

  select coalesce(sum(coalesce(
    (select h.persons from public.unit_person_history h
      where h.building_id=u.building_id and h.unit_no=u.unit_no and h.effective_ym<=p_ym
      order by h.effective_ym desc limit 1),u.persons,0
  )),0) into gd
    from public.units u
   where u.building_id=p_building_id
     and not exists(select 1 from public.exemptions e
       where e.building_id=p_building_id and e.unit_no=u.unit_no and e.category='gas');

  water:=case
    when public.bm_exempt(p_building_id,v_unit,'water') or wd=0
      or (r.payer_water is not null and not(v_occ=any(r.payer_water)))
    then 0 else (ceil(wt/wd*coalesce(v_persons,0)/1000.0)*1000)::bigint end;

  gas:=case
    when public.bm_exempt(p_building_id,v_unit,'gas') or gd=0
      or (r.payer_gas is not null and not(v_occ=any(r.payer_gas)))
    then 0 else (ceil(gt/gd*coalesce(v_persons,0)/1000.0)*1000)::bigint end;

  return next;
end;
$function$;
