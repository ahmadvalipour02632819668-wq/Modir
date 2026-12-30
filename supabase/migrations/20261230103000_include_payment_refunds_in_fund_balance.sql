-- Count approved-payment refunds as cash outflow in every fund balance view.
-- Original payment and correction rows remain untouched; this only fixes aggregation.
CREATE OR REPLACE FUNCTION public.app_fund_summary(p_token uuid, p_year integer, p_month integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
 me public.accounts;
 v_ym int := p_year * 100 + p_month;
 r record;
 v_open bigint;
 v_balance bigint;
BEGIN
 me := public.bm_admin(p_token);
 SELECT coalesce(value,'0')::bigint INTO v_open
 FROM public.settings
 WHERE building_id = me.building_id AND key = 'opening_balance';

 SELECT
   coalesce(sum(amount) FILTER (WHERE tx_type = 'درآمد'),0) AS income,
   coalesce(sum(amount) FILTER (WHERE tx_type IN ('هزینه','بازپرداخت')),0) AS expense,
   coalesce(sum(amount) FILTER (WHERE tx_type = 'درآمد' AND ym = v_ym),0) AS m_income,
   coalesce(sum(amount) FILTER (WHERE tx_type IN ('هزینه','بازپرداخت') AND ym = v_ym),0) AS m_expense,
   coalesce(sum(CASE WHEN tx_type = 'درآمد' THEN amount ELSE -amount END)
     FILTER (WHERE tx_type IN ('درآمد','هزینه','بازپرداخت') AND ym < v_ym),0) AS before_month
 INTO r
 FROM public.transactions
 WHERE building_id = me.building_id;

 v_balance := coalesce(v_open,0) + r.income - r.expense;

 RETURN jsonb_build_object(
   'opening_balance',coalesce(v_open,0),
   'total_income',r.income,'total_expense',r.expense,
   'balance',v_balance,
   'reserved_balance',0,
   'available_balance',v_balance,
   'month_income',r.m_income,'month_expense',r.m_expense,
   'balance_before_month',coalesce(v_open,0)+r.before_month,
   'pending_payments',(SELECT count(*) FROM public.payment_requests WHERE building_id=me.building_id AND status='pending'),
   'month_expenses',coalesce((SELECT jsonb_agg(jsonb_build_object('location',location,'amount',s) ORDER BY s DESC)
     FROM (SELECT location,sum(amount) s FROM public.transactions WHERE building_id=me.building_id AND tx_type IN ('هزینه','بازپرداخت') AND ym=v_ym GROUP BY location) q),'[]'::jsonb)
 );
END
$function$;
