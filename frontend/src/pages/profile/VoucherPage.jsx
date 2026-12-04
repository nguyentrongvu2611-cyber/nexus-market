import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Check,
  Crown,
  Lock,
  Sparkles,
  Store,
  Ticket,
  Truck,
} from 'lucide-react';
import { catalogApi } from '../../api/catalog';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatVND } from '../../utils/format';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';

const TIER_STYLES = {
  MEMBER: {
    gradient: 'from-slate-700 via-slate-600 to-slate-800',
    badge: 'bg-slate-100 text-slate-700',
  },
  SILVER: {
    gradient: 'from-slate-600 via-zinc-500 to-slate-700',
    badge: 'bg-slate-200 text-slate-800',
  },
  GOLD: {
    gradient: 'from-amber-600 via-yellow-500 to-amber-700',
    badge: 'bg-amber-100 text-amber-800',
  },
  DIAMOND: {
    gradient: 'from-indigo-700 via-purple-600 to-blue-800',
    badge: 'bg-indigo-100 text-indigo-800',
  },
};

const VOUCHER_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'PLATFORM', label: 'Voucher Sàn' },
  { key: 'FREESHIP', label: 'Miễn phí vận chuyển' },
  { key: 'SHOP', label: 'Voucher Shop' },
];

export default function VoucherPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [loyalty, setLoyalty] = useState(null);
  const [platformVouchers, setPlatformVouchers] = useState([]);
  const [shopVouchers, setShopVouchers] = useState([]);
  const [activeTab, setActiveTab] = useState('ALL');
  const [collectingId, setCollectingId] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await catalogApi.myLoyalty();
      const data = res.data || {};
      setLoyalty(data.loyalty || null);
      setPlatformVouchers(data.platform_vouchers || []);
      setShopVouchers(data.shop_vouchers || []);
    } catch (err) {
      toast.error(err.message || 'Không thể tải thông tin hạng thành viên.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveVoucher = async (v) => {
    setCollectingId(v.id);
    try {
      await catalogApi.collectVoucher(v.id);
      setPlatformVouchers((prev) =>
        prev.map((item) =>
          item.id === v.id ? { ...item, is_collected: true } : item
        )
      );
      toast.success(`Đã lưu mã ${v.code} vào Kho Voucher!`);
    } catch (err) {
      toast.error(err.message || 'Không thể lưu mã.');
    } finally {
      setCollectingId(null);
    }
  };

  const allMergedVouchers = useMemo(() => {
    return [...platformVouchers, ...shopVouchers];
  }, [platformVouchers, shopVouchers]);

  const filteredList = useMemo(() => {
    if (activeTab === 'ALL') return allMergedVouchers;
    return allMergedVouchers.filter((v) => v.scope === activeTab);
  }, [allMergedVouchers, activeTab]);

  if (loading) return <Spinner />;

  const style = TIER_STYLES[loyalty?.tier_code || 'MEMBER'];
  const orderPct = loyalty?.next_min_orders
    ? Math.min(100, Math.round((loyalty.completed_orders / loyalty.next_min_orders) * 100))
    : 100;
  const spentPct = loyalty?.next_min_spent
    ? Math.min(100, Math.round((loyalty.total_spent / loyalty.next_min_spent) * 100))
    : 100;

  return (
    <div className="space-y-6">
      {/* 1. THẺ KHÁCH HÀNG THÂN THIẾT (LOYALTY TIER CARD) */}
      {loyalty && (
        <div
          className={`rounded-2xl bg-gradient-to-r ${style.gradient} text-white p-6 shadow-md space-y-5`}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider bg-white/15 px-2.5 py-1 rounded-full mb-2">
                <Crown className="w-3.5 h-3.5 text-amber-300" />
                <span>Nexus Rewards — Khách hàng thân thiết</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-wide uppercase">
                {loyalty.tier_name}
              </h1>
              <p className="text-sm text-white/80 mt-0.5">
                {user?.full_name || user?.username}
              </p>
            </div>

            <div className="text-right text-xs text-white/80">
              <div>Chu kỳ xét hạng 180 ngày</div>
              <div className="font-semibold text-white mt-0.5">
                Cập nhật lại sau {loyalty.reset_date}
              </div>
            </div>
          </div>

          {/* Tiến độ lên hạng */}
          <div className="bg-white text-gray-900 rounded-xl p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-gray-600">
              <span>
                {loyalty.next_tier_name
                  ? `Tiến độ thăng hạng ${loyalty.next_tier_name}`
                  : 'Bạn đang ở thứ hạng cao nhất của Nexus Market'}
              </span>
              <span className="text-brand-600">
                Đạt cả 2 mốc để mở khóa đặc quyền
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-1">
              {/* Cột Đơn hàng */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Đơn hàng hoàn thành</span>
                  <span className="font-bold text-gray-900">
                    <span className="text-brand-600">{loyalty.completed_orders}</span> /{' '}
                    {loyalty.next_min_orders} đơn
                  </span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-600 rounded-full transition-all"
                    style={{ width: `${orderPct}%` }}
                  />
                </div>
              </div>

              {/* Cột Chi tiêu */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500">Chi tiêu tích lũy</span>
                  <span className="font-bold text-gray-900">
                    <span className="text-brand-600">
                      {formatVND(loyalty.total_spent)}
                    </span>{' '}
                    / {formatVND(loyalty.next_min_spent)}
                  </span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-brand-600 rounded-full transition-all"
                    style={{ width: `${spentPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. KHO VOUCHER & ƯU ĐÃI THEO HẠNG */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-gray-900 text-lg">
            <Award className="w-5 h-5 text-brand-600" />
            <span>Kho Voucher & Ưu đãi từ Nexus Rewards</span>
          </div>
          <span className="text-xs text-gray-500">
            Tổng cộng: <b>{allMergedVouchers.length}</b> mã
          </span>
        </div>

        {/* Tabs lọc */}
        <div className="flex border-b border-gray-100 overflow-x-auto px-4">
          {VOUCHER_TABS.map((t) => {
            const active = activeTab === t.key;
            const count =
              t.key === 'ALL'
                ? allMergedVouchers.length
                : allMergedVouchers.filter((v) => v.scope === t.key).length;
            return (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition ${
                  active
                    ? 'border-brand-600 text-brand-600 font-semibold'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Danh sách thẻ Voucher */}
        <div className="p-6">
          {filteredList.length === 0 ? (
            <div className="py-12 text-center text-gray-400 text-sm">
              Chưa có mã giảm giá nào trong mục này.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {filteredList.map((v) => {
                const isFreeship = v.scope === 'FREESHIP';
                const isShop = v.scope === 'SHOP';
                const isLocked = !isShop && v.is_unlocked === false;

                return (
                  <div
                    key={`${v.scope}-${v.id}`}
                    className={`relative rounded-xl border flex overflow-hidden transition ${
                      isLocked
                        ? 'border-gray-200 bg-gray-50/70 opacity-75'
                        : 'border-gray-200 bg-white hover:border-brand-300 shadow-2xs'
                    }`}
                  >
                    {/* Nhãn số lượt dùng còn lại góc trên phải */}
                    {v.remaining_uses > 1 && (
                      <span className="absolute top-0 right-0 bg-rose-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl-lg">
                        x{v.remaining_uses}
                      </span>
                    )}

                    {/* Cột trái màu đặc trưng */}
                    <div
                      className={`w-28 shrink-0 p-3 flex flex-col items-center justify-center text-center text-white ${
                        isFreeship
                          ? 'bg-emerald-600'
                          : isShop
                          ? 'bg-orange-500'
                          : 'bg-brand-600'
                      }`}
                    >
                      {isFreeship ? (
                        <Truck className="w-6 h-6 mb-1" />
                      ) : isShop ? (
                        <Store className="w-6 h-6 mb-1" />
                      ) : (
                        <Sparkles className="w-6 h-6 mb-1" />
                      )}
                      <div className="text-[11px] font-extrabold uppercase leading-tight">
                        {isFreeship
                          ? 'FREE SHIP'
                          : isShop
                          ? 'SHOP VOUCHER'
                          : 'NEXUS XTRA'}
                      </div>
                      {!isShop && v.min_tier && v.min_tier !== 'MEMBER' && (
                        <span className="mt-1.5 text-[10px] bg-black/25 px-1.5 py-0.5 rounded">
                          {v.min_tier_name}
                        </span>
                      )}
                    </div>

                    {/* Nội dung & Nút hành động */}
                    <div className="flex-1 p-3.5 flex items-center justify-between gap-3 min-w-0">
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-gray-900 text-sm leading-snug">
                          {v.discount_type === 'PERCENT'
                            ? `Giảm ${v.discount_value}%${
                                v.max_discount_amount
                                  ? ` tối đa ${formatVND(v.max_discount_amount)}`
                                  : ''
                              }`
                            : `Giảm ${formatVND(v.discount_value)}`}
                        </div>
                        <div className="text-xs text-gray-600">
                          Đơn tối thiểu {formatVND(v.min_order_amount)}
                        </div>
                        <div className="text-[11px] text-gray-400 truncate">
                          {isShop
                            ? `Shop: ${v.shop_name}`
                            : v.description || `Mã: ${v.code}`}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          HSD: {formatDate(v.ends_at)}
                        </div>
                      </div>

                      <div className="shrink-0">
                        {isLocked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 bg-gray-200/80 px-2.5 py-1.5 rounded-lg">
                            <Lock className="w-3 h-3" /> {v.min_tier_name}
                          </span>
                        ) : isShop || v.is_collected ? (
                          <Link to="/checkout">
                            <Button size="sm" variant="outline">
                              Dùng ngay
                            </Button>
                          </Link>
                        ) : (
                          <Button
                            size="sm"
                            isLoading={collectingId === v.id}
                            onClick={() => handleSaveVoucher(v)}
                          >
                            Lưu
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}