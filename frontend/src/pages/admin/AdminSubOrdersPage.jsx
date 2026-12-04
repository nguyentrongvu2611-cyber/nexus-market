import { useEffect, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { adminApi } from '../../api/admin';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { formatDate, formatVND } from '../../utils/format';

export default function AdminSubOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

  const load = () => {
    setLoading(true);
    adminApi
      .listSubOrders()
      .then((res) => setOrders(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleForceComplete = async (subId) => {
    if (
      !window.confirm(
        'Xác nhận hoàn tất đơn hàng này ngay lập tức (bỏ qua thời gian chờ khiếu nại) và ghi có hoa hồng?'
      )
    )
      return;
    setBusyId(subId);
    try {
      await adminApi.forceComplete(subId);
      toast.success(`Đã hoàn tất Sub-order #${subId} và chốt hoa hồng!`);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Quản lý Đơn hàng toàn sàn
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Theo dõi luồng đơn hàng tách theo Shop và xử lý hoàn tất đơn đã giao.
        </p>
      </div>

      {loading ? (
        <Spinner />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase font-semibold">
              <tr>
                <th className="px-4 py-3.5">Mã Sub-Order</th>
                <th className="px-4 py-3.5">Shop ID</th>
                <th className="px-4 py-3.5">Tổng tiền</th>
                <th className="px-4 py-3.5">Trạng thái</th>
                <th className="px-4 py-3.5">Ngày tạo</th>
                <th className="px-4 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3.5 font-mono font-bold text-indigo-600">
                    {o.sub_order_number || `SO-${o.id}`}
                  </td>
                  <td className="px-4 py-3.5 font-mono">#{o.shop_id}</td>
                  <td className="px-4 py-3.5 font-bold text-slate-900">
                    {formatVND(o.total_amount)}
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">
                    {formatDate(o.created_at)}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    {o.status === 'DELIVERED' && (
                      <Button
                        size="sm"
                        variant="success"
                        isLoading={busyId === o.id}
                        onClick={() => handleForceComplete(o.id)}
                      >
                        <CheckCheck className="w-4 h-4 mr-1" /> Hoàn tất đơn
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}