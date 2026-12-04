import { useEffect, useState } from 'react';
import { Ticket, Plus } from 'lucide-react';
import { sellerApi } from '../../api/seller';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { formatDate, formatVND } from '../../utils/format';

export default function SellerMarketingPage() {
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    code: '',
    description: '',
    discount_type: 'FIXED',
    discount_value: 20000,
    min_order_amount: 100000,
    usage_limit: 50,
    days_valid: 30,
  });
  const toast = useToast();

  const load = () => {
    setLoading(true);
    sellerApi
      .listVouchers()
      .then((res) => setVouchers(res.data || []))
      .catch(() => setVouchers([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await sellerApi.createVoucher({
        code: form.code.trim().toUpperCase(),
        description: form.description,
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        min_order_amount: Number(form.min_order_amount),
        usage_limit: Number(form.usage_limit),
        days_valid: Number(form.days_valid),
      });
      toast.success('Đã tạo mã giảm giá thành công!');
      setForm({ ...form, code: '', description: '' });
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
          <Ticket className="w-5 h-5 text-orange-600" /> Tạo Mã Giảm Giá của Shop
        </h1>
        <form onSubmit={handleCreate} className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="label">Mã Voucher *</label>
            <input
              required
              placeholder="VD: GIAM20K"
              className="input uppercase font-mono"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Loại giảm giá</label>
            <select
              className="input"
              value={form.discount_type}
              onChange={(e) =>
                setForm({ ...form, discount_type: e.target.value })
              }
            >
              <option value="FIXED">Giảm tiền cố định (VNĐ)</option>
              <option value="PERCENT">Giảm theo phần trăm (%)</option>
            </select>
          </div>
          <div>
            <label className="label">Giá trị giảm</label>
            <input
              type="number"
              required
              min={1}
              className="input"
              value={form.discount_value}
              onChange={(e) =>
                setForm({ ...form, discount_value: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Đơn tối thiểu (VNĐ)</label>
            <input
              type="number"
              required
              min={0}
              className="input"
              value={form.min_order_amount}
              onChange={(e) =>
                setForm({ ...form, min_order_amount: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Số lượt sử dụng</label>
            <input
              type="number"
              required
              min={1}
              className="input"
              value={form.usage_limit}
              onChange={(e) =>
                setForm({ ...form, usage_limit: e.target.value })
              }
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" className="w-full" isLoading={submitting}>
              <Plus className="w-4 h-4 mr-1" /> Phát hành Voucher
            </Button>
          </div>
        </form>
      </div>

      {loading ? (
        <Spinner />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Mã</th>
                <th className="px-4 py-3">Mức giảm</th>
                <th className="px-4 py-3">Đơn tối thiểu</th>
                <th className="px-4 py-3">Đã dùng / Giới hạn</th>
                <th className="px-4 py-3">Hết hạn</th>
                <th className="px-4 py-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vouchers.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-8 text-slate-400">
                    Shop chưa tạo voucher nào.
                  </td>
                </tr>
              ) : (
                vouchers.map((v) => (
                  <tr key={v.id}>
                    <td className="px-4 py-3 font-mono font-bold text-orange-600">
                      {v.code}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      {v.discount_type === 'PERCENT'
                        ? `${v.discount_value}%`
                        : formatVND(v.discount_value)}
                    </td>
                    <td className="px-4 py-3">
                      {formatVND(v.min_order_amount)}
                    </td>
                    <td className="px-4 py-3">
                      {v.used_count} / {v.usage_limit ?? '∞'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDate(v.ends_at)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={v.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}