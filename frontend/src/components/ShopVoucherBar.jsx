import { useEffect, useState } from 'react';
import { Check, Ticket } from 'lucide-react';
import { catalogApi } from '../api/catalog';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatVND } from '../utils/format';

export default function ShopVoucherBar({ shopId }) {
  const { user } = useAuth();
  const toast = useToast();
  const [vouchers, setVouchers] = useState([]);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    if (!shopId) return;
    catalogApi
      .shopVouchers(shopId)
      .then((res) => setVouchers(res.data || []))
      .catch(() => {});
  }, [shopId, user]);

  if (!vouchers.length) return null;

  const handleCollect = async (v) => {
    if (!user) {
      toast.info('Vui lòng đăng nhập để thu thập mã giảm giá của Shop.');
      return;
    }
    setBusyId(v.id);
    try {
      await catalogApi.collectVoucher(v.id);
      setVouchers((prev) =>
        prev.map((item) =>
          item.id === v.id ? { ...item, is_collected: true } : item
        )
      );
      toast.success(`Đã thu thập mã ${v.code} vào ví!`);
    } catch (err) {
      toast.error(err.message || 'Không thể thu thập mã.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-orange-50/70 border border-orange-200 rounded-xl p-3.5 space-y-2.5">
      <div className="text-xs font-bold text-orange-800 flex items-center gap-1.5">
        <Ticket className="w-4 h-4 text-orange-600" />
        <span>Mã giảm giá của Shop (Thu thập để áp dụng khi thanh toán)</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {vouchers.map((v) => (
          <div
            key={v.id}
            className="flex items-center gap-2.5 bg-white border border-orange-200 rounded-lg px-3 py-1.5 shadow-xs"
          >
            <div>
              <div className="text-xs font-bold text-orange-600">
                {v.discount_type === 'PERCENT'
                  ? `Giảm ${v.discount_value}%`
                  : `Giảm ${formatVND(v.discount_value)}`}
              </div>
              <div className="text-[10px] text-gray-500">
                Đơn tối thiểu {formatVND(v.min_order_amount)}
              </div>
            </div>
            <button
              type="button"
              disabled={v.is_collected || busyId === v.id}
              onClick={() => handleCollect(v)}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition ${
                v.is_collected
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default inline-flex items-center gap-1'
                  : 'bg-orange-600 hover:bg-orange-700 text-white'
              }`}
            >
              {v.is_collected ? (
                <>
                  <Check className="w-3 h-3" /> Đã lưu
                </>
              ) : (
                'Thu thập'
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}