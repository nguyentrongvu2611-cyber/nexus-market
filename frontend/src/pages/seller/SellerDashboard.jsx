import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Box,
  Download,
  ExternalLink,
  FilterX,
  MapPin,
  Package,
  PlusCircle,
  RefreshCw,
  Scale,
  ShoppingBag,
  TrendingUp,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import { useToast } from '../../context/ToastContext';
import { Skeleton } from '../../components/Skeleton';
import { Button } from '../../components/ui/Button';
import StatusBadge from '../../components/StatusBadge';
import { formatDate, formatVND } from '../../utils/format';

const VALID_SALES_STATUSES = [
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'COMPLETED',
];

const RETURN_STATUSES = [
  'RETURN_REQUESTED',
  'RETURNED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
];

export default function SellerDashboard() {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [productStats, setProductStats] = useState({});
  const [finance, setFinance] = useState({});
  const [range, setRange] = useState('30D');

  const [selectedDay, setSelectedDay] = useState(null);
  const [selectedStatusGroup, setSelectedStatusGroup] = useState('ALL');
  const [quickOrderModal, setQuickOrderModal] = useState(null);

  const navigate = useNavigate();
  const toast = useToast();

  const loadData = () => {
    setLoading(true);
    Promise.all([
      sellerApi.listSubOrders({ limit: 50 }),
      sellerApi.listProducts(),
      sellerApi.getFinance(),
    ])
      .then(([ordRes, prodRes, finRes]) => {
        setOrders(ordRes.data || []);
        setProductStats(prodRes.stats || prodRes.data?.stats || {});
        setFinance(finRes.data?.balance || {});
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const analytics = useMemo(() => {
    const now = Date.now();
    const filtered = orders.filter((o) => {
      if (range === 'ALL' || !o.created_at) return true;
      const diffDays = (now - new Date(o.created_at).getTime()) / 86400000;
      return range === '7D' ? diffDays <= 7 : diffDays <= 30;
    });

    const total = filtered.length;
    const completed = filtered.filter((o) =>
      ['DELIVERED', 'COMPLETED'].includes(o.status)
    ).length;
    const shipping = filtered.filter((o) =>
      ['CONFIRMED', 'PROCESSING', 'SHIPPED'].includes(o.status)
    ).length;
    const pendingConfirm = filtered.filter(
      (o) => o.status === 'AWAITING_PAYMENT'
    ).length;

    const cancelledOnly = filtered.filter((o) => o.status === 'CANCELLED').length;
    const returnOnly = filtered.filter((o) =>
      RETURN_STATUSES.includes(o.status)
    ).length;
    const cancelledOrReturn = cancelledOnly + returnOnly;

    const validOrders = filtered.filter((o) =>
      VALID_SALES_STATUSES.includes(o.status)
    );

    // Tổng giá trị đơn hàng (GMV)
    const totalOrderAmount = validOrders.reduce(
      (sum, o) => sum + (o.total_amount || 0),
      0
    );

    // Doanh thu thực nhận của Shop (khớp tuyệt đối với Sổ cái & Tổng doanh thu tích lũy)
    const grossRevenue =
      Number(finance.lifetime_earned_amount || 0) || totalOrderAmount;

    const aov =
      validOrders.length > 0
        ? Math.round(totalOrderAmount / validOrders.length)
        : 0;
    const cancelRate =
      total > 0 ? ((cancelledOrReturn / total) * 100).toFixed(1) : '0.0';
    const fulfillRate =
      total > 0 ? ((completed / total) * 100).toFixed(1) : '0.0';

    // Top sản phẩm theo doanh thu thực (chỉ tính các đơn hợp lệ đã xác nhận trở đi)
    const productMap = {};
    for (const o of validOrders) {
      for (const it of o.items || []) {
        const key = it.product_name_snapshot;
        if (!productMap[key]) {
          productMap[key] = {
            product_id: it.product_id,
            name: key,
            sku: it.sku_snapshot,
            image: it.image_snapshot,
            qty: 0,
            revenue: 0,
          };
        }
        productMap[key].qty += it.quantity || 1;
        productMap[key].revenue += it.line_net_amount || 0;
      }
    }
    const topProducts = Object.values(productMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // Doanh thu 7 ngày gần nhất (chỉ tính đơn hợp lệ)
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(d.getDate()).padStart(2, '0')}`;
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(
        d.getMonth() + 1
      ).padStart(2, '0')}`;

      const dayOrders = orders.filter((o) => {
        if (!o.created_at) return false;
        const od = new Date(o.created_at);
        return (
          od.getDate() === d.getDate() &&
          od.getMonth() === d.getMonth() &&
          od.getFullYear() === d.getFullYear()
        );
      });

      const dayTotal = dayOrders
        .filter((o) => VALID_SALES_STATUSES.includes(o.status))
        .reduce((s, o) => s + (o.total_amount || 0), 0);

      days.push({
        dateKey,
        label,
        value: dayTotal,
        orderCount: dayOrders.length,
      });
    }

    return {
      filtered,
      total,
      completed,
      shipping,
      pendingConfirm,
      cancelledOnly,
      returnOnly,
      cancelledOrReturn,
      totalOrderAmount,
      grossRevenue,
      aov,
      cancelRate,
      fulfillRate,
      topProducts,
      days,
    };
  }, [orders, range, finance]);

  const tableOrders = useMemo(() => {
    return analytics.filtered.filter((o) => {
      if (selectedDay && o.created_at) {
        const od = new Date(o.created_at);
        const key = `${od.getFullYear()}-${String(od.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(od.getDate()).padStart(2, '0')}`;
        if (key !== selectedDay.dateKey) return false;
      }
      if (selectedStatusGroup === 'COMPLETED') {
        return ['DELIVERED', 'COMPLETED'].includes(o.status);
      }
      if (selectedStatusGroup === 'SHIPPING') {
        return ['CONFIRMED', 'PROCESSING', 'SHIPPED'].includes(o.status);
      }
      if (selectedStatusGroup === 'PENDING') {
        return o.status === 'AWAITING_PAYMENT';
      }
      if (selectedStatusGroup === 'CANCELLED') {
        return ['CANCELLED', ...RETURN_STATUSES].includes(o.status);
      }
      return true;
    });
  }, [analytics.filtered, selectedDay, selectedStatusGroup]);

  const handleExportCSV = () => {
    const header = 'Ma Don,Trang Thai,Thanh Toan,Tong Tien,Ngay Tao\n';
    const rows = tableOrders
      .map(
        (o) =>
          `${o.sub_order_number},${o.status},${o.payment_method || 'COD'},${
            o.total_amount
          },${o.created_at}`
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-gian-hang-${range}.csv`;
    a.click();
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-14 w-full rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  const maxDayVal = Math.max(...analytics.days.map((d) => d.value), 1);

  return (
    <div className="space-y-6">
      {/* TOP BAR ĐIỀU KHIỂN BI DASHBOARD */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded bg-blue-50 text-blue-700 border border-blue-200">
              Seller Analytics
            </span>
            <h1 className="text-xl font-bold text-slate-900">
              Tổng quan Vận hành & Doanh thu Gian hàng
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Bấm trực tiếp vào thẻ số liệu, cột ngày biểu đồ hoặc thanh trạng thái để lọc & kiểm tra chi tiết.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-slate-100 p-1 rounded-xl flex text-xs font-semibold">
            {[
              { k: '7D', l: '7 ngày' },
              { k: '30D', l: '30 ngày' },
              { k: 'ALL', l: 'Tất cả' },
            ].map((item) => (
              <button
                key={item.k}
                type="button"
                onClick={() => {
                  setRange(item.k);
                  setSelectedDay(null);
                }}
                className={`px-3 py-1.5 rounded-lg transition ${
                  range === item.k
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.l}
              </button>
            ))}
          </div>

          <Button size="sm" variant="outline" onClick={loadData}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Làm mới
          </Button>
          <Button size="sm" variant="outline" onClick={handleExportCSV}>
            <Download className="w-3.5 h-3.5 mr-1.5" /> Xuất CSV
          </Button>
          <Link to="/seller/products/create">
            <Button size="sm">
              <PlusCircle className="w-3.5 h-3.5 mr-1.5" /> Đăng sản phẩm
            </Button>
          </Link>
        </div>
      </div>

      {/* HÀNG 1: 4 THẺ KPI CHÍNH */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          onClick={() => navigate('/seller/finance')}
          title="Bấm để xem chi tiết Sổ cái & Doanh thu"
          className="cursor-pointer bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 rounded-2xl p-5 text-white shadow-lg shadow-blue-900/10 hover:scale-[1.01] transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-blue-100">
              Doanh thu thực nhận
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white/15 text-emerald-200 flex items-center gap-0.5">
              <ArrowUpRight className="w-3 h-3" /> {analytics.fulfillRate}%
            </span>
          </div>
          <div className="text-3xl font-extrabold tracking-tight my-3">
            {formatVND(analytics.grossRevenue)}
          </div>
          <div className="text-xs text-blue-100/90 flex justify-between border-t border-white/15 pt-2.5">
            <span>Tổng giá trị đơn (GMV):</span>
            <b>{formatVND(analytics.totalOrderAmount)}</b>
          </div>
        </div>

        <div
          onClick={() => navigate('/seller/finance')}
          title="Bấm để quản lý Sổ chính & Rút tiền"
          className="cursor-pointer bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm hover:border-emerald-300 hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-emerald-600" /> Số dư khả dụng
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700">
              Rút tiền →
            </span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 my-3">
            {formatVND(finance.available_amount || 0)}
          </div>
          <div className="text-xs text-slate-500 flex justify-between border-t border-slate-100 pt-2.5">
            <span>Sổ tạm chờ 7 ngày:</span>
            <b className="text-amber-600">
              {formatVND(finance.pending_amount || 0)}
            </b>
          </div>
        </div>

        <div
          onClick={() => navigate('/seller/orders')}
          title="Bấm để mở Quản lý Đơn hàng"
          className="cursor-pointer bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm hover:border-indigo-300 hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-indigo-600" /> Tổng đơn hàng
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700">
              {analytics.shipping} đang xử lý
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 my-3">
            {analytics.total}{' '}
            <span className="text-sm font-medium text-slate-400">đơn</span>
          </div>
          <div className="text-xs text-slate-500 flex justify-between border-t border-slate-100 pt-2.5">
            <span>Chờ xác nhận:</span>
            <b className="text-blue-600">{analytics.pendingConfirm} đơn</b>
          </div>
        </div>

        <div
          onClick={() => navigate('/seller/disputes')}
          title="Bấm để mở Quản lý Khiếu nại & Trả hàng"
          className="cursor-pointer bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm hover:border-rose-300 hover:shadow-md transition-all flex flex-col justify-between"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-rose-500" /> Hủy & Hoàn trả
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-600 flex items-center gap-0.5">
              <ArrowDownRight className="w-3 h-3" /> {analytics.cancelRate}%
            </span>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 my-3">
            {analytics.cancelledOrReturn}{' '}
            <span className="text-sm font-medium text-slate-400">kiện</span>
          </div>
          <div className="text-xs text-slate-500 flex justify-between border-t border-slate-100 pt-2.5">
            <span>Đơn hủy / Khiếu nại hoàn:</span>
            <b className="text-slate-800">
              {analytics.cancelledOnly} hủy / {analytics.returnOnly} hoàn
            </b>
          </div>
        </div>
      </div>

      {/* HÀNG 2: BIỂU ĐỒ XU HƯỚNG DOANH THU + PHỄU TRẠNG THÁI */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <div>
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" /> Xu hướng Doanh thu 7 ngày gần nhất
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Bấm vào cột ngày bất kỳ để lọc danh sách đơn hàng của ngày đó bên dưới
              </p>
            </div>
            {selectedDay ? (
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="text-xs font-semibold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 hover:bg-rose-100"
              >
                <FilterX className="w-3.5 h-3.5" /> Bỏ lọc ngày {selectedDay.label}
              </button>
            ) : (
              <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-lg">
                Đơn vị: VNĐ
              </span>
            )}
          </div>

          <div className="h-52 flex items-end gap-3 pt-6 px-2 border-b border-slate-100">
            {analytics.days.map((d, idx) => {
              const heightPct = Math.max(
                8,
                Math.round((d.value / maxDayVal) * 100)
              );
              const isSelected = selectedDay?.dateKey === d.dateKey;
              return (
                <button
                  type="button"
                  key={idx}
                  onClick={() =>
                    setSelectedDay(
                      isSelected
                        ? null
                        : { dateKey: d.dateKey, label: d.label }
                    )
                  }
                  className="flex-1 flex flex-col items-center gap-2 group focus:outline-none"
                >
                  <span
                    className={`text-[11px] font-bold transition whitespace-nowrap ${
                      isSelected
                        ? 'text-blue-700 opacity-100'
                        : 'text-slate-700 opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {formatVND(d.value)}
                  </span>
                  <div
                    className={`w-full rounded-t-xl h-36 flex items-end overflow-hidden p-1 transition ${
                      isSelected
                        ? 'bg-blue-100 ring-2 ring-blue-500'
                        : 'bg-slate-100 group-hover:bg-blue-50/70'
                    }`}
                  >
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-lg transition-all duration-500 ${
                        isSelected
                          ? 'bg-gradient-to-t from-indigo-700 to-blue-500'
                          : 'bg-gradient-to-t from-blue-600 to-cyan-400 group-hover:from-indigo-600 group-hover:to-blue-500'
                      }`}
                    />
                  </div>
                  <span
                    className={`text-xs pb-2 ${
                      isSelected
                        ? 'font-bold text-blue-700'
                        : 'font-medium text-slate-500'
                    }`}
                  >
                    {d.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Phễu vận hành */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-600" /> Cơ cấu & Phễu Xử lý Đơn hàng
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Bấm vào từng thanh trạng thái để lọc đơn tương ứng
              </p>
            </div>
            {selectedStatusGroup !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedStatusGroup('ALL')}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Hiện tất cả
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {[
              {
                key: 'COMPLETED',
                label: 'Giao thành công & Hoàn tất',
                count: analytics.completed,
                color: 'bg-emerald-500',
                text: 'text-emerald-700',
              },
              {
                key: 'SHIPPING',
                label: 'Đang chuẩn bị & Đang giao',
                count: analytics.shipping,
                color: 'bg-blue-600',
                text: 'text-blue-700',
              },
              {
                key: 'PENDING',
                label: 'Chờ Shop xác nhận',
                count: analytics.pendingConfirm,
                color: 'bg-amber-500',
                text: 'text-amber-700',
              },
              {
                key: 'CANCELLED',
                label: 'Đơn hủy / Khiếu nại hoàn trả',
                count: analytics.cancelledOrReturn,
                color: 'bg-rose-500',
                text: 'text-rose-700',
              },
            ].map((row) => {
              const pct =
                analytics.total > 0
                  ? Math.round((row.count / analytics.total) * 100)
                  : 0;
              const active = selectedStatusGroup === row.key;
              return (
                <button
                  type="button"
                  key={row.key}
                  onClick={() =>
                    setSelectedStatusGroup(active ? 'ALL' : row.key)
                  }
                  className={`w-full text-left p-2.5 rounded-xl border transition space-y-1.5 ${
                    active
                      ? 'bg-blue-50/70 border-blue-300 shadow-xs'
                      : 'border-transparent hover:bg-slate-50'
                  }`}
                >
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-700">{row.label}</span>
                    <span className={row.text}>
                      {row.count} đơn ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full ${row.color} transition-all duration-500`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-xs">
            <span className="text-slate-500">
              SP đang bán: <b>{productStats.active || 0}</b> · Hết hàng:{' '}
              <b>{productStats.out_of_stock || 0}</b>
            </span>
            <Link
              to="/seller/orders"
              className="font-bold text-blue-600 hover:underline"
            >
              Đi tới Quản lý Đơn hàng →
            </Link>
          </div>
        </div>
      </div>

      {/* HÀNG 3: TOP SẢN PHẨM BÁN CHẠY + ĐƠN HÀNG GẦN NHẤT */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-600" /> Top Sản phẩm theo Doanh thu
            </h2>
            <Link
              to="/seller/products"
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Tất cả ({productStats.active || 0})
            </Link>
          </div>

          {analytics.topProducts.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Chưa có dữ liệu bán hàng.
            </div>
          ) : (
            <div className="space-y-3">
              {analytics.topProducts.map((p, idx) => {
                const maxRev = analytics.topProducts[0]?.revenue || 1;
                const w = Math.max(10, Math.round((p.revenue / maxRev) * 100));
                return (
                  <div
                    key={idx}
                    onClick={() => navigate('/seller/products')}
                    className="p-2 rounded-xl hover:bg-slate-50 cursor-pointer transition space-y-1.5"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={p.image || 'https://placehold.co/48'}
                        alt={p.name}
                        className="w-10 h-10 rounded-lg border object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-800 line-clamp-1">
                          {p.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Đã bán: {p.qty} · Doanh thu:{' '}
                          <b className="text-slate-700">{formatVND(p.revenue)}</b>
                        </div>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${w}%` }}
                        className="h-full bg-blue-600 rounded-full"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-4 h-4 text-indigo-600" /> Giao dịch Đơn hàng
              </h2>
              {(selectedDay || selectedStatusGroup !== 'ALL') && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                  Đang lọc ({tableOrders.length})
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {(selectedDay || selectedStatusGroup !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDay(null);
                    setSelectedStatusGroup('ALL');
                  }}
                  className="text-xs text-rose-600 font-semibold hover:underline"
                >
                  Xóa bộ lọc
                </button>
              )}
              <Link
                to="/seller/orders"
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Quản lý chi tiết ({orders.length})
              </Link>
            </div>
          </div>

          {tableOrders.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              Không có đơn hàng nào khớp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b">
                  <tr>
                    <th className="px-5 py-3">Mã đơn</th>
                    <th className="px-5 py-3">Khách hàng</th>
                    <th className="px-5 py-3">Giá trị</th>
                    <th className="px-5 py-3">Trạng thái</th>
                    <th className="px-5 py-3">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableOrders.slice(0, 8).map((o) => (
                    <tr
                      key={o.id}
                      onClick={() => setQuickOrderModal(o)}
                      title="Bấm để xem nhanh chi tiết đơn hàng"
                      className="hover:bg-blue-50/40 cursor-pointer transition"
                    >
                      <td className="px-5 py-3 font-mono font-bold text-slate-800">
                        {o.sub_order_number}
                      </td>
                      <td className="px-5 py-3 text-slate-700">
                        {o.shipping_address?.recipient_name || 'Khách hàng'}
                      </td>
                      <td className="px-5 py-3 font-bold text-blue-700">
                        {formatVND(o.total_amount)}
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="px-5 py-3 text-slate-400">
                        {formatDate(o.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* MODAL XEM NHANH CHI TIẾT ĐƠN HÀNG */}
      {quickOrderModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <h3 className="font-bold text-slate-900 font-mono">
                  {quickOrderModal.sub_order_number}
                </h3>
                <StatusBadge status={quickOrderModal.status} />
              </div>
              <button
                type="button"
                onClick={() => setQuickOrderModal(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm max-h-[75vh] overflow-y-auto">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-1.5 text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  {quickOrderModal.shipping_address?.recipient_name} ·{' '}
                  {quickOrderModal.shipping_address?.phone}
                </div>
                <div className="text-slate-600 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {[
                      quickOrderModal.shipping_address?.street_address,
                      quickOrderModal.shipping_address?.ward,
                      quickOrderModal.shipping_address?.district,
                      quickOrderModal.shipping_address?.province,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                </div>
              </div>

              <div className="border rounded-xl divide-y">
                {(quickOrderModal.items || []).map((it, idx) => (
                  <div
                    key={idx}
                    className="p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={it.image_snapshot || 'https://placehold.co/50'}
                        alt={it.product_name_snapshot}
                        className="w-12 h-12 rounded-lg border object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 line-clamp-1">
                          {it.product_name_snapshot}
                        </div>
                        <div className="text-slate-400">
                          SKU: {it.sku_snapshot} · x{it.quantity}
                        </div>
                      </div>
                    </div>
                    <div className="font-bold text-slate-800">
                      {formatVND(it.line_net_amount)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between items-center pt-2 text-sm">
                <span className="text-slate-500">
                  Thanh toán: <b>{quickOrderModal.payment_method || 'COD'}</b>
                </span>
                <span className="text-lg font-extrabold text-blue-700">
                  Tổng: {formatVND(quickOrderModal.total_amount)}
                </span>
              </div>
            </div>

            <div className="px-6 py-4 border-t bg-slate-50 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setQuickOrderModal(null)}>
                Đóng
              </Button>
              <Button onClick={() => navigate('/seller/orders')}>
                <ExternalLink className="w-4 h-4 mr-1.5" /> Tới trang Xử lý Đơn
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}