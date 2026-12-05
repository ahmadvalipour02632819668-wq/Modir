-- Keep the property owner as the primary account for every unit.
-- If no owner exists, retain an existing primary or choose the oldest active account.
-- This also normalizes the remaining accounts when an account is archived or moved.

CREATE OR REPLACE FUNCTION public.bm_normalize_unit_primary_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_old_building integer;
  v_old_unit integer;
BEGIN
  IF TG_OP='UPDATE' AND (OLD.building_id IS DISTINCT FROM NEW.building_id OR OLD.unit_no IS DISTINCT FROM NEW.unit_no) THEN
    v_old_building := OLD.building_id;
    v_old_unit := OLD.unit_no;
    WITH chosen AS (
      SELECT id FROM public.accounts
      WHERE building_id=v_old_building AND unit_no=v_old_unit AND is_active
      ORDER BY CASE WHEN occupancy IN ('مالک','مالک ساکن') THEN 0 ELSE 1 END,
               is_primary DESC, created_at, id
      LIMIT 1
    )
    UPDATE public.accounts a
       SET is_primary=(a.id=(SELECT id FROM chosen)), updated_at=now()
     WHERE a.building_id=v_old_building AND a.unit_no=v_old_unit AND a.is_active
       AND a.is_primary IS DISTINCT FROM (a.id=(SELECT id FROM chosen));
  END IF;

  WITH chosen AS (
    SELECT id FROM public.accounts
    WHERE building_id=NEW.building_id AND unit_no=NEW.unit_no AND is_active
    ORDER BY CASE WHEN occupancy IN ('مالک','مالک ساکن') THEN 0 ELSE 1 END,
             is_primary DESC, created_at, id
    LIMIT 1
  )
  UPDATE public.accounts a
     SET is_primary=(a.id=(SELECT id FROM chosen)), updated_at=now()
   WHERE a.building_id=NEW.building_id AND a.unit_no=NEW.unit_no AND a.is_active
     AND a.is_primary IS DISTINCT FROM (a.id=(SELECT id FROM chosen));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_unit_primary_account ON public.accounts;
CREATE TRIGGER trg_normalize_unit_primary_account
AFTER INSERT OR UPDATE OF building_id, unit_no, occupancy, is_active
ON public.accounts
FOR EACH ROW
EXECUTE FUNCTION public.bm_normalize_unit_primary_account();

-- Account editing/archiving no longer blocks when the remaining account is not primary.
DO $$
DECLARE v_def text; v_oid oid;
BEGIN
  v_oid := 'public.app_admin_save_account(uuid,uuid,integer,text,text,text,text,boolean,boolean,text,integer,text)'::regprocedure;
  v_def := pg_get_functiondef(v_oid);
  v_def := replace(v_def,
    $old$if v_active_count>0 and v_primary_count<>1 then
       raise exception 'ابتدا حساب اصلی واحد قبلی را مشخص کنید؛ سپس حساب را جابه‌جا یا غیرفعال کنید';
     end if;$old$,
    $new$-- Primary account is normalized automatically by trg_normalize_unit_primary_account.
     null;$new$);
  EXECUTE v_def;

  v_oid := 'public.app_confirm_account_exit(uuid,uuid,text,date,integer,text,text,date,integer)'::regprocedure;
  v_def := pg_get_functiondef(v_oid);
  v_def := replace(v_def,
    $old$if v_remaining_count>0 and v_remaining_primary_count<>1 then
    raise exception 'ابتدا حساب اصلی واحد را برای یکی از حساب‌های باقی‌مانده مشخص کنید؛ سپس تسویه خروج را انجام دهید';
  end if;$old$,
    $new$-- Remaining accounts are normalized automatically after the exiting account is archived.
  null;$new$);
  EXECUTE v_def;
END;
$$;

-- Repair existing active accounts across all buildings.
WITH chosen AS (
  SELECT DISTINCT ON (building_id,unit_no) building_id,unit_no,id
  FROM public.accounts
  WHERE is_active
  ORDER BY building_id,unit_no,
           CASE WHEN occupancy IN ('مالک','مالک ساکن') THEN 0 ELSE 1 END,
           is_primary DESC,created_at,id
)
UPDATE public.accounts a
SET is_primary=(a.id=c.id),updated_at=now()
FROM chosen c
WHERE a.building_id=c.building_id AND a.unit_no=c.unit_no AND a.is_active
  AND a.is_primary IS DISTINCT FROM (a.id=c.id);
