-- The till can put a voucher on a sale that is already rung up ('order.voucher'): a free upsize for the 5th drink, say.
-- Constraint-relaxing only; safe on the live database. Run it before the till that sends the event is released.

alter table sync_events drop constraint if exists sync_events_kind_check;
alter table sync_events add constraint sync_events_kind_check check (kind in (
  'order.created', 'order.prep_status', 'order.cancelled',
  'order.note', 'order.payment_method', 'order.voucher',
  'shift.opened', 'shift.closed', 'cash.moved', 'menu.availability',
  'import.shift', 'import.order', 'import.cash_move',
  'customer.linked', 'customer.unlinked', 'stamp.added', 'reward.used'
));

alter table order_events drop constraint if exists order_events_kind_check;
alter table order_events add constraint order_events_kind_check
  check (kind in ('created', 'prep_status', 'payment', 'cancelled', 'note', 'voucher'));
