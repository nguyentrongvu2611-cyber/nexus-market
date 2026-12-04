import { statusLabel } from '../utils/format';

const COLORS = {
  AWAITING_PAYMENT: 'bg-yellow-100 text-yellow-800',
  PAID: 'bg-blue-100 text-blue-800',
  PARTIALLY_FULFILLED: 'bg-indigo-100 text-indigo-800',
  COMPLETED: 'bg-emerald-100 text-emerald-800',
  CANCELLED: 'bg-gray-200 text-gray-700',
  PAYMENT_EXPIRED: 'bg-gray-200 text-gray-700',
  CONFIRMED: 'bg-blue-100 text-blue-800',
  PROCESSING: 'bg-indigo-100 text-indigo-800',
  SHIPPED: 'bg-purple-100 text-purple-800',
  DELIVERED: 'bg-teal-100 text-teal-800',
  RETURN_REQUESTED: 'bg-orange-100 text-orange-800',
  RETURNED: 'bg-orange-100 text-orange-800',
  REFUNDED: 'bg-rose-100 text-rose-800',
  UNPAID: 'bg-yellow-100 text-yellow-800',
  PARTIALLY_REFUNDED: 'bg-rose-100 text-rose-800',
  FULLY_REFUNDED: 'bg-rose-200 text-rose-900',
  FAILED: 'bg-red-100 text-red-800',
  SUCCEEDED: 'bg-emerald-100 text-emerald-800',
  ESTIMATED: 'bg-gray-100 text-gray-700',
  REVERSED: 'bg-red-100 text-red-800',
  VOIDED: 'bg-gray-200 text-gray-700',
  PENDING: 'bg-yellow-100 text-yellow-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  SUSPENDED: 'bg-orange-100 text-orange-800',
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  DRAFT: 'bg-gray-100 text-gray-600',
  HIDDEN: 'bg-gray-200 text-gray-600',
  REQUESTED: 'bg-amber-100 text-amber-800',
};

export default function StatusBadge({ status, paymentMethod }) {
  const cls = COLORS[status] || 'bg-gray-100 text-gray-700';

  let label = statusLabel[status] || status;
  if (paymentMethod === 'COD') {
    if (status === 'AWAITING_PAYMENT') label = 'Chờ Shop xác nhận';
    if (status === 'PAID') label = 'Đã xác nhận';
    if (status === 'UNPAID') label = 'Thanh toán khi nhận hàng (COD)';
  }

  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}
    >
      {label}
    </span>
  );
}