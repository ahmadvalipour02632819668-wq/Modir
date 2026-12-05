-- Tenant-exit debt transfers are represented as negative "انتقال مانده مالک"
-- transactions. Permit that signed amount while keeping all other transactions positive.
alter table public.transactions
  drop constraint if exists transactions_amount_positive;

alter table public.transactions
  add constraint transactions_amount_positive
  check (amount > 0 or (amount < 0 and tx_type = 'انتقال مانده مالک'));
