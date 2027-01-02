-- Allow owner-initiated deletion of customer_vouchers from Admin while keeping points_ledger history intact.
-- Safe on the live database: additive grant/policy + ON DELETE SET NULL on points_ledger.customer_voucher_id.

alter table points_ledger
  drop constraint if exists points_ledger_customer_voucher_id_fkey;

alter table points_ledger
  add constraint points_ledger_customer_voucher_id_fkey
  foreign key (customer_voucher_id) references customer_vouchers(id) on delete set null;

grant delete on customer_vouchers to kennko_api;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'customer_vouchers' and policyname = 'api deletes customer_vouchers'
  ) then
    create policy "api deletes customer_vouchers" on customer_vouchers for delete to kennko_api using (true);
  end if;
end $$;
