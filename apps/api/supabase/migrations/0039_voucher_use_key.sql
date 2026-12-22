-- Which checkout used a voucher, so a till that lost the answer can ask again without being told "already used".
alter table customer_vouchers add column if not exists use_key text;
