import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Package,
  RotateCcw,
  Search,
  ShieldCheck,
  Store,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { ordersApi } from '../api/orders';
import { uploadFile } from '../api/client';
import { useToast } from '../context/ToastContext';
import { formatDate, formatVND } from '../utils/format';
import { Skeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import AccountSidebar from '../components/AccountSidebar';

const CUSTOMER_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'AWAITING_PAYMENT', label: 'Chờ xác nhận' },
  { key: 'PROCESSING', label: 'Đang chuẩn bị' },
  { key: 'SHIPPED', label: 'Đang giao' },
  { key: 'DELIVERED', label: 'Đã giao' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
  { key: 'CANCELLED', label: 'Đã hủy / Hoàn trả' },
];

const STATUS_META = {
  AWAITING_PAYMENT: {
    upperText: 'CHỜ SHOP XÁC NHẬN',
    upperTextOnline: 'CHỜ THANH TOÁN',
    color: 'text-amber-600',
    shipHint: 'Đơn hàng đã được đặt, đang chờ xác nhận',
    footerNote: 'Bạn có thể hủy đơn miễn phí trước khi Shop xác nhận đóng gói.',
  },
  CONFIRMED: {
    upperText: 'ĐÃ XÁC NHẬN',
    color: 'text-blue-600',
    shipHint: 'Shop đã tiếp nhận đơn hàng của bạn',
    footerNote: 'Người bán đang chuẩn bị hàng để bàn giao cho đơn vị vận chuyển.',
  },
  PROCESSING: {
    upperText: 'ĐANG ĐÓNG GÓI',
    color: 'text-indigo-600',
    shipHint: 'Kiện hàng đang được đóng gói tại kho Shop',
    footerNote: 'Đơn hàng sắp được bàn giao cho đơn vị vận chuyển.',
  },
  SHIPPED: {
    upperText: 'ĐANG GIAO HÀNG',
    color: 'text-purple-600',
    shipHint: 'Đơn hàng đang trên đường giao đến bạn',
    footerNote: 'Vui lòng chú ý điện thoại để nhận hàng từ nhân viên giao hàng.',
  },
  DELIVERED: {
    upperText: 'GIAO HÀNG THÀNH CÔNG',
    color: 'text-emerald-600',
    shipHint: 'Giao hàng thành công',
    footerNote:
      'Nếu sản phẩm có vấn đề, bạn có thể gửi yêu cầu Trả hàng / Hoàn tiền trong vòng 7 ngày.',
  },
  COMPLETED: {
    upperText: 'HOÀN THÀNH',
    color: 'text-emerald-600',
    shipHint: 'Giao hàng thành công',
    footerNote: 'Cảm ơn bạn đã mua sắm tại Nexus Market!',
  },
  CANCELLED: {
    upperText: 'ĐÃ HỦY',
    color: 'text-gray-500',
    shipHint: 'Đơn hàng đã bị hủy',
    footerNote: 'Đơn hàng đã được hủy theo yêu cầu.',
  },
  RETURN_REQUESTED: {
    upperText: 'ĐANG KHIẾU NẠI',
    color: 'text-orange-600',
    shipHint: 'Đang chờ Shop / Admin xử lý hoàn tiền',
    footerNote: 'Yêu cầu trả hàng / hoàn tiền của bạn đang được xem xét.',
  },
  RETURNED: {
    upperText: 'ĐÃ TRẢ HÀNG',
    color: 'text-orange-600',
    shipHint: 'Đã hoàn trả hàng về Shop',
    footerNote: 'Kiện hàng đã được hoàn trả thành công.',
  },
  REFUNDED: {
    upperText: 'ĐÃ HOÀN TIỀN',
    color: 'text-rose-600',
    shipHint: 'Đã hoàn tiền thành công',
    footerNote: 'Tiền hoàn đã được xử lý về phương thức thanh toán ban đầu.',
  },
  PARTIALLY_REFUNDED: {
    upperText: 'HOÀN TIỀN MỘT PHẦN',
    color: 'text-rose-600',
    shipHint: 'Đã hoàn tiền một phần đơn hàng',
    footerNote: 'Khoản tiền hoàn một phần đã được xử lý.',
  },
};

function matchSubTab(subStatus, tabKey) {
  if (tabKey === 'ALL') return true;
  if (tabKey === 'PROCESSING') {
    return ['CONFIRMED', 'PROCESSING'].includes(subStatus);
  }
  if (tabKey === 'CANCELLED') {
    return [
      'CANCELLED',
      'RETURN_REQUESTED',
      'RETURNED',
      'REFUNDED',
      'PARTIALLY_REFUNDED',
    ].includes(subStatus);
  }
  return subStatus === tabKey;
}

export default function CustomerOrdersPage() {
  const toast = useToast();

  const [orders, setOrders] = useState([]);
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState(null);

  const [returnModal, setReturnModal] = useState({
    open: false,
    sub: null,
    item_ids: [],
    reason_type: 'DEFECTIVE',
    description: '',
    evidence_urls: [],
  });
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const loadOrders = useCallback(() => {
    setLoading(true);
    ordersApi
      .list({ limit: 50 })
      .then((res) => setOrders(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const flattenedSubOrders = useMemo(() => {
    const list = [];
    for (const order of orders) {
      for (const sub of order.sub_orders || []) {
        list.push({
          ...sub,
          parent_id: order.id,
          parent_order_number: order.order_number,
          parent_status: order.status,
          payment_status: order.payment_status,
          payment_method: order.payment_method,
          grand_total_amount: order.grand_total_amount,
          created_at: order.created_at,
        });
      }
    }
    return list;
  }, [orders]);

  const tabCounts = useMemo(() => {
    const counts = { ALL: flattenedSubOrders.length };
    for (const tab of CUSTOMER_TABS) {
      if (tab.key === 'ALL') continue;
      counts[tab.key] = flattenedSubOrders.filter((s) =>
        matchSubTab(s.status, tab.key)
      ).length;
    }
    return counts;
  }, [flattenedSubOrders]);

  const visibleItems = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase();
    return flattenedSubOrders.filter((sub) => {
      if (!matchSubTab(sub.status, activeTab)) return false;
      if (!kw) return true;

      return (
        (sub.sub_order_number || '').toLowerCase().includes(kw) ||
        (sub.parent_order_number || '').toLowerCase().includes(kw) ||
        (sub.tracking_number || '').toLowerCase().includes(kw) ||
        (sub.shop?.name || '').toLowerCase().includes(kw) ||
        (sub.items_preview || []).some((it) =>
          (it.product_name || '').toLowerCase().includes(kw)
        )
      );
    });
  }, [flattenedSubOrders, activeTab, searchQuery]);

  const handlePay = async (parentId) => {
    setPayingId(parentId);
    try {
      await ordersApi.pay(parentId);
      toast.success('Thanh toán thành công! Tiền đã vào hệ thống Escrow.');
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPayingId(null);
    }
  };

  const handleCancel = async (parentId, subId) => {
    if (
      !window.confirm(
        'Bạn có chắc muốn hủy đơn hàng này? Nếu đã thanh toán, hệ thống sẽ tự động hoàn tiền.'
      )
    )
      return;
    try {
      await ordersApi.cancelSub(parentId, subId, 'Khách đổi ý');
      toast.success('Đã hủy đơn hàng thành công.');
      loadOrders();
    } catch (err) {
      toast.error(`Lỗi: ${err.message}`);
    }
  };

  const [confirmCompleteSub, setConfirmCompleteSub] = useState(null);
  const [completingSub, setCompletingSub] = useState(false);

  const handleConfirmComplete = async () => {
    if (!confirmCompleteSub) return;
    setCompletingSub(true);
    try {
      await ordersApi.completeSub(confirmCompleteSub.id);
      toast.success('Đã xác nhận nhận hàng! Đơn hàng chuyển sang Hoàn thành.');
      setConfirmCompleteSub(null);
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Không thể xác nhận nhận hàng.');
    } finally {
      setCompletingSub(false);
    }
  };

  const handleCopyCode = (code, label = 'mã') => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    toast.success(`Đã sao chép ${label}: ${code}`);
  };

  const openReturnModal = (sub) => {
    const allIds = (sub.items_preview || [])
      .map((it) => it.id)
      .filter(Boolean);
    setReturnModal({
      open: true,
      sub,
      item_ids: allIds,
      reason_type: 'DEFECTIVE',
      description: '',
      evidence_urls: [],
    });
  };

  const toggleReturnItem = (itemId) => {
    setReturnModal((prev) => {
      const exists = prev.item_ids.includes(itemId);
      const nextIds = exists
        ? prev.item_ids.filter((id) => id !== itemId)
        : [...prev.item_ids, itemId];
      return { ...prev, item_ids: nextIds };
    });
  };

  const estimatedRefund = useMemo(() => {
    const sub = returnModal.sub;
    if (!sub) return 0;
    const allItems = sub.items_preview || [];
    if (!allItems.length) return sub.total_amount;

    const chosen = allItems.filter((it) => returnModal.item_ids.includes(it.id));
    if (!chosen.length) return 0;

    const isFull = chosen.length === allItems.length;
    if (isFull && returnModal.reason_type !== 'CHANGE_OF_MIND') {
      return sub.total_amount;
    }
    return chosen.reduce(
      (sum, it) =>
        sum + (it.line_net_amount ?? (it.unit_price_amount || 0) * it.quantity),
      0
    );
  }, [returnModal]);

  const handleUploadEvidence = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadFile(file);
      const url = res.data?.url || res.url;
      if (url) {
        setReturnModal((prev) => ({
          ...prev,
          evidence_urls: [...prev.evidence_urls, url],
        }));
        toast.success('Đã tải ảnh bằng chứng lên!');
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!returnModal.sub) return;
    if (
      (returnModal.sub.items_preview || []).some((it) => it.id) &&
      returnModal.item_ids.length === 0
    ) {
      toast.error('Vui lòng chọn ít nhất 1 sản phẩm muốn trả hàng / hoàn tiền.');
      return;
    }

    setSubmittingReturn(true);
    try {
      await ordersApi.requestReturn(returnModal.sub.id, {
        item_ids: returnModal.item_ids,
        reason_type: returnModal.reason_type,
        description: returnModal.description,
        evidence_urls: returnModal.evidence_urls,
      });
      toast.success('Đã gửi yêu cầu Trả hàng / Hoàn tiền!');
      setReturnModal({
        open: false,
        sub: null,
        item_ids: [],
        reason_type: 'DEFECTIVE',
        description: '',
        evidence_urls: [],
      });
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmittingReturn(false);
    }
  };

  return (
    <div className="flex flex-col md:flex-row gap-6 items-start">
      <AccountSidebar />

      <div className="flex-1 min-w-0 w-full space-y-4">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="grid grid-cols-7 border-b border-gray-100">
            {CUSTOMER_TABS.map((tab) => {
              const active = activeTab === tab.key;
              const count = tabCounts[tab.key] || 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-1.5 py-3.5 text-xs font-medium border-b-2 transition whitespace-nowrap text-center ${
                    active
                      ? 'border-brand-600 text-brand-600 font-semibold bg-brand-50/30'
                      : 'border-transparent text-gray-600 hover:text-brand-600 hover:bg-gray-50/60'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.key !== 'ALL' && count > 0 && (
                    <span
                      className={`ml-1 text-[11px] ${
                        active ? 'text-brand-600 font-bold' : 'text-brand-500'
                      }`}
                    >
                      ({count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-4 top-3.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Bạn có thể tìm kiếm theo tên Shop, ID đơn hàng, mã vận đơn hoặc Tên Sản phẩm"
            className="w-full pl-11 pr-10 py-2.5 bg-gray-200/70 hover:bg-gray-200/90 focus:bg-white rounded-xl text-sm text-gray-800 placeholder:text-gray-500 border border-transparent focus:border-brand-500 focus:outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-3 text-gray-400 hover:text-gray-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-4">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-56 w-full rounded-2xl" />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="bg-white rounded-2xl py-20 px-6 text-center shadow-sm border border-gray-100">
            <Package className="w-16 h-16 text-gray-300 mx-auto mb-3" />
            <h2 className="text-lg font-bold text-gray-800">
              Chưa có đơn hàng nào
            </h2>
            <p className="text-sm text-gray-500 mt-1 mb-6">
              {searchQuery || activeTab !== 'ALL'
                ? 'Không tìm thấy đơn hàng phù hợp với bộ lọc hiện tại.'
                : 'Hãy khám phá hàng ngàn sản phẩm hấp dẫn trên Nexus Market ngay hôm nay.'}
            </p>
            {searchQuery || activeTab !== 'ALL' ? (
              <Button
                variant="outline"
                onClick={() => {
                  setActiveTab('ALL');
                  setSearchQuery('');
                }}
              >
                Xem tất cả đơn hàng
              </Button>
            ) : (
              <Link to="/">
                <Button>Mua sắm ngay</Button>
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleItems.map((sub) => {
              const meta =
                STATUS_META[sub.status] || STATUS_META.AWAITING_PAYMENT;
              const isCod = sub.payment_method === 'COD';
              const isOnlineUnpaid =
                sub.status === 'AWAITING_PAYMENT' &&
                sub.payment_status === 'UNPAID' &&
                !isCod;

              const upperStatusText = isOnlineUnpaid
                ? meta.upperTextOnline
                : meta.upperText;

              const firstProductName = sub.items_preview?.[0]?.product_name;
              const canBuyAgain = [
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
].includes(sub.status);

              return (
                <div
                  key={sub.id}
                  className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden hover:border-gray-200 transition"
                >
                  {/* 1. HEADER THẺ ĐƠN */}
                  <div className="px-5 py-3.5 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="bg-brand-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                        Shop
                      </span>
                      <Link
                        to={`/shops/${sub.shop?.id}`}
                        className="font-bold text-gray-900 text-sm hover:text-brand-600 transition"
                      >
                        {sub.shop?.name}
                      </Link>
                      <Link
                        to={`/shops/${sub.shop?.id}`}
                        className="inline-flex items-center gap-1 text-xs text-gray-600 hover:text-brand-600 border border-gray-200 hover:border-brand-300 px-2 py-0.5 rounded-md transition"
                      >
                        <Store className="w-3 h-3" /> Xem Shop
                      </Link>
                      <span className="hidden sm:inline text-gray-300">|</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyCode(sub.sub_order_number, 'mã đơn hàng')
                        }
                        title="Bấm để sao chép mã đơn"
                        className="hidden sm:inline-flex items-center gap-1 text-xs font-mono text-gray-400 hover:text-gray-700"
                      >
                        <span>{sub.sub_order_number}</span>
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-xs">
                      {sub.tracking_number ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyCode(sub.tracking_number, 'mã vận đơn')
                          }
                          title="Bấm để sao chép mã vận đơn"
                          className="inline-flex items-center gap-1 text-emerald-600 hover:text-emerald-700 font-medium"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>
                            {sub.carrier ? `${sub.carrier} · ` : ''}
                            {sub.tracking_number}
                          </span>
                          <Copy className="w-3 h-3 opacity-70" />
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                          <Truck className="w-3.5 h-3.5" />
                          <span>{meta.shipHint}</span>
                        </span>
                      )}

                      <span className="text-gray-300">|</span>
                      <span
                        className={`font-bold uppercase tracking-wide ${meta.color}`}
                      >
                        {upperStatusText}
                      </span>
                    </div>
                  </div>

                  {/* 2. DANH SÁCH SẢN PHẨM */}
                  <Link
                    to={`/orders/${sub.parent_id}`}
                    className="block px-5 divide-y divide-gray-100 hover:bg-gray-50/40 transition"
                  >
                    {sub.items_preview?.map((item, idx) => (
                      <div
                        key={idx}
                        className="py-4 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <img
                            src={item.image_url || 'https://placehold.co/80'}
                            alt={item.product_name}
                            className="w-20 h-20 rounded-xl border border-gray-200 object-cover shrink-0 bg-gray-50"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="text-sm font-medium text-gray-900 line-clamp-2 leading-snug">
                              {item.product_name}
                            </div>
                            {item.sku && (
                              <div className="text-xs text-gray-400 font-mono">
                                Phân loại / SKU: {item.sku}
                              </div>
                            )}
                            <div className="text-xs text-gray-600 font-medium">
                              x{item.quantity}
                            </div>
                          </div>
                        </div>

                        {item.unit_price_amount != null && (
                          <div className="text-sm font-medium text-gray-700 whitespace-nowrap shrink-0">
                            {formatVND(item.unit_price_amount)}
                          </div>
                        )}
                      </div>
                    ))}
                  </Link>

                  {/* BANNER TIẾN TRÌNH / PHÁN QUYẾT KHIẾU NẠI */}
                  {sub.return_request && (
                    <div className="mx-5 mb-3 p-3.5 rounded-xl bg-orange-50/70 border border-orange-200/80 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-orange-800">
                          Hồ sơ Trả hàng / Hoàn tiền #{sub.return_request.id} —{' '}
                          {sub.return_request.status === 'REQUESTED'
                            ? 'Đang chờ Shop phản hồi'
                            : sub.return_request.status === 'DISPUTED'
                            ? 'Shop phản đối — Admin đang đối soát 3 bên'
                            : sub.return_request.status === 'APPROVED'
                            ? 'Shop đã đồng ý — Vui lòng gửi trả hàng về Shop'
                            : sub.return_request.status === 'REFUNDED'
                            ? 'Đã chốt hoàn tiền thành công'
                            : 'Khiếu nại bị từ chối'}
                        </span>
                        <span className="font-bold text-rose-600">
                          Số tiền hoàn:{' '}
                          {formatVND(sub.return_request.refund_amount || 0)}
                        </span>
                      </div>
                      {sub.return_request.resolution_note && (
                        <div className="text-gray-700">
                          <b>Phản hồi xử lý:</b>{' '}
                          {sub.return_request.resolution_note}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. FOOTER TỔNG TIỀN & CÁC NÚT HÀNH ĐỘNG */}
                  <div className="px-5 py-4 bg-slate-50/70 border-t border-gray-100 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Đặt lúc {formatDate(sub.created_at)}</span>
                        <span>•</span>
                        <span className="font-medium text-gray-700">
                          {isCod
                            ? 'Thanh toán khi nhận hàng (COD)'
                            : sub.payment_status === 'PAID'
                            ? `Đã thanh toán (${sub.payment_method})`
                            : `Chờ thanh toán (${sub.payment_method})`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 ml-auto">
                        <ShieldCheck className="w-4 h-4 text-brand-600" />
                        <span className="text-sm text-gray-600">Thành tiền:</span>
                        <span className="text-xl font-bold text-brand-600">
                          {formatVND(sub.total_amount)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <p className="text-xs text-gray-500 max-w-md">
                        {meta.footerNote}
                      </p>

                      <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                        {isOnlineUnpaid && (
                          <Button
                            size="sm"
                            isLoading={payingId === sub.parent_id}
                            onClick={() => handlePay(sub.parent_id)}
                          >
                            Thanh toán ngay
                          </Button>
                        )}

                        {sub.status === 'DELIVERED' && (
  <Button
    size="sm"
    onClick={() => setConfirmCompleteSub(sub)}
  >
    <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
    Đã Nhận Được Hàng
  </Button>
)}

{canBuyAgain && firstProductName && (
  <Link
    to={`/?q=${encodeURIComponent(firstProductName)}`}
  >
    <Button size="sm">
      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
      Mua Lại
    </Button>
  </Link>
)}

                        {sub.can_return && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openReturnModal(sub)}
                          >
                            Yêu Cầu Trả Hàng / Hoàn Tiền
                          </Button>
                        )}

                        {sub.can_cancel && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => handleCancel(sub.parent_id, sub.id)}
                          >
                            Hủy Đơn Hàng
                          </Button>
                        )}

                        <Link to={`/orders/${sub.parent_id}`}>
                          <Button variant="outline" size="sm">
                            <span>Xem Chi Tiết</span>
                            <ExternalLink className="w-3.5 h-3.5 ml-1.5 opacity-60" />
                          </Button>
                        </Link>

                        <Link to="/support">
                          <Button variant="outline" size="sm">
                            <HelpCircle className="w-3.5 h-3.5 mr-1.5 opacity-70" />
                            Hỗ Trợ
                          </Button>
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

        {/* Popup Xác nhận Đã Nhận Được Hàng */}
      {confirmCompleteSub && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-lg text-slate-900">
                    Xác nhận đã nhận được hàng?
                  </h3>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                    {confirmCompleteSub.sub_order_number}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={completingSub}
                onClick={() => setConfirmCompleteSub(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Gian hàng:</span>
                <span className="font-bold text-slate-900">
                  {confirmCompleteSub.shop?.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Sản phẩm:</span>
                <span className="font-medium text-slate-800 text-right line-clamp-1 max-w-[220px]">
                  {confirmCompleteSub.items_preview?.[0]?.product_name}
                  {(confirmCompleteSub.items_preview?.length || 0) > 1
                    ? ` (+${confirmCompleteSub.items_preview.length - 1} SP)`
                    : ''}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200/70">
                <span className="text-slate-500">Giá trị đơn hàng:</span>
                <span className="font-extrabold text-brand-600 text-sm">
                  {formatVND(confirmCompleteSub.total_amount)}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900 leading-relaxed">
              Sau khi xác nhận, đơn hàng sẽ chuyển sang trạng thái <b>Hoàn thành</b> và tiền đơn hàng sẽ được giải ngân cho Shop. Nếu sản phẩm có lỗi, vui lòng chọn <b>Yêu Cầu Trả Hàng / Hoàn Tiền</b> thay vì xác nhận.
            </div>

            <div className="flex justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                disabled={completingSub}
                onClick={() => setConfirmCompleteSub(null)}
              >
                Chưa, để sau
              </Button>
              <Button
                type="button"
                isLoading={completingSub}
                onClick={handleConfirmComplete}
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                Xác nhận đã nhận hàng
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Yêu cầu Trả hàng / Hoàn tiền */}
      {returnModal.open && returnModal.sub && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReturn}
            className="bg-white rounded-2xl p-6 w-full max-w-lg space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold text-gray-900">
                Yêu cầu Trả hàng / Hoàn tiền
              </h3>
              <button
                type="button"
                onClick={() =>
                  setReturnModal({
                    open: false,
                    sub: null,
                    item_ids: [],
                    reason_type: 'DEFECTIVE',
                    description: '',
                    evidence_urls: [],
                  })
                }
              >
                <X className="w-5 h-5 text-gray-400" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="label">Chọn sản phẩm gặp sự cố</label>
              <div className="border rounded-xl divide-y max-h-40 overflow-y-auto">
                {(returnModal.sub.items_preview || []).map((it, idx) => {
                  const hasId = Boolean(it.id);
                  const checked = !hasId || returnModal.item_ids.includes(it.id);
                  return (
                    <label
                      key={it.id || idx}
                      className="p-2.5 flex items-center gap-3 cursor-pointer hover:bg-gray-50 text-xs"
                    >
                      {hasId && (
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleReturnItem(it.id)}
                          className="w-4 h-4 rounded text-brand-600"
                        />
                      )}
                      <img
                        src={it.image_url || 'https://placehold.co/50'}
                        alt={it.product_name}
                        className="w-10 h-10 rounded border object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-gray-900 line-clamp-1">
                          {it.product_name}
                        </div>
                        <div className="text-gray-400">x{it.quantity}</div>
                      </div>
                      <div className="font-semibold text-gray-700">
                        {formatVND(
                          it.line_net_amount ??
                            (it.unit_price_amount || 0) * it.quantity
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="label">Lý do khiếu nại</label>
              <select
                className="input"
                value={returnModal.reason_type}
                onChange={(e) =>
                  setReturnModal({
                    ...returnModal,
                    reason_type: e.target.value,
                  })
                }
              >
                <option value="DEFECTIVE">Sản phẩm bị lỗi / hư hỏng</option>
                <option value="WRONG_ITEM">
                  Shop giao sai sản phẩm / màu / size
                </option>
                <option value="NOT_AS_DESCRIBED">Không đúng mô tả</option>
                <option value="CHANGE_OF_MIND">Đổi ý không muốn mua nữa</option>
              </select>
            </div>

            <div>
              <label className="label">Mô tả chi tiết tình trạng</label>
              <textarea
                required
                rows={3}
                className="input"
                placeholder="Ghi rõ lỗi sản phẩm để Shop và Admin đối soát..."
                value={returnModal.description}
                onChange={(e) =>
                  setReturnModal({
                    ...returnModal,
                    description: e.target.value,
                  })
                }
              />
            </div>

            <div>
              <label className="label">Hình ảnh bằng chứng</label>
              <div className="flex gap-2 flex-wrap items-center">
                {returnModal.evidence_urls.map((u, i) => (
                  <img
                    key={i}
                    src={u}
                    alt="evidence"
                    className="w-16 h-16 rounded-lg border object-cover"
                  />
                ))}
                <label className="w-16 h-16 rounded-lg border-2 border-dashed flex flex-col items-center justify-center text-gray-400 hover:text-brand-600 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span className="text-[10px]">Tải ảnh</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleUploadEvidence}
                  />
                </label>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-100 flex justify-between items-center text-sm">
              <span className="text-gray-700 font-medium">
                Số tiền hoàn lại dự kiến:
              </span>
              <span className="text-lg font-bold text-rose-600">
                {formatVND(estimatedRefund)}
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setReturnModal({
                    open: false,
                    sub: null,
                    item_ids: [],
                    reason_type: 'DEFECTIVE',
                    description: '',
                    evidence_urls: [],
                  })
                }
              >
                Hủy
              </Button>
              <Button type="submit" isLoading={submittingReturn}>
                Gửi khiếu nại
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}