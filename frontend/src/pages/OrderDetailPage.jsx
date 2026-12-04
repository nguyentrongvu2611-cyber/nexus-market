import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDate, formatVND, getThumbUrl } from '../utils/format';
import {
  AlertCircle,
  ArrowLeft,
  Box,
  Check,
  CheckCircle2,
  ClipboardCopy,
  CreditCard,
  FileText,
  MapPin,
  Package,
  PackageCheck,
  RotateCcw,
  ShoppingBag,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { ordersApi } from '../api/orders';
import { useToast } from '../context/ToastContext';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import Money from '../components/Money';
import StatusBadge from '../components/StatusBadge';
import { Button } from '../components/ui/Button';

const TRACKING_STEPS = [
  { key: 'PLACED', label: 'Đặt hàng thành công', icon: FileText },
  { key: 'CONFIRMED', label: 'Shop đã xác nhận', icon: CheckCircle2 },
  { key: 'PROCESSING', label: 'Đang đóng gói', icon: Box },
  { key: 'SHIPPED', label: 'Đang giao hàng', icon: Truck },
  { key: 'COMPLETED', label: 'Giao thành công', icon: PackageCheck },
];

function getStepIndex(status) {
  switch (status) {
    case 'AWAITING_PAYMENT':
    case 'PENDING':
      return 0;
    case 'CONFIRMED':
    case 'PAID':
      return 1;
    case 'PROCESSING':
      return 2;
    case 'SHIPPED':
    case 'SHIPPING':
      return 3;
    case 'DELIVERED':
    case 'COMPLETED':
      return 4;
    default:
      return 0;
  }
}

function buildUniqueAddress(addr) {
  if (!addr) return '—';
  const rawParts = [
    addr.address_line || addr.street_address || addr.street,
    addr.ward,
    addr.district,
    addr.city || addr.province,
  ]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);

  const seen = new Set();
  const unique = [];
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(part);
    }
  }
  return unique.join(', ') || '—';
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [paying, setPaying] = useState(false);
  const [copiedText, setCopiedText] = useState('');
  const [disputeModalSub, setDisputeModalSub] = useState(null);

  
  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await ordersApi.detail(id);
      setOrder(res.data);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const handleCopy = (text, label = 'mã') => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedText(text);
    toast.success(`Đã sao chép ${label}: ${text}`);
    setTimeout(() => setCopiedText(''), 2000);
  };

  const handlePay = async () => {
    setPaying(true);
    try {
      await ordersApi.pay(id);
      toast.success('Thanh toán thành công!');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPaying(false);
    }
  };

  const cancelSub = async (subId) => {
    if (
      !window.confirm(
        'Bạn có chắc muốn hủy kiện hàng này? Nếu đã thanh toán, hệ thống sẽ tự động hoàn tiền.'
      )
    )
      return;
    setBusyId(subId);
    try {
      await ordersApi.cancelSub(id, subId, 'Khách hủy đơn');
      toast.success('Đã hủy kiện hàng thành công.');
      await load();
    } catch (err) {
      toast.error(`${err.code || 'Lỗi'}: ${err.message}`, err.details);
    } finally {
      setBusyId(null);
    }
  };

  const confirmReceived = async (subId) => {
    if (
      !window.confirm(
        'Xác nhận bạn đã nhận được đầy đủ hàng và hài lòng với sản phẩm?'
      )
    )
      return;
    setBusyId(subId);
    try {
      if (typeof ordersApi.completeSub === 'function') {
        await ordersApi.completeSub(subId);
      } else {
        const { default: client } = await import('../api/client');
        await client.post(`/orders/sub-orders/${subId}/complete`);
      }
      toast.success('Cảm ơn bạn! Đơn hàng đã hoàn tất.');
      await load();
    } catch (err) {
      toast.error(err.message || 'Không thể xác nhận nhận hàng.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <Spinner label="Đang tải chi tiết đơn hàng..." />;
  if (error) return <ErrorBanner error={error} />;
  if (!order) return null;

  const addr = order.shipping_address_snapshot || {};
  const subOrders = order.sub_orders || [];
  const primaryStatus = subOrders[0]?.status || order.status;
  const isCancelled = primaryStatus === 'CANCELLED';
  const isDisputed = [
    'RETURN_REQUESTED',
    'RETURNED',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
  ].includes(primaryStatus);
  const currentStep = getStepIndex(primaryStatus);

  // Tổng hợp số liệu thanh toán toàn đơn
  const itemsSubtotal = subOrders.reduce(
    (s, sub) => s + (sub.items_subtotal_amount || 0),
    0
  );
  const shippingTotal = subOrders.reduce(
    (s, sub) => s + (sub.shipping_fee_amount || 0),
    0
  );
  const shopDiscountTotal = subOrders.reduce(
    (s, sub) => s + (sub.shop_discount_amount || 0),
    0
  );
  const platformDiscountTotal =
    (order.platform_discount_amount || 0) + (order.shipping_discount_amount || 0);

    const disputedSub =
    subOrders.find(
      (s) =>
        s.return_request ||
        [
          'RETURN_REQUESTED',
          'RETURNED',
          'REFUNDED',
          'PARTIALLY_REFUNDED',
        ].includes(s.status)
    ) || subOrders[0];

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-10">
      {/* TOP BAR: QUAY LẠI & MÃ ĐƠN */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/orders"
            className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
            title="Quay lại danh sách đơn mua"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Mã đơn hàng:
              </span>
              <h1 className="text-lg font-extrabold font-mono text-slate-900">
                {order.order_number}
              </h1>
              <button
                type="button"
                onClick={() => handleCopy(order.order_number, 'mã đơn hàng')}
                className="text-slate-400 hover:text-blue-600 transition p-1"
                title="Sao chép mã đơn"
              >
                {copiedText === order.order_number ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Đặt lúc {formatDate(order.created_at)} · {subOrders.length} kiện hàng
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <StatusBadge
            status={order.status}
            paymentMethod={order.payment_method}
          />
          <StatusBadge
            status={order.payment_status}
            paymentMethod={order.payment_method}
          />
          {order.status === 'AWAITING_PAYMENT' &&
            order.payment_status === 'UNPAID' &&
            order.payment_method !== 'COD' && (
              <Button isLoading={paying} onClick={handlePay}>
                Thanh toán ngay
              </Button>
            )}
        </div>
      </div>

      {/* THANH TIẾN TRÌNH ĐƠN HÀNG (ORDER STEPPER) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6">
        {isCancelled ? (
          <div className="flex items-center gap-3 text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4">
            <XCircle className="w-6 h-6 shrink-0" />
            <div>
              <div className="font-bold text-sm">Đơn hàng đã bị hủy</div>
              <div className="text-xs text-rose-600 mt-0.5">
                Đơn hàng này đã ngừng xử lý. Nếu bạn đã thanh toán trực tuyến, khoản tiền sẽ được hoàn tự động.
              </div>
            </div>
          </div>
        ) : primaryStatus === 'REFUNDED' ||
          primaryStatus === 'PARTIALLY_REFUNDED' ? (
          <div className="flex items-center justify-between flex-wrap gap-3 text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-sm">
                  Đã hoàn tiền thành công ({formatVND(disputedSub?.total_amount || order.grand_total_amount)})
                </div>
                <div className="text-xs text-emerald-800 leading-relaxed">
                  Nền tảng Nexus Market đã khấu trừ khoản thanh toán từ tài khoản tạm giữ (Escrow) của Gian hàng và hoàn trực tiếp về tài khoản của bạn. Nếu có yêu cầu thu hồi hàng hoàn, đơn vị vận chuyển sẽ liên hệ lấy hàng theo mã vận đơn hoàn trả.
                </div>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100/70"
              onClick={() => setDisputeModalSub(disputedSub)}
            >
              Xem biên lai hoàn tiền
            </Button>
          </div>
        ) : disputedSub?.return_request?.status === 'APPROVED' ? (
          <div className="flex items-center justify-between flex-wrap gap-3 text-blue-900 bg-blue-50 border border-blue-200 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <Truck className="w-6 h-6 text-blue-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-sm">
                  Đã duyệt hoàn trả — Đang chờ đơn vị vận chuyển tới lấy hàng hoàn
                </div>
                <div className="text-xs text-blue-800 leading-relaxed">
                  Vui lòng đóng gói nguyên vẹn sản phẩm. Shipper{' '}
                  <b>{disputedSub.carrier || 'Giao Hàng Nhanh (GHN)'}</b> sẽ liên hệ thu hồi kiện hàng (Mã thu hồi:{' '}
                  <span className="font-mono font-bold">
                    RTN-{disputedSub.tracking_number || disputedSub.id}
                  </span>
                  ). Ngay sau khi Shop xác nhận đã nhận lại hàng hoàn, hệ thống sẽ hoàn{' '}
                  <b>{formatVND(disputedSub.total_amount)}</b> về tài khoản của bạn.
                </div>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="bg-white border-blue-300 text-blue-800 hover:bg-blue-100/70"
              onClick={() => setDisputeModalSub(disputedSub)}
            >
              Xem mã thu hồi
            </Button>
          </div>
        ) : isDisputed ? (
          <div className="flex items-center justify-between flex-wrap gap-3 text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-sm">
                  {disputedSub?.return_request
                    ? `Hồ sơ Trả hàng / Hoàn tiền #${disputedSub.return_request.id} — ${
                        disputedSub.return_request.status === 'REQUESTED'
                          ? 'Đang chờ Shop phản hồi'
                          : disputedSub.return_request.status === 'DISPUTED'
                          ? 'Shop phản đối — Admin đang đối soát 3 bên'
                          : disputedSub.return_request.status === 'APPROVED'
                          ? 'Shop đã đồng ý — Vui lòng gửi trả hàng'
                          : disputedSub.return_request.status === 'REFUNDED'
                          ? 'Đã chốt hoàn tiền thành công'
                          : 'Khiếu nại bị từ chối'
                      }`
                    : 'Đơn hàng đang trong quy trình Trả hàng / Khiếu nại'}
                </div>
                <div className="text-xs text-amber-800">
                  {disputedSub?.return_request?.resolution_note ? (
                    <>
                      <b>Phản hồi đối soát:</b>{' '}
                      {disputedSub.return_request.resolution_note}
                    </>
                  ) : (
                    'Gian hàng và Quản trị viên sàn đang kiểm tra bằng chứng đối soát cho yêu cầu của bạn.'
                  )}
                </div>
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              className="bg-white border-amber-300 text-amber-800 hover:bg-amber-100/70"
              onClick={() => setDisputeModalSub(disputedSub)}
            >
              Theo dõi khiếu nại
            </Button>
          </div>
        ) : (
          <div className="relative">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              {TRACKING_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const done = idx <= currentStep;
                const active = idx === currentStep;
                return (
                  <div
                    key={step.key}
                    className="flex flex-col items-center text-center relative"
                  >
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center border-2 transition ${
                        active
                          ? 'bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-600/20'
                          : done
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-600'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div
                      className={`text-xs font-bold mt-2.5 ${
                        active
                          ? 'text-blue-700'
                          : done
                          ? 'text-slate-800'
                          : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {idx === 0 && order.created_at
                        ? formatDate(order.created_at)
                        : active
                        ? 'Hiện tại'
                        : done
                        ? 'Hoàn tất'
                        : 'Chờ xử lý'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* BỐ CỤC 2 CỘT: TRÁI (KIỆN HÀNG & SẢN PHẨM) — PHẢI (ĐỊA CHỈ & THANH TOÁN) */}
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* CỘT TRÁI (8 CỘT): DANH SÁCH KIỆN HÀNG THEO SHOP */}
        <div className="lg:col-span-8 space-y-4">
          {subOrders.map((s) => (
            <div
              key={s.id}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden"
            >
              {/* Header Gian hàng */}
              <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Store className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {s.shop?.name || 'Gian hàng đối tác'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Kiện hàng: {s.sub_order_number}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <StatusBadge
                    status={s.status}
                    paymentMethod={order.payment_method}
                  />
                </div>
              </div>

              {/* Thông tin Vận chuyển (nếu đã bàn giao) */}
              {(s.carrier || s.tracking_number) && (
                <div className="px-5 py-2.5 bg-blue-50/50 border-b border-blue-100/70 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-700">
                    <Truck className="w-4 h-4 text-blue-600" />
                    <span>
                      Đơn vị vận chuyển: <b>{s.carrier || 'Tiêu chuẩn'}</b>
                    </span>
                  </div>
                  {s.tracking_number && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(s.tracking_number, 'mã vận đơn')
                      }
                      className="inline-flex items-center gap-1.5 font-mono font-bold text-blue-700 bg-white px-2.5 py-1 rounded-lg border border-blue-200 hover:bg-blue-50 transition"
                    >
                      <span>{s.tracking_number}</span>
                      <ClipboardCopy className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {/* Danh sách sản phẩm có ảnh thumbnail */}
              <div className="divide-y divide-slate-100 px-5">
                {s.items?.map((it) => {
                  const thumb = it.image_snapshot || it.image_url || it.image;
                  return (
                    <div
                      key={it.id}
                      className="py-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                          {thumb ? (
                            <img
                              src={getThumbUrl(thumb)}
                              alt={it.product_name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-300">
                              <Package className="w-6 h-6" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-slate-900 line-clamp-2">
                            {it.product_name}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
                            {it.sku && (
                              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[11px]">
                                SKU: {it.sku}
                              </span>
                            )}
                            <span>
                              Đơn giá:{' '}
                              <Money
                                amount={
                                  it.unit_price_amount ||
                                  Math.round(
                                    (it.line_net_amount || 0) /
                                      (it.quantity || 1)
                                  )
                                }
                              />
                            </span>
                            <span className="font-bold text-slate-700">
                              × {it.quantity}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-bold text-sm text-slate-900">
                          <Money amount={it.line_net_amount} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Footer kiện hàng: Tổng tiền kiện + Nút hành động */}
              <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500">
                  Tổng tiền kiện hàng:{' '}
                  <Money
                    amount={s.total_amount}
                    className="text-base font-extrabold text-blue-700 ml-1"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {s.status === 'DELIVERED' && (
                    <Button
                      size="sm"
                      isLoading={busyId === s.id}
                      onClick={() => confirmReceived(s.id)}
                    >
                      <PackageCheck className="w-4 h-4 mr-1.5" /> Đã nhận được hàng
                    </Button>
                  )}

                  {['COMPLETED', 'CANCELLED'].includes(s.status) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate('/')}
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Mua lại
                    </Button>
                  )}

                  {['AWAITING_PAYMENT', 'CONFIRMED', 'PROCESSING'].includes(
                    s.status
                  ) && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-rose-600 border-rose-200 hover:bg-rose-50"
                      isLoading={busyId === s.id}
                      onClick={() => cancelSub(s.id)}
                    >
                      <XCircle className="w-3.5 h-3.5 mr-1.5" /> Hủy đơn này
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* CỘT PHẢI (4 CỘT): ĐỊA CHỈ NHẬN HÀNG + TỔNG KẾT THANH TOÁN */}
        <div className="lg:col-span-4 space-y-4">
          {/* Thẻ Địa chỉ nhận hàng */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600" /> Địa chỉ nhận hàng
            </h2>
            <div className="text-xs space-y-1.5 pt-1 border-t border-slate-100">
              <div className="font-bold text-sm text-slate-900">
                {addr.recipient_name || 'Khách hàng'}
              </div>
              <div className="text-slate-600 font-medium">{addr.phone || '—'}</div>
              <div className="text-slate-500 leading-relaxed">
                {buildUniqueAddress(addr)}
              </div>
              {order.customer_note && (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200/70">
                  <b>Ghi chú:</b> {order.customer_note}
                </div>
              )}
            </div>
          </div>

          {/* Thẻ Phương thức thanh toán & Bảng kê chi phí */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3.5">
            <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-emerald-600" /> Chi tiết thanh toán
            </h2>

            <div className="text-xs bg-slate-50 p-3 rounded-xl border border-slate-100 flex items-center justify-between">
              <span className="text-slate-500">Hình thức:</span>
              <span className="font-bold text-slate-800">
                {order.payment_method === 'COD'
                  ? 'Thanh toán khi nhận hàng (COD)'
                  : order.payment_method || 'Trực tuyến'}
              </span>
            </div>

            <div className="space-y-2 text-xs pt-1 border-t border-slate-100">
              <div className="flex justify-between text-slate-600">
                <span>Tổng tiền hàng</span>
                <Money amount={itemsSubtotal || order.grand_total_amount} />
              </div>

              <div className="flex justify-between text-slate-600">
                <span>Phí vận chuyển</span>
                <Money amount={shippingTotal} />
              </div>

              {shopDiscountTotal > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Voucher từ Gian hàng</span>
                  <span>
                    -<Money amount={shopDiscountTotal} />
                  </span>
                </div>
              )}

              {platformDiscountTotal > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Ưu đãi từ Nexus Market</span>
                  <span>
                    -<Money amount={platformDiscountTotal} />
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-baseline justify-between">
                <span className="font-bold text-sm text-slate-900">
                  Tổng thanh toán
                </span>
                <Money
                  amount={order.grand_total_amount}
                  className="text-xl font-extrabold text-blue-700"
                />
              </div>
            </div>
          </div>

          {/* Nút hỗ trợ */}
          <Link
            to="/support"
            className="block w-full text-center py-2.5 px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
          >
            <ShoppingBag className="w-3.5 h-3.5 inline mr-1.5 -mt-0.5" />
            Cần hỗ trợ về đơn hàng này? Liên hệ CSKH
          </Link>
        </div>
      </div>
      {/* MODAL CHI TIẾT HỒ SƠ ĐỐI SOÁT & KHIẾU NẠI */}
      {disputeModalSub && (() => {
        const rr = disputeModalSub.return_request;
        const effectiveStatus =
          rr?.status ||
          (['REFUNDED', 'PARTIALLY_REFUNDED'].includes(disputeModalSub.status)
            ? 'REFUNDED'
            : 'DISPUTED');

        const statusMap = {
          REQUESTED: {
            label: 'Đang chờ Shop phản hồi',
            step: 1,
            desc: 'Yêu cầu của bạn đã được gửi tới Gian hàng. Shop có 48h để xác nhận hoặc gửi bằng chứng đối soát.',
          },
          DISPUTED: {
            label: 'Admin đang phân xử 3 bên',
            step: 2,
            desc: 'Shop đã gửi phản hồi đối soát. Quản trị viên Nexus Market đang kiểm tra bằng chứng của Khách hàng — Đơn vị vận chuyển — Gian hàng.',
          },
          APPROVED: {
            label: 'Chấp nhận hoàn trả',
            step: 2,
            desc: 'Yêu cầu hoàn trả đã được duyệt. Vui lòng đóng gói và gửi trả hàng theo hướng dẫn.',
          },
          REFUNDED: {
            label: 'Đã hoàn tiền thành công',
            step: 3,
            desc: 'Nền tảng Nexus Market đã khấu trừ tiền từ tài khoản tạm giữ (Escrow) của Gian hàng và hoàn trực tiếp về tài khoản của bạn.',
          },
          REJECTED: {
            label: 'Từ chối khiếu nại',
            step: 3,
            desc: 'Khiếu nại không đủ cơ sở chấp nhận sau khi đối soát bằng chứng.',
          },
        };
        const info = statusMap[effectiveStatus] || {
          label: 'Đang đối soát',
          step: 1,
          desc: 'Hệ thống đang cập nhật chi tiết hồ sơ khiếu nại cho kiện hàng này.',
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Hồ sơ Đối soát & Khiếu nại {rr ? `#${rr.id}` : ''}
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    Kiện hàng: {disputeModalSub.sub_order_number}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDisputeModalSub(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto text-sm">
                {/* Tiến trình đối soát 3 bước */}
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
                      Trạng thái hiện tại
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-600 text-white">
                      {info.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {info.desc}
                  </p>
                </div>

                {/* Thông tin chi tiết yêu cầu */}
                <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Gian hàng liên quan:</span>
                    <b className="text-slate-900">
                      {disputeModalSub.shop?.name || 'Gian hàng'}
                    </b>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Số tiền hoàn dự kiến:</span>
                    <b className="text-rose-600 text-sm">
                      <Money
                        amount={
                          rr?.refund_amount ?? disputeModalSub.total_amount
                        }
                      />
                    </b>
                  </div>
                  {rr?.reason_type && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Lý do khiếu nại:</span>
                      <b className="text-slate-800">{rr.reason_type}</b>
                    </div>
                  )}
                  {rr?.created_at && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Thời gian gửi:</span>
                      <span className="text-slate-700">
                        {formatDate(rr.created_at)}
                      </span>
                    </div>
                  )}
                  {rr?.description && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="text-slate-500 mb-1">
                        Mô tả tình trạng từ Khách hàng:
                      </div>
                      <div className="text-slate-800 bg-white p-2.5 rounded-lg border border-slate-200/70">
                        {rr.description}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bằng chứng hình ảnh */}
                {Array.isArray(rr?.evidence_urls) &&
                  rr.evidence_urls.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-700">
                        Bằng chứng hình ảnh đã nộp ({rr.evidence_urls.length})
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        {rr.evidence_urls.map((url, idx) => (
                          <a
                            key={idx}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="block w-20 h-20 rounded-xl border border-slate-200 overflow-hidden hover:ring-2 hover:ring-blue-500"
                          >
                            <img
                              src={url}
                              alt={`Bằng chứng ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Phản hồi / Phán quyết từ Shop hoặc Admin */}
                {rr?.resolution_note && (
                  <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 text-xs space-y-1">
                    <div className="font-bold text-blue-800">
                      Ghi chú đối soát & Phán quyết xử lý:
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {rr.resolution_note}
                    </p>
                  </div>
                )}
              </div>

              <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
                <Link to="/support">
                  <Button size="sm" variant="outline">
                    Liên hệ Hỗ trợ Sàn
                  </Button>
                </Link>
                <Button size="sm" onClick={() => setDisputeModalSub(null)}>
                  Đóng
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}