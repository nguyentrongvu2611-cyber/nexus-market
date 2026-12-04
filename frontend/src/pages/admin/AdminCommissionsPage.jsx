import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api/admin';
import Spinner from '../../components/Spinner';
import ErrorBanner from '../../components/ErrorBanner';
import StatusBadge from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';
import { formatVND } from '../../utils/format';
import { useToast } from '../../context/ToastContext';

const FILTERS = ['', 'ESTIMATED', 'CONFIRMED', 'REVERSED', 'VOIDED'];

export default function AdminCommissionsPage() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState('CONFIRMED');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.listCommissions({
        status: status || undefined,
        limit: 100,
      });
      setRows(res.data || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  const onRelease = async (id) => {
    setBusyId(id);
    try {
      await adminApi.releaseCommission(id);
      toast.success(`Đã giải phóng tiền hoa hồng #${id} sang ví khả dụng Shop.`);
      await load();
    } catch (err) {
      toast.error(err.message || 'Không thể giải phóng hoa hồng');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Quản lý Hoa Hồng & Giải ngân Escrow
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Chuyển tiền từ SHOP_PENDING sang SHOP_AVAILABLE sau thời gian giữ tiền.
          </p>
        </div>
        <select
          className="px-3 py-2 border rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-brand-500"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {FILTERS.map((s) => (
            <option key={s} value={s}>
              {s ? s : 'Tất cả trạng thái'}
            </option>
          ))}
        </select>
      </div>

      {error && <ErrorBanner error={error} onDismiss={() => setError(null)} />}

      {loading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center text-slate-500 border border-slate-100">
          Không tìm thấy hồ sơ hoa hồng nào.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b font-semibold uppercase text-xs">
                <tr>
                  <th className="px-4 py-3.5">ID</th>
                  <th className="px-4 py-3.5">Đơn phụ</th>
                  <th className="px-4 py-3.5">Shop</th>
                  <th className="px-4 py-3.5">Doanh thu gốc</th>
                  <th className="px-4 py-3.5">Tỷ lệ</th>
                  <th className="px-4 py-3.5">Hoa hồng sàn</th>
                  <th className="px-4 py-3.5">Shop nhận</th>
                  <th className="px-4 py-3.5">Trạng thái</th>
                  <th className="px-4 py-3.5">Mở khóa lúc</th>
                  <th className="px-4 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3.5 font-mono font-medium">#{c.id}</td>
                    <td className="px-4 py-3.5 font-mono text-indigo-600">
                      #{c.sub_order_id}
                    </td>
                    <td className="px-4 py-3.5 font-mono">#{c.shop_id}</td>
                    <td className="px-4 py-3.5">
                      {formatVND(c.commission_base_amount)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-amber-600">
                      {(Number(c.rate_snapshot) * 100).toFixed(2)}%
                    </td>
                    <td className="px-4 py-3.5 font-bold text-emerald-600">
                      {formatVND(c.commission_amount)}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-slate-900">
                      {formatVND(c.shop_net_amount)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {c.release_at
                        ? new Date(c.release_at).toLocaleString('vi-VN')
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {c.status === 'CONFIRMED' && !c.released_at && (
                        <Button
                          size="sm"
                          variant="success"
                          isLoading={busyId === c.id}
                          onClick={() => onRelease(c.id)}
                        >
                          Giải phóng
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}