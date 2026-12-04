import { useEffect, useState } from 'react';
import { Banknote, CheckCircle } from 'lucide-react';
import { adminApi } from '../../api/admin';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { formatDate, formatVND } from '../../utils/format';

export default function AdminPayoutsPage() {
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

  const load = () => {
    setLoading(true);
    adminApi
      .getPayouts()
      .then((res) => setPayouts(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleApprove = async (id) => {
    if (!window.confirm('Xác nhận đã chuyển khoản ngân hàng cho lệnh rút tiền này?'))
      return;
    setBusyId(id);
    try {
      await adminApi.approvePayout(id);
      toast.success('Đã xác nhận chi trả & ghi nhận bút toán sổ cái!');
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
          Duyệt Lệnh Rút tiền (Payouts)
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Đối soát tài khoản ngân hàng của Shop và xác nhận giải ngân.
        </p>
      </div>

      {loading ? (
        <Spinner />
      ) : payouts.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center text-slate-500 border border-slate-100">
          Chưa có yêu cầu rút tiền nào.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase font-semibold">
              <tr>
                <th className="px-4 py-3.5">Mã Payout</th>
                <th className="px-4 py-3.5">Shop ID</th>
                <th className="px-4 py-3.5">Số tiền rút</th>
                <th className="px-4 py-3.5">Tài khoản nhận</th>
                <th className="px-4 py-3.5">Ngày yêu cầu</th>
                <th className="px-4 py-3.5">Trạng thái</th>
                <th className="px-4 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payouts.map((p) => {
                const bank = p.bank_account_snapshot || {};
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3.5 font-mono font-bold">#{p.id}</td>
                    <td className="px-4 py-3.5 font-mono text-indigo-600">
                      Shop #{p.shop_id}
                    </td>
                    <td className="px-4 py-3.5 font-bold text-emerald-600 text-base">
                      {formatVND(p.amount)}
                    </td>
                    <td className="px-4 py-3.5 text-xs">
                      <div className="font-bold text-slate-800 flex items-center gap-1">
                        <Banknote className="w-3.5 h-3.5 text-slate-400" />
                        {bank.bank_name || 'Ngân hàng'} — {bank.account_number}
                      </div>
                      <div className="text-slate-500 uppercase">
                        {bank.account_holder}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDate(p.requested_at)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {p.status === 'REQUESTED' && (
                        <Button
                          size="sm"
                          variant="success"
                          isLoading={busyId === p.id}
                          onClick={() => handleApprove(p.id)}
                        >
                          <CheckCircle className="w-4 h-4 mr-1" /> Xác nhận chi trả
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}