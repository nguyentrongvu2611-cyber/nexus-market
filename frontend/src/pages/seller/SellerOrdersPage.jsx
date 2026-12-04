import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  LayoutGrid,
  List,
  MapPin,
  MoreHorizontal,
  Package,
  PackageCheck,
  Printer,
  RefreshCw,
  Search,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import StatusBadge from '../../components/StatusBadge';
import { formatVND, getThumbUrl } from '../../utils/format';

const ORDER_TABS = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'COD_CONFIRM', label: 'Chờ xác nhận' },
  { key: 'AWAITING_PAYMENT', label: 'Chờ thanh toán' },
  { key: 'CONFIRMED', label: 'Đã xác nhận' },
  { key: 'PROCESSING', label: 'Đang đóng gói' },
  { key: 'SHIPPED', label: 'Đang giao' },
  { key: 'DELIVERED', label: 'Đã giao' },
  { key: 'COMPLETED', label: 'Hoàn thành' },
  { key: 'CANCELLED', label: 'Đã hủy' },
  { key: 'REFUNDED', label: 'Đã hoàn tiền' },
];

const CARRIERS = [
  'Giao Hàng Nhanh (GHN)',
  'Giao Hàng Tiết Kiệm (GHTK)',
  'Viettel Post',
  'J&T Express',
  'SPX Express',
];

const CANCEL_REASONS = [
  { code: 'OUT_OF_STOCK', label: 'Hết hàng trong kho' },
  { code: 'BUYER_REQUEST', label: 'Người mua yêu cầu hủy' },
  { code: 'UNREACHABLE_BUYER', label: 'Không liên hệ được người mua' },
  { code: 'OTHER', label: 'Lý do khác' },
];

const NON_SELECTABLE_STATUSES = [
  'CANCELLED',
  'DELIVERED',
  'COMPLETED',
  'RETURNED',
  'REFUNDED',
];


function parseAddress(addr) {
  if (!addr) return { name: 'Khách hàng', phone: '—', full: '—' };
  if (typeof addr === 'string') {
    return { name: 'Khách hàng', phone: '—', full: addr };
  }
  const name = addr.recipient_name || addr.full_name || addr.name || 'Khách hàng';
  const phone = addr.phone || addr.recipient_phone || '—';
  const rawParts = [
    addr.address_line || addr.street_address || addr.street || addr.detail,
    addr.ward,
    addr.district,
    addr.province || addr.city,
  ]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);

  // Loại bỏ các thành phần địa chỉ bị lặp trùng nhau (case-insensitive)
  const seen = new Set();
  const uniqueParts = [];
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueParts.push(part);
    }
  }

  return { name, phone, full: uniqueParts.join(', ') || '—' };
}

function matchTab(order, tabKey) {
  if (tabKey === 'ALL') return true;
  if (tabKey === 'COD_CONFIRM') {
    return order.status === 'AWAITING_PAYMENT' && order.payment_method === 'COD';
  }
  if (tabKey === 'AWAITING_PAYMENT') {
    return order.status === 'AWAITING_PAYMENT' && order.payment_method !== 'COD';
  }
  if (tabKey === 'SHIPPED') {
    return ['SHIPPED', 'SHIPPING'].includes(order.status);
  }
  return order.status === tabKey;
}

function buildSingleLabelHtml(order, isLast) {
  const addr = parseAddress(order.shipping_address);
  const scanCode = order.tracking_number || order.sub_order_number;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=4&data=${encodeURIComponent(
    scanCode
  )}`;

  const itemsHtml = (order.items || [])
    .map(
      (it, idx) => `
        <tr>
          <td style="padding:5px 4px; border-bottom:1px dashed #d1d5db;">
            ${idx + 1}. ${it.product_name_snapshot}
            <div style="font-size:10px; color:#6b7280;">SKU: ${it.sku_snapshot || '—'}</div>
          </td>
          <td style="padding:5px 4px; border-bottom:1px dashed #d1d5db; text-align:center; font-weight:bold;">
            x${it.quantity}
          </td>
        </tr>`
    )
    .join('');

  const codAmount =
    order.payment_method === 'COD' ? formatVND(order.total_amount || 0) : '0 đ';

  return `
    <div class="label-box" style="${isLast ? '' : 'page-break-after: always; margin-bottom: 16px;'}">
      <div class="header">
        <div class="brand">NEXUS MARKET</div>
        <div class="carrier-badge">${order.carrier || 'VẬN CHUYỂN CHUẨN'}</div>
      </div>

      <div class="qr-section">
        <img src="${qrUrl}" alt="QR" />
        <div class="code-info">
          <div class="section-title">Mã vận đơn đối chiếu</div>
          <div class="tracking">${scanCode}</div>
          <div>Mã đơn: <b>${order.sub_order_number}</b></div>
          <div>Ngày đặt: ${
            order.created_at
              ? new Date(order.created_at).toLocaleDateString('vi-VN')
              : '—'
          }</div>
        </div>
      </div>

      <div class="receiver">
        <div class="section-title">Thông tin người nhận</div>
        <div style="font-size:13px; font-weight:bold;">
          ${addr.name} — ${addr.phone}
        </div>
        <div style="margin-top:2px;">${addr.full}</div>
        ${
          order.customer_note
            ? `<div style="margin-top:4px; font-size:11px; font-style:italic;">Ghi chú: ${order.customer_note}</div>`
            : ''
        }
      </div>

      <div class="items">
        <div class="section-title">Nội dung hàng hóa (${(order.items || []).length} sản phẩm)</div>
        <table>
          <tbody>${itemsHtml}</tbody>
        </table>
      </div>

      <div class="footer">
        <div class="cod-box">
          <div class="section-title">Tiền thu người nhận</div>
          <div class="cod-amount">${codAmount}</div>
          <div style="font-size:10px; color:#4b5563;">
            ${order.payment_method === 'COD' ? 'Thu hộ tiền mặt (COD)' : 'Đã thanh toán online'}
          </div>
        </div>
        <div class="sign-box">Chữ ký người nhận</div>
      </div>
    </div>
  `;
}

export default function SellerOrdersPage() {
  const toast = useToast();

  const [allOrders, setAllOrders] = useState([]);
  const [statusTab, setStatusTab] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  const [viewMode, setViewMode] = useState('TABLE'); // 'TABLE' | 'CARD'
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [initialLoading, setInitialLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Modals
  const [detailOrder, setDetailOrder] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [shipTargets, setShipTargets] = useState([]);
  const [carrier, setCarrier] = useState(CARRIERS[0]);
  const [trackingNumber, setTrackingNumber] = useState('');
  const [cancelTargets, setCancelTargets] = useState([]);
  const [cancelCode, setCancelCode] = useState(CANCEL_REASONS[0].code);
  const [cancelReason, setCancelReason] = useState('');

  // Đóng dropdown menu khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadOrders = useCallback(async () => {
    setFetching(true);
    try {
      const res = await sellerApi.listSubOrders({ limit: 50 });
      const list = Array.isArray(res.data) ? res.data : [];
      setAllOrders(list);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err.message || 'Không thể tải danh sách đơn hàng.');
    } finally {
      setInitialLoading(false);
      setFetching(false);
    }
  }, [toast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Đếm số lượng đơn cho từng tab
  const tabCounts = useMemo(() => {
    const counts = {};
    for (const tab of ORDER_TABS) {
      counts[tab.key] = allOrders.filter((o) => matchTab(o, tab.key)).length;
    }
    return counts;
  }, [allOrders]);

  // Lọc theo Tab & Từ khóa tìm kiếm
  const filteredOrders = useMemo(() => {
    const kw = searchInput.trim().toLowerCase();
    return allOrders.filter((o) => {
      if (!matchTab(o, statusTab)) return false;
      if (!kw) return true;
      const addr = parseAddress(o.shipping_address);
      const matchHeader =
        (o.sub_order_number || '').toLowerCase().includes(kw) ||
        (o.tracking_number || '').toLowerCase().includes(kw) ||
        addr.name.toLowerCase().includes(kw) ||
        addr.phone.toLowerCase().includes(kw);
      const matchItem = (o.items || []).some(
        (it) =>
          (it.product_name_snapshot || '').toLowerCase().includes(kw) ||
          (it.sku_snapshot || '').toLowerCase().includes(kw)
      );
      return matchHeader || matchItem;
    });
  }, [allOrders, statusTab, searchInput]);

  // Phân trang
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedOrders = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, safePage, pageSize]);

  const selectableOrders = useMemo(
    () =>
      paginatedOrders.filter(
        (o) => !NON_SELECTABLE_STATUSES.includes(o.status)
      ),
    [paginatedOrders]
  );

  const selectedOrders = useMemo(
    () => filteredOrders.filter((o) => selectedIds.includes(o.id)),
    [filteredOrders, selectedIds]
  );

  const eligibleGroups = useMemo(() => {
    return {
      confirm: selectedOrders.filter((o) =>
        ['AWAITING_PAYMENT', 'PAID', 'PENDING'].includes(o.status)
      ),
      process: selectedOrders.filter((o) => o.status === 'CONFIRMED'),
      ship: selectedOrders.filter((o) => o.status === 'PROCESSING'),
      deliver: selectedOrders.filter((o) =>
        ['SHIPPING', 'SHIPPED'].includes(o.status)
      ),
      print: selectedOrders.filter((o) =>
        ['CONFIRMED', 'PROCESSING', 'SHIPPING', 'SHIPPED'].includes(o.status)
      ),
      cancel: selectedOrders.filter((o) =>
        ['AWAITING_PAYMENT', 'PAID', 'PENDING', 'CONFIRMED', 'PROCESSING'].includes(
          o.status
        )
      ),
    };
  }, [selectedOrders]);

  const allPageSelected =
    selectableOrders.length > 0 &&
    selectableOrders.every((o) => selectedIds.includes(o.id));

  const toggleSelectAllOnPage = () => {
    const pageIds = selectableOrders.map((o) => o.id);
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const runSimpleAction = async (order, apiFn, successMsg) => {
    setActionLoadingId(order.id);
    try {
      await apiFn(order.id);
      toast.success(successMsg);
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Thao tác thất bại.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const runBulkSimpleAction = async (targetOrders, apiFn, actionLabel) => {
    if (!targetOrders.length) return;
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(
        targetOrders.map((o) => apiFn(o.id))
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      const failCount = results.length - okCount;

      if (okCount > 0) {
        toast.success(
          `Đã ${actionLabel} thành công ${okCount}/${results.length} đơn!`
        );
      }
      if (failCount > 0) {
        toast.error(`Có ${failCount} đơn không thể ${actionLabel}.`);
      }
      loadOrders();
    } finally {
      setBulkBusy(false);
    }
  };

  const openDetailModal = async (order) => {
    setOpenMenuId(null);
    setDetailOrder(order);
    setLoadingDetail(true);
    try {
      const res = await sellerApi.getSubOrder(order.id);
      if (res.data) setDetailOrder(res.data);
    } catch {
      // Giữ nguyên dữ liệu hiện có
    } finally {
      setLoadingDetail(false);
    }
  };

  const openShipModal = (targetList) => {
    setOpenMenuId(null);
    setShipTargets(targetList);
    setCarrier(CARRIERS[0]);
    setTrackingNumber(`NX${Date.now().toString().slice(-8)}`);
  };

  const handleConfirmShip = async (e) => {
    e.preventDefault();
    if (!shipTargets.length) return;
    if (shipTargets.length === 1 && !trackingNumber.trim()) {
      toast.error('Vui lòng nhập mã vận đơn.');
      return;
    }

    setBulkBusy(true);
    setActionLoadingId(shipTargets.length === 1 ? shipTargets[0].id : null);
    try {
      const baseTs = Date.now().toString().slice(-7);
      const results = await Promise.allSettled(
        shipTargets.map((o, idx) => {
          const code =
            shipTargets.length === 1
              ? trackingNumber.trim()
              : `NX${baseTs}${String(idx + 1).padStart(2, '0')}`;
          return sellerApi.ship(o.id, {
            carrier,
            tracking_number: code,
          });
        })
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      if (okCount > 0) {
        toast.success(`Đã bàn giao vận chuyển ${okCount}/${results.length} đơn!`);
      }
      if (okCount < results.length) {
        toast.error(`Có ${results.length - okCount} đơn bàn giao thất bại.`);
      }
      setShipTargets([]);
      loadOrders();
    } finally {
      setBulkBusy(false);
      setActionLoadingId(null);
    }
  };

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelTargets.length) return;

    setBulkBusy(true);
    setActionLoadingId(cancelTargets.length === 1 ? cancelTargets[0].id : null);
    try {
      const results = await Promise.allSettled(
        cancelTargets.map((o) =>
          sellerApi.cancel(o.id, {
            reason_code: cancelCode,
            reason: cancelReason.trim() || undefined,
          })
        )
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      if (okCount > 0) {
        toast.success(`Đã hủy thành công ${okCount}/${results.length} đơn hàng.`);
      }
      if (okCount < results.length) {
        toast.error(`Có ${results.length - okCount} đơn không thể hủy.`);
      }
      setCancelTargets([]);
      setCancelReason('');
      loadOrders();
    } finally {
      setBulkBusy(false);
      setActionLoadingId(null);
    }
  };

  const handlePrintLabels = (targetOrders) => {
    setOpenMenuId(null);
    if (!targetOrders.length) return;
    const win = window.open('', '_blank', 'width=460,height=680');
    if (!win) return;

    const labelsHtml = targetOrders
      .map((o, idx) => buildSingleLabelHtml(o, idx === targetOrders.length - 1))
      .join('');

    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>In ${targetOrders.length} phiếu giao hàng - Nexus Market</title>
          <style>
            @page { size: A6 portrait; margin: 6mm; }
            * { box-sizing: border-box; }
            body {
              font-family: Arial, Helvetica, sans-serif;
              margin: 0;
              padding: 12px;
              background: #f3f4f6;
              color: #111827;
            }
            .label-box {
              max-width: 380px;
              margin: 0 auto;
              background: #fff;
              border: 2px solid #111827;
              border-radius: 6px;
              overflow: hidden;
            }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 10px 12px;
              border-bottom: 2px solid #111827;
              background: #f9fafb;
            }
            .brand { font-size: 16px; font-weight: 900; letter-spacing: 0.5px; }
            .carrier-badge {
              font-size: 11px;
              font-weight: bold;
              padding: 3px 8px;
              border: 1.5px solid #111827;
              border-radius: 4px;
            }
            .qr-section {
              display: flex;
              align-items: center;
              gap: 12px;
              padding: 10px 12px;
              border-bottom: 1.5px dashed #111827;
            }
            .qr-section img {
              width: 88px;
              height: 88px;
              border: 1px solid #e5e7eb;
              padding: 2px;
            }
            .code-info { flex: 1; font-size: 11px; line-height: 1.5; }
            .tracking {
              font-family: monospace;
              font-size: 14px;
              font-weight: bold;
              background: #f3f4f6;
              padding: 2px 6px;
              border-radius: 4px;
              display: inline-block;
              margin: 2px 0;
            }
            .receiver {
              padding: 10px 12px;
              border-bottom: 1.5px solid #111827;
              font-size: 12px;
              line-height: 1.45;
            }
            .section-title {
              font-size: 10px;
              text-transform: uppercase;
              color: #6b7280;
              font-weight: bold;
              margin-bottom: 3px;
            }
            .items { padding: 8px 12px; border-bottom: 1.5px solid #111827; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            .footer {
              display: flex;
              justify-content: space-between;
              align-items: center;
              padding: 10px 12px;
              background: #f9fafb;
            }
            .cod-box { text-align: left; }
            .cod-amount { font-size: 18px; font-weight: 900; }
            .sign-box {
              width: 125px;
              height: 54px;
              border: 1px dashed #9ca3af;
              border-radius: 4px;
              text-align: center;
              font-size: 10px;
              color: #6b7280;
              padding-top: 4px;
            }
            @media print {
              body { background: #fff; padding: 0; }
              .label-box { max-width: 100%; border-radius: 0; margin-bottom: 0 !important; }
            }
          </style>
        </head>
        <body>
          ${labelsHtml}
          <script>
            window.onload = function () {
              setTimeout(function () { window.print(); }, 350);
            };
          </script>
        </body>
      </html>
    `);
    win.document.close();
  };

  // Cột thao tác tinh gọn: 1 nút hành động chính + 1 menu •••
  const renderOrderActions = (order) => {
    const busy = actionLoadingId === order.id;
    const canPrint = ['CONFIRMED', 'PROCESSING', 'SHIPPING', 'SHIPPED'].includes(
      order.status
    );
    const canCancel = [
      'AWAITING_PAYMENT',
      'PAID',
      'PENDING',
      'CONFIRMED',
      'PROCESSING',
    ].includes(order.status);

    let primaryBtn = null;
    if (['AWAITING_PAYMENT', 'PAID', 'PENDING'].includes(order.status)) {
      primaryBtn = (
        <Button
          size="sm"
          className="py-1 px-2.5 text-xs"
          isLoading={busy}
          onClick={() =>
            runSimpleAction(
              order,
              sellerApi.confirm,
              `Đã xác nhận đơn ${order.sub_order_number}`
            )
          }
        >
          <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Xác nhận
        </Button>
      );
    } else if (order.status === 'CONFIRMED') {
      primaryBtn = (
        <Button
          size="sm"
          className="py-1 px-2.5 text-xs"
          isLoading={busy}
          onClick={() =>
            runSimpleAction(
              order,
              sellerApi.process,
              `Đã chuyển đơn ${order.sub_order_number} sang Đang đóng gói`
            )
          }
        >
          <Box className="w-3.5 h-3.5 mr-1" /> Đóng gói
        </Button>
      );
    } else if (order.status === 'PROCESSING') {
      primaryBtn = (
        <Button
          size="sm"
          className="py-1 px-2.5 text-xs"
          isLoading={busy}
          onClick={() => openShipModal([order])}
        >
          <Truck className="w-3.5 h-3.5 mr-1" /> Gửi hàng
        </Button>
      );
    } else if (['SHIPPING', 'SHIPPED'].includes(order.status)) {
      primaryBtn = (
        <Button
          size="sm"
          className="py-1 px-2.5 text-xs"
          isLoading={busy}
          onClick={() =>
            runSimpleAction(
              order,
              sellerApi.deliver,
              `Đơn ${order.sub_order_number} đã giao thành công!`
            )
          }
        >
          <PackageCheck className="w-3.5 h-3.5 mr-1" /> Đã giao
        </Button>
      );
    }

    return (
      <div
        className="relative inline-flex items-center justify-end gap-1.5"
        ref={openMenuId === order.id ? menuRef : null}
      >
        {primaryBtn}

        <button
          type="button"
          onClick={() =>
            setOpenMenuId(openMenuId === order.id ? null : order.id)
          }
          title="Thao tác khác"
          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 transition"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {openMenuId === order.id && (
          <div className="absolute right-0 top-9 z-30 w-44 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 text-left text-xs">
            <button
              type="button"
              onClick={() => openDetailModal(order)}
              className="w-full px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium"
            >
              <Eye className="w-3.5 h-3.5 text-slate-400" /> Xem chi tiết đơn
            </button>

            {canPrint && (
              <button
                type="button"
                onClick={() => handlePrintLabels([order])}
                className="w-full px-3.5 py-2 text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-medium"
              >
                <Printer className="w-3.5 h-3.5 text-slate-400" /> In phiếu giao A6
              </button>
            )}

            {canCancel && (
              <button
                type="button"
                onClick={() => {
                  setOpenMenuId(null);
                  setCancelTargets([order]);
                  setCancelCode(CANCEL_REASONS[0].code);
                  setCancelReason('');
                }}
                className="w-full px-3.5 py-2 text-rose-600 hover:bg-rose-50 flex items-center gap-2 font-medium border-t border-slate-100 mt-1 pt-2"
              >
                <XCircle className="w-3.5 h-3.5" /> Hủy đơn hàng
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const pageNumbers = useMemo(() => {
    const pages = [];
    for (let i = 1; i <= totalPages; i++) {
      if (
        i === 1 ||
        i === totalPages ||
        (i >= safePage - 1 && i <= safePage + 1)
      ) {
        pages.push(i);
      } else if (pages[pages.length - 1] !== '...') {
        pages.push('...');
      }
    }
    return pages;
  }, [totalPages, safePage]);

  const startIdx = filteredOrders.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, filteredOrders.length);

  return (
    <div className="w-full space-y-4">
      {/* Header gọn chuyên nghiệp */}
      <div className="bg-white px-5 py-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-wrap justify-between items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded bg-blue-50 text-blue-700 border border-blue-200">
              Order Fulfillment
            </span>
            <h1 className="text-lg font-bold text-slate-900">
              Quản lý & Xử lý Đơn hàng
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Xác nhận, đóng gói, in phiếu vận đơn A6 và theo dõi trạng thái giao hàng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center text-xs font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition ${
                viewMode === 'TABLE'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Dạng bảng
            </button>
            <button
              type="button"
              onClick={() => setViewMode('CARD')}
              className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition ${
                viewMode === 'CARD'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Dạng thẻ
            </button>
          </div>

          <Button size="sm" variant="outline" onClick={loadOrders}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Làm mới
          </Button>
        </div>
      </div>

      {/* Khung chính */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm">
        {/* Thanh Tabs kèm số đếm + Tìm kiếm */}
        <div className="px-4 pt-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 overflow-x-auto">
            {ORDER_TABS.map((tab) => {
              const active = statusTab === tab.key;
              const count = tabCounts[tab.key] || 0;
              return (
                <button
                  key={tab.key}
                  onClick={() => {
                    setStatusTab(tab.key);
                    setCurrentPage(1);
                    setSelectedIds([]);
                  }}
                  className={`px-3 py-2.5 text-xs font-semibold border-b-2 transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                    active
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-blue-100 text-blue-700'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64 mb-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Tìm mã đơn, khách, SKU..."
              className="input pl-8 py-1.5 text-xs"
            />
          </div>
        </div>

        {/* Thanh Chọn tất cả & Thao tác hàng loạt */}
        {selectableOrders.length > 0 && (
          <div className="px-4 py-2 bg-slate-50/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={allPageSelected}
                onChange={toggleSelectAllOnPage}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
              />
              <span>Chọn trang này ({selectableOrders.length} đơn)</span>
              {selectedIds.length > 0 && (
                <span className="text-[11px] font-bold bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">
                  Đã chọn: {selectedIds.length}
                </span>
              )}
            </label>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {eligibleGroups.confirm.length > 0 && (
                  <Button
                    size="sm"
                    className="py-1 px-2.5 text-xs"
                    isLoading={bulkBusy}
                    onClick={() =>
                      runBulkSimpleAction(
                        eligibleGroups.confirm,
                        sellerApi.confirm,
                        'xác nhận'
                      )
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    Xác nhận ({eligibleGroups.confirm.length})
                  </Button>
                )}

                {eligibleGroups.process.length > 0 && (
                  <Button
                    size="sm"
                    className="py-1 px-2.5 text-xs"
                    isLoading={bulkBusy}
                    onClick={() =>
                      runBulkSimpleAction(
                        eligibleGroups.process,
                        sellerApi.process,
                        'đóng gói'
                      )
                    }
                  >
                    <Box className="w-3.5 h-3.5 mr-1" />
                    Đóng gói ({eligibleGroups.process.length})
                  </Button>
                )}

                {eligibleGroups.ship.length > 0 && (
                  <Button
                    size="sm"
                    className="py-1 px-2.5 text-xs"
                    isLoading={bulkBusy}
                    onClick={() => openShipModal(eligibleGroups.ship)}
                  >
                    <Truck className="w-3.5 h-3.5 mr-1" />
                    Bàn giao ({eligibleGroups.ship.length})
                  </Button>
                )}

                {eligibleGroups.deliver.length > 0 && (
                  <Button
                    size="sm"
                    className="py-1 px-2.5 text-xs"
                    isLoading={bulkBusy}
                    onClick={() =>
                      runBulkSimpleAction(
                        eligibleGroups.deliver,
                        sellerApi.deliver,
                        'xác nhận đã giao'
                      )
                    }
                  >
                    <PackageCheck className="w-3.5 h-3.5 mr-1" />
                    Đã giao ({eligibleGroups.deliver.length})
                  </Button>
                )}

                {eligibleGroups.print.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="py-1 px-2.5 text-xs"
                    onClick={() => handlePrintLabels(eligibleGroups.print)}
                  >
                    <Printer className="w-3.5 h-3.5 mr-1" />
                    In phiếu ({eligibleGroups.print.length})
                  </Button>
                )}

                {eligibleGroups.cancel.length > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="py-1 px-2.5 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                    disabled={bulkBusy}
                    onClick={() => {
                      setCancelTargets(eligibleGroups.cancel);
                      setCancelCode(CANCEL_REASONS[0].code);
                      setCancelReason('');
                    }}
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1" />
                    Hủy ({eligibleGroups.cancel.length})
                  </Button>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs text-slate-500 hover:text-slate-800 px-2 py-1 underline"
                >
                  Bỏ chọn
                </button>
              </div>
            )}
          </div>
        )}

        {/* Nội dung danh sách */}
        <div
          className={`transition-opacity duration-150 ${
            fetching && !initialLoading ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          {initialLoading ? (
            <div className="py-14 text-center text-sm text-slate-400">
              Đang tải danh sách đơn hàng...
            </div>
          ) : paginatedOrders.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <div className="text-sm">Không có đơn hàng nào trong mục này.</div>
            </div>
          ) : viewMode === 'TABLE' ? (
            <div className="overflow-x-visible">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 text-slate-500 uppercase font-semibold border-b border-slate-200/80">
                  <tr>
                    <th className="pl-4 pr-2 py-3 w-8"></th>
                    <th className="px-3 py-3">Mã đơn / Thời gian</th>
                    <th className="px-3 py-3">Sản phẩm</th>
                    <th className="px-3 py-3">Khách hàng</th>
                    <th className="px-3 py-3">Tổng tiền</th>
                    <th className="px-3 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedOrders.map((order) => {
                    const items = order.items || [];
                    const firstItem = items[0];
                    const isSelected = selectedIds.includes(order.id);
                    const addr = parseAddress(order.shipping_address);

                    return (
                      <tr
                        key={order.id}
                        className={`transition ${
                          isSelected
                            ? 'bg-blue-50/40'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="pl-4 pr-2 py-3 align-middle">
                          {!NON_SELECTABLE_STATUSES.includes(order.status) && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectOne(order.id)}
                              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          )}
                        </td>

                        {/* Mã đơn (click mở chi tiết) */}
                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openDetailModal(order)}
                            className="font-mono font-bold text-slate-900 hover:text-blue-600 hover:underline text-left"
                          >
                            {order.sub_order_number}
                          </button>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {order.created_at
                              ? new Date(order.created_at).toLocaleString(
                                  'vi-VN',
                                  {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                  }
                                )
                              : '—'}
                          </div>
                        </td>

                        {/* Sản phẩm */}
                        <td className="px-3 py-3 align-middle">
                          {firstItem ? (
                            <div className="flex items-center gap-2.5">
                              <img
                                src={
                                  firstItem.image_snapshot
                                    ? getThumbUrl(firstItem.image_snapshot)
                                    : 'https://placehold.co/44'
                                }
                                alt={firstItem.product_name_snapshot}
                                className="w-10 h-10 rounded-lg border border-slate-200 object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-800 line-clamp-1">
                                  {firstItem.product_name_snapshot}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  SKU: {firstItem.sku_snapshot} ·{' '}
                                  <b className="text-slate-600">
                                    x{firstItem.quantity}
                                  </b>
                                  {items.length > 1 && (
                                    <span className="ml-1.5 text-blue-600 font-semibold">
                                      (+{items.length - 1} món khác)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* Khách hàng */}
                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <div className="font-semibold text-slate-800">
                            {addr.name}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {addr.phone}
                          </div>
                        </td>

                        {/* Tổng tiền */}
                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <div className="font-bold text-blue-700 text-sm">
                            {formatVND(order.total_amount || 0)}
                          </div>
                          <span
                            className={`inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded ${
                              order.payment_method === 'COD'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {order.payment_method || 'COD'}
                          </span>
                        </td>

                        {/* Trạng thái */}
                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <StatusBadge
                            status={order.status}
                            paymentMethod={order.payment_method}
                          />
                          {order.tracking_number && (
                            <div className="text-[10px] font-mono text-slate-500 mt-1">
                              {order.tracking_number}
                            </div>
                          )}
                        </td>

                        {/* Thao tác tinh gọn */}
                        <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                          {renderOrderActions(order)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* DẠNG THẺ GỌN */
            <div className="p-4 space-y-2.5">
              {paginatedOrders.map((order) => {
                const items = order.items || [];
                const isSelected = selectedIds.includes(order.id);
                const addr = parseAddress(order.shipping_address);

                return (
                  <div
                    key={order.id}
                    className={`border rounded-xl transition ${
                      isSelected
                        ? 'border-blue-500 ring-1 ring-blue-500/30 bg-blue-50/10'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 rounded-t-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {!NON_SELECTABLE_STATUSES.includes(order.status) && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(order.id)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 cursor-pointer"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => openDetailModal(order)}
                          className="font-mono font-bold text-slate-900 hover:text-blue-600 hover:underline"
                        >
                          {order.sub_order_number}
                        </button>
                        <span className="text-slate-300">|</span>
                        <span className="font-medium text-slate-700">
                          {addr.name}
                        </span>
                        {order.created_at && (
                          <span className="text-slate-400">
                            {new Date(order.created_at).toLocaleString('vi-VN')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {order.payment_method === 'COD' && (
                          <span className="text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
                            COD
                          </span>
                        )}
                        {order.tracking_number && (
                          <span className="text-[11px] font-mono bg-white border px-2 py-0.5 rounded text-slate-600">
                            {order.tracking_number}
                          </span>
                        )}
                        <StatusBadge
                          status={order.status}
                          paymentMethod={order.payment_method}
                        />
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex-1 min-w-[240px] space-y-2">
                        {items.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2.5 text-xs"
                          >
                            <div className="w-10 h-10 rounded-lg bg-slate-100 border overflow-hidden shrink-0">
                              {item.image_snapshot ? (
                                <img
                                  src={getThumbUrl(item.image_snapshot)}
                                  alt={item.product_name_snapshot}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Package className="w-4 h-4 m-3 text-slate-300" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 line-clamp-1">
                                {item.product_name_snapshot}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                SKU: {item.sku_snapshot} · x{item.quantity} ·{' '}
                                {formatVND(item.unit_price_amount || 0)}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 ml-auto">
                        <div className="text-right">
                          <div className="text-[11px] text-slate-400">
                            Tổng thanh toán
                          </div>
                          <div className="text-sm font-bold text-blue-700">
                            {formatVND(order.total_amount || 0)}
                          </div>
                        </div>
                        {renderOrderActions(order)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Thanh phân trang */}
        {filteredOrders.length > 0 && (
          <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-200/80 rounded-b-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-slate-500">
              <span>
                Hiển thị{' '}
                <b className="text-slate-800">
                  {startIdx}–{endIdx}
                </b>{' '}
                trên tổng <b className="text-slate-800">{filteredOrders.length}</b>{' '}
                đơn
              </span>

              <div className="flex items-center gap-1.5">
                <span>Số đơn/trang:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="border border-slate-200 rounded-lg px-2 py-1 bg-white text-slate-700 font-semibold focus:outline-none focus:border-blue-500"
                >
                  {[6, 8, 12, 20].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} đơn
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 font-medium"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Trước
              </button>

              {pageNumbers.map((p, idx) =>
                p === '...' ? (
                  <span key={`dots-${idx}`} className="px-2 text-slate-400">
                    ...
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCurrentPage(p)}
                    className={`w-8 h-8 rounded-lg font-bold transition ${
                      safePage === p
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {p}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 font-medium"
              >
                Trang sau <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Bàn giao vận chuyển */}
      {shipTargets.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b flex justify-between items-center">
              <h3 className="font-bold text-gray-900">
                {shipTargets.length === 1
                  ? `Bàn giao vận chuyển — ${shipTargets[0].sub_order_number}`
                  : `Bàn giao vận chuyển hàng loạt (${shipTargets.length} đơn)`}
              </h3>
              <button
                onClick={() => setShipTargets([])}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmShip} className="p-6 space-y-4">
              <div>
                <label className="label">Đơn vị vận chuyển</label>
                <select
                  className="input"
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                >
                  {CARRIERS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              {shipTargets.length === 1 ? (
                <div>
                  <label className="label">Mã vận đơn *</label>
                  <input
                    className="input font-mono"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-blue-50 text-blue-800 text-xs leading-relaxed">
                  Hệ thống sẽ tự động cấp mã vận đơn riêng biệt cho từng đơn hàng
                  trong <b>{shipTargets.length} đơn</b> đã chọn.
                </div>
              )}
              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShipTargets([])}
                >
                  Hủy
                </Button>
                <Button type="submit" isLoading={bulkBusy}>
                  Xác nhận gửi hàng
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Hủy đơn */}
      {cancelTargets.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b flex justify-between items-center">
              <h3 className="font-bold text-red-600">
                {cancelTargets.length === 1
                  ? `Hủy đơn hàng ${cancelTargets[0].sub_order_number}`
                  : `Hủy hàng loạt ${cancelTargets.length} đơn hàng`}
              </h3>
              <button
                onClick={() => setCancelTargets([])}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="p-6 space-y-4">
              <div>
                <label className="label">Lý do hủy *</label>
                <select
                  className="input"
                  value={cancelCode}
                  onChange={(e) => setCancelCode(e.target.value)}
                >
                  {CANCEL_REASONS.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Ghi chú thêm (tùy chọn)</label>
                <textarea
                  rows={3}
                  className="input"
                  placeholder="Nhập chi tiết lý do hủy đơn..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCancelTargets([])}
                >
                  Đóng
                </Button>
                <Button type="submit" variant="danger" isLoading={bulkBusy}>
                  Xác nhận hủy ({cancelTargets.length})
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Chi tiết đơn hàng */}
      {detailOrder &&
        (() => {
          const addr = parseAddress(detailOrder.shipping_address);
          return (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
                <div className="px-6 py-4 border-b flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-gray-900">
                      Chi tiết đơn {detailOrder.sub_order_number}
                    </h3>
                    <StatusBadge
                      status={detailOrder.status}
                      paymentMethod={detailOrder.payment_method}
                    />
                  </div>
                  <button
                    onClick={() => setDetailOrder(null)}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-6 space-y-4 overflow-y-auto text-sm">
                  {loadingDetail && (
                    <div className="text-xs text-gray-400">
                      Đang tải chi tiết...
                    </div>
                  )}
                  <div className="bg-gray-50 p-4 rounded-xl space-y-1.5">
                    <div className="font-semibold text-gray-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-brand-600" /> Thông tin giao
                      hàng
                    </div>
                    <div>
                      Người nhận: <b>{addr.name}</b>
                    </div>
                    <div>SĐT: {addr.phone}</div>
                    <div>Địa chỉ: {addr.full}</div>
                    <div>
                      Thanh toán:{' '}
                      <b>
                        {detailOrder.payment_method === 'COD'
                          ? 'Thanh toán khi nhận hàng (COD)'
                          : detailOrder.payment_method || 'Trực tuyến'}
                      </b>
                    </div>
                    {detailOrder.carrier && (
                      <div>
                        Vận chuyển: <b>{detailOrder.carrier}</b> —{' '}
                        <span className="font-mono font-semibold">
                          {detailOrder.tracking_number}
                        </span>
                      </div>
                    )}
                    {detailOrder.customer_note && (
                      <div className="text-amber-700">
                        Ghi chú: {detailOrder.customer_note}
                      </div>
                    )}
                  </div>

                  <div className="border rounded-xl divide-y divide-gray-100">
                    {(detailOrder.items || []).map((it, idx) => (
                      <div key={idx} className="p-3 flex justify-between gap-3">
                        <div>
                          <div className="font-medium text-gray-900">
                            {it.product_name_snapshot}
                          </div>
                          <div className="text-xs text-gray-500">
                            SKU: {it.sku_snapshot} • SL: {it.quantity}
                          </div>
                        </div>
                        <div className="font-semibold text-gray-900">
                          {formatVND(it.line_subtotal_amount || 0)}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1 pt-2 border-t text-sm">
                    <div className="flex justify-between text-gray-500">
                      <span>Tạm tính</span>
                      <span>
                        {formatVND(detailOrder.items_subtotal_amount || 0)}
                      </span>
                    </div>
                    <div className="flex justify-between text-gray-500">
                      <span>Phí vận chuyển</span>
                      <span>
                        {formatVND(detailOrder.shipping_fee_amount || 0)}
                      </span>
                    </div>
                    {detailOrder.shop_discount_amount > 0 && (
                      <div className="flex justify-between text-green-600">
                        <span>Giảm giá Shop</span>
                        <span>
                          -{formatVND(detailOrder.shop_discount_amount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center pt-2 border-t text-base font-bold">
                      <span>Tổng cộng</span>
                      <span className="text-brand-600">
                        {formatVND(detailOrder.total_amount || 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}