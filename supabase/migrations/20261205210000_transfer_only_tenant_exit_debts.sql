-- Tenant exit settlement transfers outstanding debt only.
-- Tenant credit balances and overpayments remain excluded from owner transfers.
do $$
declare
  v_def text;
begin
  select pg_get_functiondef('public.app_preview_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure) into v_def;
  if position('v_refund := case when v_legacy_ambiguous' in v_def)=0 then
    raise exception 'Expected preview refund logic was not found';
  end if;
  v_def := replace(v_def,
    'v_refund := case when v_legacy_ambiguous or a.occupancy<>''مستأجر'' then 0 else greatest(v_total_paid-v_total_due,0) end;',
    'v_refund := 0; -- Tenant credits and overpayments are not transferred to the owner.');
  v_def := replace(v_def,
    '''balance'',v_total_due-v_total_paid,''refund_suggested'',v_refund,',
    '''balance'',greatest(v_total_due-v_total_paid,0),''refund_suggested'',0,');
  if position('greatest(v_total_due-v_total_paid,0)' in v_def)=0 then
    raise exception 'Preview balance clamp patch failed';
  end if;
  execute v_def;

  select pg_get_functiondef('public.app_confirm_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure) into v_def;
  if position('v_refund := greatest(coalesce((v_preview->>''refund_suggested'')::bigint,0),0);' in v_def)=0 then
    raise exception 'Expected confirm refund logic was not found';
  end if;
  v_def := replace(v_def,
    'v_refund := greatest(coalesce((v_preview->>''refund_suggested'')::bigint,0),0);',
    'v_refund := 0; -- Do not transfer tenant credits or overpayments to the owner.');
  execute v_def;
end $$;
