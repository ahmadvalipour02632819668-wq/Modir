-- Allow a partially approved amount smaller than the original request.
-- Reverse the actual approved ledger transaction, not the requested amount.
CREATE OR REPLACE FUNCTION public.app_admin_reopen_approved_payment(
  p_token uuid, p_id bigint, p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  me public.accounts;
  pr public.payment_requests;
  tx public.transactions;
  result jsonb;
  reason_text text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  me := public.bm_admin(p_token);
  IF p_id IS NULL THEN RAISE EXCEPTION 'شناسه درخواست پرداخت معتبر نیست'; END IF;
  IF reason_text IS NULL OR length(reason_text) < 5 OR length(reason_text) > 1000 THEN
    RAISE EXCEPTION 'دلیل لغو تأیید باید حداقل ۵ و حداکثر ۱۰۰۰ نویسه باشد';
  END IF;
  SELECT * INTO pr FROM public.payment_requests
   WHERE id = p_id AND building_id = me.building_id FOR UPDATE;
  IF NOT FOUND OR pr.status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'فقط درخواست پرداخت تأییدشده متعلق به ساختمان شما قابل لغو است';
  END IF;
  SELECT * INTO tx FROM public.transactions
   WHERE payment_request_id = pr.id AND building_id = me.building_id FOR UPDATE;
  IF NOT FOUND OR tx.source IS DISTINCT FROM 'payment'
     OR tx.tx_type IS DISTINCT FROM 'درآمد'
     OR tx.amount IS NULL OR tx.amount <= 0 OR tx.amount > pr.amount
     OR tx.account_id IS DISTINCT FROM pr.account_id
     OR tx.unit_no IS DISTINCT FROM pr.unit_no
     OR tx.year IS DISTINCT FROM pr.year
     OR tx.month IS DISTINCT FROM pr.month
     OR tx.category IS DISTINCT FROM pr.category THEN
    RAISE EXCEPTION 'تراکنش متناظر با درخواست پیدا نشد یا اطلاعات آن مطابقت ندارد؛ لغو تأیید متوقف شد';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_corrections pc
              WHERE pc.original_transaction_id = tx.id AND pc.building_id = me.building_id) THEN
    RAISE EXCEPTION 'این پرداخت قبلاً اصلاح شده و امکان لغو مجدد ندارد';
  END IF;
  result := public.app_admin_correct_approved_payment(p_token, tx.id, reason_text);
  UPDATE public.transactions SET payment_request_id = NULL
   WHERE id = tx.id AND building_id = me.building_id AND payment_request_id = pr.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'آزادسازی درخواست برای تأیید مجدد انجام نشد'; END IF;
  UPDATE public.payment_requests
     SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL, admin_note = NULL
   WHERE id = pr.id AND building_id = me.building_id AND status = 'approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'بازگرداندن درخواست به وضعیت در انتظار تأیید انجام نشد'; END IF;
  RETURN coalesce(result, '{}'::jsonb) ||
    jsonb_build_object('request_id', pr.id, 'status', 'pending');
END;
$function$;
REVOKE ALL ON FUNCTION public.app_admin_reopen_approved_payment(uuid, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_admin_reopen_approved_payment(uuid, bigint, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_reopen_approved_payment(uuid, bigint, text) TO anon;
