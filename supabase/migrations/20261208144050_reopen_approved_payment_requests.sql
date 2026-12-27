-- Reopen an approved payment request after reversing an accidental approval.
-- The original income and its immutable correction record remain in the ledger.
-- Detaching payment_request_id lets the same request be approved again into a new
-- income row without violating the unique payment_request_id index.

CREATE OR REPLACE FUNCTION public.app_admin_reopen_approved_payment(
  p_token uuid,
  p_id bigint,
  p_reason text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  me public.accounts;
  tx public.transactions;
  pr public.payment_requests;
  result jsonb;
  reason_text text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  me := public.bm_admin(p_token);

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'شناسه پرداخت معتبر نیست';
  END IF;
  IF reason_text IS NULL OR length(reason_text) < 5 OR length(reason_text) > 1000 THEN
    RAISE EXCEPTION 'دلیل لغو تأیید باید حداقل ۵ و حداکثر ۱۰۰۰ نویسه باشد';
  END IF;

  SELECT * INTO tx
    FROM public.transactions
   WHERE id = p_id
     AND building_id = me.building_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'پرداخت پیدا نشد یا متعلق به این ساختمان نیست';
  END IF;

  IF tx.source IS DISTINCT FROM 'payment'
     OR tx.payment_request_id IS NULL
     OR tx.tx_type IS DISTINCT FROM 'درآمد'
     OR tx.amount IS NULL OR tx.amount <= 0
     OR tx.account_id IS NULL THEN
    RAISE EXCEPTION 'فقط پرداخت تأییدشده و مرتبط با درخواست پرداخت قابل لغو است';
  END IF;

  SELECT * INTO pr
    FROM public.payment_requests
   WHERE id = tx.payment_request_id
     AND building_id = me.building_id
   FOR UPDATE;

  IF NOT FOUND
     OR pr.status IS DISTINCT FROM 'approved'
     OR pr.account_id IS DISTINCT FROM tx.account_id
     OR pr.unit_no IS DISTINCT FROM tx.unit_no
     OR pr.year IS DISTINCT FROM tx.year
     OR pr.month IS DISTINCT FROM tx.month
     OR pr.category IS DISTINCT FROM tx.category
     OR pr.amount IS DISTINCT FROM tx.amount THEN
    RAISE EXCEPTION 'اطلاعات درخواست و تراکنش پرداخت مطابقت ندارد؛ لغو تأیید متوقف شد';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.payment_corrections pc
     WHERE pc.original_transaction_id = tx.id
       AND pc.building_id = me.building_id
  ) THEN
    RAISE EXCEPTION 'این پرداخت قبلاً اصلاح شده و امکان لغو مجدد ندارد';
  END IF;

  -- This creates the immutable audit record and the balancing reversal row.
  -- Any later failure rolls the entire operation back in the same transaction.
  result := public.app_admin_correct_approved_payment(p_token, p_id, reason_text);

  -- Keep the original payment row and its audit link, but free the request
  -- for a fresh approval transaction (the request_id index is unique).
  UPDATE public.transactions
     SET payment_request_id = NULL
   WHERE id = tx.id
     AND building_id = me.building_id
     AND payment_request_id = pr.id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'آزادسازی درخواست برای تأیید مجدد انجام نشد';
  END IF;

  UPDATE public.payment_requests
     SET status = 'pending',
         reviewed_by = NULL,
         reviewed_at = NULL,
         admin_note = NULL
   WHERE id = pr.id
     AND building_id = me.building_id
     AND status = 'approved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'بازگرداندن درخواست به وضعیت در انتظار تأیید انجام نشد';
  END IF;

  RETURN coalesce(result, '{}'::jsonb) ||
    jsonb_build_object('request_id', pr.id, 'status', 'pending');
END;
$function$;

REVOKE ALL ON FUNCTION public.app_admin_reopen_approved_payment(uuid, bigint, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_admin_reopen_approved_payment(uuid, bigint, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.app_admin_reopen_approved_payment(uuid, bigint, text) TO anon;
