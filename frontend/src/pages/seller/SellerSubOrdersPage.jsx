import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { sellerApi } from '../../api/seller';
import Spinner from '../../components/Spinner';
import ErrorBanner from '../../components/ErrorBanner';
import Money from '../../components/Money';
import StatusBadge from '../../components/StatusBadge';
import { formatDate } from '../../utils/format';

const STATUS_FILTERS = [
  '', 'AWAITING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'SHIPPED',
  'DELIVERED', 'COMPLETED', 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUNDED',
];

export default function SellerSubOrdersPage() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    sellerApi.listSubOrders({ status: status || undefined, limit: 50 })
      .then((res) => { if (!cancelled) setRows(res.data || []); })
      .catch((err) => { if (!cancelled) setError(err); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [status]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Đơn hàng của Shop</h2>
        <select className="input w-56" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          {STATUS_FILTERS.filter(Boolean).map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {error && <ErrorBanner error={error} onDismiss={() => setError(null)} />}
      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">Chưa có đơn hàng nào.</div>
      ) : (
        <div className="space-y-3">
          {rows.map((s) => (
            <Link
              to={`/seller/sub-orders/${s.id}`}
              key={s.id}
              className="card block p-4 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <div className="font-semibold">{s.sub_order_number}</div>
                  <div className="text-xs text-gray-500">{formatDate(s.created_at)}</div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={s.status} />
                  <Money amount={s.total_amount} className="font-semibold" />
                </div>
              </div>
              <div className="mt-2 text-sm text-gray-700">
                {s.items?.length || 0} sản phẩm ·{' '}
                {s.shipping_address?.recipient_name} · {s.shipping_address?.phone}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}