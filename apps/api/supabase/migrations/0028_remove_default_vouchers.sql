-- Remove the 4 auto-seeded starter vouchers unless a customer already redeemed one,
-- so only vouchers explicitly created by the owner in Admin appear on the web.
-- Also allow kennko_api to delete unredeemed vouchers from Admin.

delete from vouchers
where name in (
  '₱20 Off Any Order',
  '10% Off Your Order',
  '₱50 Off Any Order',
  '₱100 Off Any Order'
)
and not exists (
  select 1 from customer_vouchers cv where cv.voucher_id = vouchers.id
);

grant delete on vouchers to kennko_api;
create policy "api deletes vouchers" on vouchers for delete to kennko_api using (true);
