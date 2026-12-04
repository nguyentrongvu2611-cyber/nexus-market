import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Plus,
  Power,
  Store,
  Tag,
  Ticket,
  Truck,
} from 'lucide-react';
import { adminApi } from '../../api/admin';
import { catalogApi } from '../../api/catalog';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import { formatDate, formatVND } from '../../utils/format';
import Spinner from '../../components/Spinner';

export default function AdminVouchersPage() {
  const toast = useToast();
  const [vouchers, setVouchers] = useState([]);
  const [shops, setShops] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
    scope: 'PLATFORM',
    code: '',
    description: '',
    discount_type: 'FIXED',
    discount_value: 20000,
    max_discount_amount: '',
    min_order_amount: 100000,
    usage_limit: 200,
    per_user_limit: 1,
    all_shops: true,
    selected_shop_ids: [],
    all_categories: true,
    selected_category_ids: [],
    days_valid: 30,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [vRes, sRes, cRes] = await Promise.all([
        adminApi.getVouchers(),
        adminApi.getApprovedShops(),
        catalogApi.categories(),
      ]);
      setVouchers(vRes.data || []);
      setShops(sRes.data || []);
      setCategories(cRes.data || []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải dữ liệu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const toggleIdInList = (field, id) => {
    const numId = Number(id);
    setForm((prev) => {
      const exists = prev[field].includes(numId);
      return {
        ...prev,
        [field]: exists
          ? prev[field].filter((x) => x !== numId)
          : [...prev[field], numId],
      };
    });
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!form.code.trim()) {
      toast.error('Vui lòng nhập mã voucher.');
      return;
    }
    if (!form.all_shops && form.selected_shop_ids.length === 0) {
      toast.error('Vui lòng chọn ít nhất 1 gian hàng áp dụng.');
      return;
    }
    if (!form.all_categories && form.selected_category_ids.length === 0) {
      toast.error('Vui lòng chọn ít nhất 1 danh mục áp dụng.');
      return;
    }

    setCreating(true);
    try {
      const now = new Date();
      const endsAt = new Date(
        now.getTime() + Number(form.days_valid || 30) * 86400000
      );

      await adminApi.createVoucher({
        scope: form.scope,
        code: form.code.trim().toUpperCase(),
        description:
          form.description.trim() ||
          (form.scope === 'FREESHIP'
            ? 'Miễn phí vận chuyển toàn sàn'
            : 'Voucher ưu đãi từ sàn Nexus Market'),
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        max_discount_amount: form.max_discount_amount
          ? Number(form.max_discount_amount)
          : null,
        min_order_amount: Number(form.min_order_amount || 0),
        min_tier: form.min_tier,
        usage_limit: form.usage_limit ? Number(form.usage_limit) : null,
        per_user_limit: Number(form.per_user_limit || 1),
        applicable_shop_ids: form.all_shops ? null : form.selected_shop_ids,
        applicable_category_ids: form.all_categories
          ? null
          : form.selected_category_ids,
        starts_at: now.toISOString(),
        ends_at: endsAt.toISOString(),
      });

      toast.success('Đã phát hành voucher sàn thành công!');
      setForm((prev) => ({ ...prev, code: '', description: '' }));
      loadAll();
    } catch (err) {
      toast.error(err.message || 'Tạo voucher thất bại.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (id) => {
    try {
      await adminApi.toggleVoucher(id);
      toast.success('Đã cập nhật trạng thái voucher.');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Quản lý Voucher Sàn & Miễn Phí Vận Chuyển
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Tạo mã giảm giá toàn sàn theo danh mục / gian hàng và mã Freeship. Hệ thống tự động chọn mã giảm cao nhất cho khách tại trang Checkout.
        </p>
      </div>

      {/* Form tạo Voucher Sàn */}
      <form
        onSubmit={handleCreate}
        className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-5"
      >
        <div className="font-bold text-slate-900 flex items-center gap-2 text-base">
          <Plus className="w-5 h-5 text-brand-600" />
          <span>Phát hành Voucher Sàn mới</span>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div>
            <label className="label">Loại Voucher *</label>
            <select
              className="input"
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value })}
            >
              <option value="PLATFORM">Voucher Sàn (Giảm giá sản phẩm / danh mục)</option>
              <option value="FREESHIP">Mã Miễn Phí Vận Chuyển (Freeship)</option>
            </select>
          </div>
            <div>
            <label className="label">Hạng thành viên tối thiểu *</label>
            <select
              className="input"
              value={form.min_tier}
              onChange={(e) => setForm({ ...form, min_tier: e.target.value })}
            >
              <option value="MEMBER">Tất cả thành viên (Từ Thành viên)</option>
              <option value="SILVER">Từ Hạng Bạc (≥ 3 đơn & 500k)</option>
              <option value="GOLD">Từ Hạng Vàng (≥ 8 đơn & 2tr)</option>
              <option value="DIAMOND">Hạng Kim Cương (≥ 15 đơn & 5tr)</option>
            </select>
          </div>
          <div>
            <label className="label">Mã Voucher *</label>
            <input
              className="input font-mono uppercase"
              placeholder={
                form.scope === 'FREESHIP' ? 'VD: FREESHIP30K' : 'VD: NEXUS50K'
              }
              value={form.code}
              onChange={(e) =>
                setForm({ ...form, code: e.target.value.toUpperCase() })
              }
              required
            />
          </div>

          <div>
            <label className="label">Mô tả hiển thị</label>
            <input
              className="input"
              placeholder="VD: Giảm 20k cho ngành Thời trang"
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </div>

          <div>
            <label className="label">Hình thức giảm</label>
            <select
              className="input"
              value={form.discount_type}
              onChange={(e) =>
                setForm({ ...form, discount_type: e.target.value })
              }
            >
              <option value="FIXED">Giảm số tiền cố định (VNĐ)</option>
              <option value="PERCENT">Giảm theo phần trăm (%)</option>
            </select>
          </div>

          <div>
            <label className="label">
              {form.discount_type === 'PERCENT'
                ? 'Mức giảm (%) *'
                : 'Số tiền giảm (VNĐ) *'}
            </label>
            <input
              type="number"
              min="1"
              className="input"
              value={form.discount_value}
              onChange={(e) =>
                setForm({ ...form, discount_value: e.target.value })
              }
              required
            />
          </div>

          <div>
            <label className="label">Giảm tối đa (VNĐ - nếu giảm %)</label>
            <input
              type="number"
              min="0"
              className="input"
              placeholder="Bỏ trống nếu không giới hạn"
              value={form.max_discount_amount}
              onChange={(e) =>
                setForm({ ...form, max_discount_amount: e.target.value })
              }
            />
          </div>

          <div>
            <label className="label">Đơn tối thiểu (VNĐ)</label>
            <input
              type="number"
              min="0"
              className="input"
              value={form.min_order_amount}
              onChange={(e) =>
                setForm({ ...form, min_order_amount: e.target.value })
              }
            />
          </div>

          <div>
            <label className="label">Tổng lượt phát hành</label>
            <input
              type="number"
              min="1"
              className="input"
              value={form.usage_limit}
              onChange={(e) =>
                setForm({ ...form, usage_limit: e.target.value })
              }
            />
          </div>

          <div>
            <label className="label">Hiệu lực (Số ngày)</label>
            <input
              type="number"
              min="1"
              className="input"
              value={form.days_valid}
              onChange={(e) =>
                setForm({ ...form, days_valid: e.target.value })
              }
            />
          </div>
        </div>

        {/* Chọn Shop & Danh mục áp dụng */}
        <div className="grid md:grid-cols-2 gap-4 pt-2">
          {/* Phạm vi Shop */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-slate-800 flex items-center gap-1.5">
                <Store className="w-4 h-4 text-brand-600" /> Gian hàng áp dụng
              </span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.all_shops}
                  onChange={(e) =>
                    setForm({ ...form, all_shops: e.target.checked })
                  }
                  className="rounded text-brand-600"
                />
                <span>Áp dụng tất cả Shop</span>
              </label>
            </div>

            {!form.all_shops && (
              <div className="max-h-36 overflow-y-auto grid grid-cols-1 gap-1.5 pt-1">
                {shops.map((s) => (
                  <label
                    key={s.id}
                    className="flex items-center gap-2 text-xs bg-white p-2 rounded-lg border cursor-pointer hover:border-brand-400"
                  >
                    <input
                      type="checkbox"
                      checked={form.selected_shop_ids.includes(Number(s.id))}
                      onChange={() =>
                        toggleIdInList('selected_shop_ids', s.id)
                      }
                    />
                    <span className="font-medium text-slate-800">{s.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Phạm vi Danh mục */}
          <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-slate-800 flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-brand-600" /> Danh mục ngành hàng áp dụng
              </span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-brand-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.all_categories}
                  onChange={(e) =>
                    setForm({ ...form, all_categories: e.target.checked })
                  }
                  className="rounded text-brand-600"
                />
                <span>Áp dụng tất cả Danh mục</span>
              </label>
            </div>

            {!form.all_categories && (
              <div className="max-h-36 overflow-y-auto grid grid-cols-1 gap-1.5 pt-1">
                {categories.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 text-xs bg-white p-2 rounded-lg border cursor-pointer hover:border-brand-400"
                  >
                    <input
                      type="checkbox"
                      checked={form.selected_category_ids.includes(
                        Number(c.id)
                      )}
                      onChange={() =>
                        toggleIdInList('selected_category_ids', c.id)
                      }
                    />
                    <span className="font-medium text-slate-800">{c.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" isLoading={creating}>
            <CheckSquare className="w-4 h-4 mr-1.5" /> Phát hành Voucher
          </Button>
        </div>
      </form>

      {/* Danh sách Voucher đã tạo */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase font-semibold">
            <tr>
              <th className="px-4 py-3.5">Loại & Mã</th>
              <th className="px-4 py-3.5">Mức giảm</th>
              <th className="px-4 py-3.5">Phạm vi áp dụng</th>
              <th className="px-4 py-3.5">Lượt dùng</th>
              <th className="px-4 py-3.5">Hết hạn</th>
              <th className="px-4 py-3.5 text-right">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {vouchers.length === 0 ? (
              <tr>
                <td colSpan="6" className="p-10 text-center text-slate-400">
                  Chưa có voucher sàn nào được tạo.
                </td>
              </tr>
            ) : (
              vouchers.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      {v.scope === 'FREESHIP' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full">
                          <Truck className="w-3 h-3" /> FREESHIP
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">
                          <Ticket className="w-3 h-3" /> VOUCHER SÀN
                        </span>
                      )}
                      <span className="font-mono font-bold text-slate-900">
                        {v.code}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {v.description}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-bold text-brand-600">
                      {v.discount_type === 'PERCENT'
                        ? `Giảm ${v.discount_value}%`
                        : `Giảm ${formatVND(v.discount_value)}`}
                    </div>
                    <div className="text-xs text-slate-500">
                      Đơn tối thiểu: {formatVND(v.min_order_amount)}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs space-y-1">
                    <div>
                      <b>Shop:</b>{' '}
                      {v.applicable_shop_names?.length
                        ? v.applicable_shop_names.join(', ')
                        : 'Tất cả gian hàng'}
                    </div>
                    <div>
                      <b>Danh mục:</b>{' '}
                      {v.applicable_category_names?.length
                        ? v.applicable_category_names.join(', ')
                        : 'Tất cả ngành hàng'}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs">
                    {v.used_count} / {v.usage_limit || '∞'}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">
                    {formatDate(v.ends_at)}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      onClick={() => handleToggle(v.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        v.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-gray-100 text-gray-500 border-gray-200'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      {v.status === 'ACTIVE' ? 'Đang chạy' : 'Tạm tắt'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}