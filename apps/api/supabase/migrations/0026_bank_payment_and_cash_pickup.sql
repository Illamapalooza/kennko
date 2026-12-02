-- Add Bank QR ('bank') payment method, 'unpaid' payment status for Cash on Pickup online orders,
-- and sync_events kinds for POS manual notes ('order.note') and payment method changes ('order.payment_method').
-- Additive / constraint-relaxing only; safe on the live database.

alter table payments drop constraint if exists payments_method_check;
alter table payments add constraint payments_method_check
  check (method in ('cash', 'gcash', 'bank'));

alter table payments drop constraint if exists payments_status_check;
alter table payments add constraint payments_status_check
  check (status in ('recorded', 'unpaid', 'pending_verification', 'verified', 'rejected', 'refunded'));

alter table payments drop constraint if exists payments_check;
alter table payments add constraint payments_check
  check (
    method <> 'cash'
    or (tendered_centavos is null and change_centavos is null)
    or (tendered_centavos - change_centavos = amount_centavos)
  );

alter table sync_events drop constraint if exists sync_events_kind_check;
alter table sync_events add constraint sync_events_kind_check check (kind in (
  'order.created', 'order.prep_status', 'order.cancelled',
  'order.note', 'order.payment_method',
  'shift.opened', 'shift.closed', 'cash.moved', 'menu.availability',
  'import.shift', 'import.order', 'import.cash_move',
  'customer.linked', 'customer.unlinked', 'stamp.added', 'reward.used'
));
