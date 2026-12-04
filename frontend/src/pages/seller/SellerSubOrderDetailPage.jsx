import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { sellerApi } from '../../api/seller';
import Spinner from '../../components/Spinner';
import ErrorBanner from '../../components/ErrorBanner';
import Money from '../../components/Money';
import StatusBadge from '../../components/StatusBadge';
import Button from '../../components/Button';
import { formatDate } from '../../utils/format';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';

function ShipForm({ onDone }) {
  const [carrier, setCarrier] = useState('GHN');
  const [tracking, setTracking] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onDone({ carrier, tracking_number: tracking });
    } catch (err) {
      toast.error(`${err.code}: ${err.message}`, err.details);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="border rounded-lg p-3 space-y-2 bg-gray-50">
      <div>
        <label className="label">Hãng vận chuyển</label>
        <input className="input" value={carrier} onChange={(e) => setCarrier(e.target.value)} required />
      </div>
      <div>
        <label className="label">Mã vận đơn</label>
        <input className="input" value={tracking} onChange={(e) => setTracking(e.target.value)} required />
      </div>
      <Button type="submit" size="sm" isLoading={busy}>Xác nhận giao</Button>
    </form>
  );
}

export default function SellerSubOrderDetailPage() {
  const { id } = useParams();
  const [sub, setSub] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { user } = useAuth();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await sellerApi.getSubOrder(id);
      setSub(res.data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn, successMsg) => {
    setBusy(true);
    try {
      await fn();
      toast.success(successMsg);
      await load();
    } catch (err) {
      toast.error(`${err.code}: ${err.message}`, err.details);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorBanner error={error} />;
  if (!sub) return null;

  const suspended = user?.shop?.status === 'SUSPENDED';

  return (
    <div className="space-y-3">
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{sub.sub_order_number}</h2>
            <div className="text-xs text-gray-500">{formatDate(sub.created_at)}</div>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={sub.status} />
            <Money amount={sub.total_amount} className="text-xl font-bold text-brand-700" />
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <div className="card p-5">
          <h3 className="font-semibold mb-2">Người nhận</h3>
          <div className="text-sm space-y-1">
            <div><b>{sub.shipping_address?.recipient_name}</b></div>
            <div>{sub.shipping_address?.phone}</div>
            <div>
              {sub.shipping_address?.address_line},{' '}
              {sub.shipping_address?.ward},{' '}
              {sub.shipping_address?.district},{' '}
              {sub.shipping_address?.city}
            </div>
            {sub.customer_note && (
              <div className="mt-2 text-gray-600 italic">"{sub.customer_note}"</div>
            )}
          </div>
        </div>
        <div className="card p-5">
          <h3 className="font-semibold mb-2">Thanh toán</h3>
          <div className="text-sm space-y-1">
            <div>Tạm tính: <Money amount={sub.items_subtotal_amount} /></div>
            <div>Giảm giá: <Money amount={sub.shop_discount_amount} /></div>
            <div>Phí ship: <Money amount={sub.shipping_fee_amount} /></div>
            <div className="font-semibold pt-1 border-t">
              Thành tiền: <Money amount={sub.total_amount} />
            </div>
            <div className="text-xs text-gray-500 mt-1">
              Hoa hồng: {(Number(sub.commission_rate_snapshot) * 100).toFixed(2)}%
            </div>
          </div>
        </div>
      </div>

      <div className="card p-5">
        <h3 className="font-semibold mb-2">Sản phẩm</h3>
        <div className="divide-y">
          {sub.items?.map((it) => (
            <div key={it.product_id + '-' + it.sku_snapshot} className="py-2 flex justify-between text-sm">
              <div>
                <div className="font-medium">{it.product_name_snapshot}</div>
                <div className="text-gray-500">SKU: {it.sku_snapshot || '—'} · Đơn giá <Money amount={it.unit_price_amount} /></div>
              </div>
              <div className="text-right">
                <div>SL: {it.quantity}</div>
                <Money amount={it.line_net_amount} className="font-medium" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card p-5 space-y-3">
        <h3 className="font-semibold">Xử lý đơn hàng</h3>
        <div className="text-xs text-gray-500">
          Đã xác nhận: {formatDate(sub.confirmed_at)} · Đã gửi: {formatDate(sub.shipped_at)} · Đã giao: {formatDate(sub.delivered_at)}
          {sub.complaint_deadline_at && <> · Hạn khiếu nại: {formatDate(sub.complaint_deadline_at)}</>}
        </div>

        <div className="flex flex-wrap gap-2">
          {sub.status === 'AWAITING_PAYMENT' && (
            <Button variant="success" isLoading={busy} disabled={suspended}
                    onClick={() => run(() => sellerApi.confirm(sub.id), 'Đã xác nhận đơn.')}>
              Xác nhận đơn
            </Button>
          )}
          {sub.status === 'CONFIRMED' && (
            <Button variant="success" isLoading={busy} disabled={suspended}
                    onClick={() => run(() => sellerApi.process(sub.id), 'Đã chuyển sang đang xử lý.')}>
              Bắt đầu xử lý
            </Button>
          )}
          {sub.status === 'PROCESSING' && (
            <ShipForm
              onDone={async (payload) => {
                setBusy(true);
                try {
                  await sellerApi.ship(sub.id, payload);
                  toast.success('Đã giao cho vận chuyển.');
                  await load();
                } finally { setBusy(false); }
              }}
            />
          )}
          {sub.status === 'SHIPPED' && (
            <Button variant="success" isLoading={busy} disabled={suspended}
                    onClick={() => run(() => sellerApi.deliver(sub.id), 'Đã đánh dấu giao hàng.')}>
              Đánh dấu đã giao
            </Button>
          )}
        </div>

        {['AWAITING_PAYMENT', 'CONFIRMED', 'PROCESSING'].includes(sub.status) && (
          <div className="border-t pt-3">
            <Button
              variant="danger"
              size="sm"
              disabled={busy || suspended}
              onClick={() => {
                const reason = window.prompt(
                  'Lý do hủy (OUT_OF_STOCK | CUSTOMER_REQUEST | OTHER):',
                  'OUT_OF_STOCK'
                );
                if (!reason) return;
                run(
                  () => sellerApi.cancel(sub.id, { reason_code: reason, reason }),
                  'Đã hủy Sub-order.'
                );
              }}
            >
              Hủy đơn
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}