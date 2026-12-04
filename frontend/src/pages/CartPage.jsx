import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  MapPin,
  Scale,
  Search,
  Store,
  Tag,
  Ticket,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { catalogApi } from '../api/catalog';
import { ordersApi } from '../api/orders';
import { useToast } from '../context/ToastContext';
import { formatVND, getThumbUrl } from '../utils/format';
import { Button } from '../components/ui/Button';

const SHIPPING_ZONES = [
  { id: 'INNER_HCM', label: 'Nội thành TP.HCM (Gần)', baseFee: 16500, per500g: 3000 },
  { id: 'SOUTH', label: 'Miền Nam / Lân cận', baseFee: 25000, per500g: 5000 },
  { id: 'CENTRAL', label: 'Miền Trung', baseFee: 32000, per500g: 7000 },
  { id: 'NORTH', label: 'Miền Bắc (Xa)', baseFee: 38000, per500g: 9000 },
];

function calcShopShippingFee(shopItems, zone) {
  if (!shopItems.length) return 0;
  const totalWeight = shopItems.reduce(
    (sum, it) => sum + (Number(it.weight_g) || 500) * it.quantity,
    0
  );
  const extraSteps = Math.max(0, Math.ceil((totalWeight - 500) / 500));
  return zone.baseFee + extraSteps * zone.per500g;
}

export default function CartPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const toast = useToast();

  // Đổi phân loại nhanh
  const [variantPickerKey, setVariantPickerKey] = useState(null);
  const [productVariantsMap, setProductVariantsMap] = useState({});
  const [loadingVariants, setLoadingVariants] = useState(false);

  // Khu vực giao hàng
  const [shippingZoneId, setShippingZoneId] = useState('INNER_HCM');

  // Dữ liệu Voucher thật từ Backend (3 tầng: Shop + Platform/Ngành hàng + Freeship)
  const [voucherData, setVoucherData] = useState({
    shop_vouchers: {},
    platform_vouchers: [],
    freeship_vouchers: [],
  });
  const [selectedShopVouchers, setSelectedShopVouchers] = useState({});
  const [selectedPlatformCode, setSelectedPlatformCode] = useState(null);
  const [selectedFreeshipCode, setSelectedFreeshipCode] = useState(null);
  const [collectingId, setCollectingId] = useState(null);

  // Modal chọn/thu thập voucher ('PLATFORM' hoặc shopId)
  const [voucherModalTarget, setVoucherModalTarget] = useState(null);

  const currentZone = useMemo(
    () => SHIPPING_ZONES.find((z) => z.id === shippingZoneId) || SHIPPING_ZONES[0],
    [shippingZoneId]
  );

  // Gọi Backend đánh giá Voucher đúng ngành hàng & tự chọn mã giảm sâu nhất trên các món đang tích chọn
  const evaluateVouchers = useCallback(
    async (preserveManual = false) => {
      const flatItems = cart.selectedItems.map((it) => ({
        product_id: Number(it.product_id),
        variant_id: it.variant_id ? Number(it.variant_id) : null,
        quantity: Number(it.quantity),
      }));

      if (!flatItems.length) {
        setVoucherData({
          shop_vouchers: {},
          platform_vouchers: [],
          freeship_vouchers: [],
        });
        setSelectedShopVouchers({});
        setSelectedPlatformCode(null);
        setSelectedFreeshipCode(null);
        return;
      }

      try {
        const res = await ordersApi.evaluateCheckoutVouchers({ items: flatItems });
        const data = res.data || {};
        setVoucherData({
          shop_vouchers: data.shop_vouchers || {},
          platform_vouchers: data.platform_vouchers || [],
          freeship_vouchers: data.freeship_vouchers || [],
        });

        const rec = data.recommended || {};
        if (!preserveManual) {
          setSelectedShopVouchers(rec.shop_vouchers || {});
          setSelectedPlatformCode(rec.platform_voucher || null);
          setSelectedFreeshipCode(rec.freeship_voucher || null);
        }
      } catch {
        // Bỏ qua nếu chưa đăng nhập hoặc chưa có voucher
      }
    },
    [cart.selectedItems]
  );

  useEffect(() => {
    evaluateVouchers(false);
  }, [evaluateVouchers]);

  // Thu thập mã giảm giá của Shop ngay tại Giỏ hàng
  const handleCollectShopVoucher = async (shopId, voucher) => {
    setCollectingId(voucher.id);
    try {
      await ordersApi.collectVoucher(voucher.id);
      toast.success(`Đã thu thập mã ${voucher.code}!`);
      await evaluateVouchers(true);
      setSelectedShopVouchers((prev) => ({
        ...prev,
        [shopId]: voucher.code,
      }));
    } catch (err) {
      toast.error(err.message || 'Không thể thu thập mã.');
    } finally {
      setCollectingId(null);
    }
  };

  // Mở popover đổi phân loại nhanh
  const handleOpenVariantPicker = async (item) => {
    const key = `${item.product_id}-${item.variant_id || 'def'}`;
    if (variantPickerKey === key) {
      setVariantPickerKey(null);
      return;
    }
    setVariantPickerKey(key);

    if (!productVariantsMap[item.product_id]) {
      setLoadingVariants(true);
      try {
        const res = await catalogApi.productDetail(item.product_id);
        const variants = res.data?.variants || [];
        setProductVariantsMap((prev) => ({ ...prev, [item.product_id]: variants }));
      } catch {
        toast.error('Không tải được danh sách phân loại.');
      } finally {
        setLoadingVariants(false);
      }
    }
  };

  // Tính toán tổng tiền, cân nặng, phí ship & 3 khoản giảm giá từ API
  const summary = useMemo(() => {
    let subtotal = 0;
    let totalWeight = 0;
    let rawShippingTotal = 0;
    let shopDiscountTotal = 0;
    let activeShopCount = 0;

    for (const group of cart.groups) {
      const shopId = group.shop?.id ?? 0;
      const chosenInShop = group.items.filter((it) =>
        cart.selectedKeys.includes(`${it.product_id}-${it.variant_id || 'def'}`)
      );
      if (!chosenInShop.length) continue;

      activeShopCount += 1;
      subtotal += chosenInShop.reduce((s, it) => s + it.price * it.quantity, 0);
      totalWeight += chosenInShop.reduce(
        (s, it) => s + (Number(it.weight_g) || 500) * it.quantity,
        0
      );
      rawShippingTotal += calcShopShippingFee(chosenInShop, currentZone);

      const chosenCode = selectedShopVouchers[shopId];
      if (chosenCode) {
        const list = voucherData.shop_vouchers[shopId] || [];
        const found = list.find((v) => v.code === chosenCode && v.eligible);
        if (found) shopDiscountTotal += found.discount_amount || 0;
      }
    }

    const activePlatformVoucher =
      (voucherData.platform_vouchers || []).find(
        (v) => v.code === selectedPlatformCode && v.eligible
      ) || null;

    const activeFreeshipVoucher =
      (voucherData.freeship_vouchers || []).find(
        (v) => v.code === selectedFreeshipCode && v.eligible
      ) || null;

    const platformDiscount = activePlatformVoucher?.discount_amount || 0;
    const shippingDiscount = Math.min(
      activeFreeshipVoucher?.discount_amount || 0,
      rawShippingTotal
    );
    const totalSaved = shopDiscountTotal + platformDiscount + shippingDiscount;

    const finalTotal = Math.max(
      0,
      subtotal -
        shopDiscountTotal -
        platformDiscount +
        Math.max(0, rawShippingTotal - shippingDiscount)
    );

    return {
      subtotal,
      totalWeight,
      rawShippingTotal,
      shopDiscountTotal,
      platformDiscount,
      shippingDiscount,
      totalSaved,
      activeShopCount,
      activePlatformVoucher,
      activeFreeshipVoucher,
      finalTotal,
    };
  }, [
    cart.groups,
    cart.selectedKeys,
    currentZone,
    selectedShopVouchers,
    selectedPlatformCode,
    selectedFreeshipCode,
    voucherData,
  ]);

  const handleRemoveSelected = () => {
    if (!cart.selectedItems.length) return;
    cart.selectedItems.forEach((it) => cart.remove(it.product_id, it.variant_id));
    toast.success(`Đã xóa ${cart.selectedItems.length} sản phẩm đã chọn.`);
  };

  // Truyền sang CheckoutPage đúng danh sách món đã tích chọn + 3 tầng Voucher đang áp dụng
  const handleProceedCheckout = () => {
    if (!cart.selectedItems.length) {
      toast.error('Vui lòng tích chọn ít nhất 1 sản phẩm để thanh toán.');
      return;
    }
    navigate('/checkout', {
      state: {
        items: cart.selectedItems,
        fromCart: true,
        shippingZone: currentZone,
        preselectedVouchers: {
          shop_vouchers: selectedShopVouchers,
          platform_voucher: selectedPlatformCode,
          freeship_voucher: selectedFreeshipCode,
        },
      },
    });
  };

  if (cart.items.length === 0) {
    return (
      <div className="bg-white rounded-2xl p-16 text-center shadow-sm border border-gray-100">
        <div className="text-6xl mb-4">🛒</div>
        <h2 className="text-xl font-bold text-gray-900">
          Giỏ hàng của bạn đang trống
        </h2>
        <p className="text-gray-500 mt-2 mb-6">
          Hãy thêm sản phẩm vào giỏ hàng để tiếp tục mua sắm nhé.
        </p>
        <Link to="/">
          <Button size="lg">Tiếp tục mua sắm</Button>
        </Link>
      </div>
    );
  }

  const allSelected =
    cart.items.length > 0 && cart.selectedKeys.length === cart.items.length;

  return (
    <>
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* CỘT TRÁI (8 CỘT): SẢN PHẨM & VOUCHER TỪNG SHOP */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white px-4 py-3.5 rounded-2xl shadow-sm border border-gray-100 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={cart.toggleSelectAll}
                className="w-4 h-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              />
              <span className="font-semibold text-gray-900 text-sm">
                Chọn tất cả ({cart.items.length} sản phẩm)
              </span>
            </label>

            {cart.selectedItems.length > 0 && (
              <button
                type="button"
                onClick={handleRemoveSelected}
                className="text-xs font-medium text-red-600 hover:bg-red-50 px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition"
              >
                <Trash2 className="w-3.5 h-3.5" /> Xóa đã chọn ({cart.selectedItems.length})
              </button>
            )}
          </div>

          {cart.groups.map((group) => {
            const shopId = group.shop?.id ?? 0;
            const shopAllSelected = group.items.every((it) =>
              cart.selectedKeys.includes(`${it.product_id}-${it.variant_id || 'def'}`)
            );
            const chosenInShop = group.items.filter((it) =>
              cart.selectedKeys.includes(`${it.product_id}-${it.variant_id || 'def'}`)
            );
            const shopShipFee = calcShopShippingFee(chosenInShop, currentZone);
            const shopWeight = chosenInShop.reduce(
              (s, it) => s + (Number(it.weight_g) || 500) * it.quantity,
              0
            );

            const shopVoucherList = voucherData.shop_vouchers[shopId] || [];
            const uncollectedCount = shopVoucherList.filter((v) => !v.is_collected).length;
            const chosenCode = selectedShopVouchers[shopId];
            const chosenObj = shopVoucherList.find(
              (v) => v.code === chosenCode && v.eligible
            );

            return (
              <div
                key={shopId}
                className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-visible"
              >
                <div className="bg-gray-50/80 px-4 py-3 rounded-t-2xl border-b border-gray-100 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <label className="inline-flex items-center gap-3 cursor-pointer font-semibold text-gray-800">
                    <input
                      type="checkbox"
                      checked={shopAllSelected}
                      onChange={() => cart.toggleSelectShop(group.items)}
                      className="w-4 h-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
                    />
                    <Store className="w-4 h-4 text-brand-600" />
                    <span>{group.shop?.name}</span>
                  </label>

                  {chosenInShop.length > 0 && (
                    <div className="text-xs text-gray-500 flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <Scale className="w-3.5 h-3.5" /> {(shopWeight / 1000).toFixed(2)} kg
                      </span>
                      <span className="flex items-center gap-1 text-brand-700 font-medium">
                        <Truck className="w-3.5 h-3.5" /> Phí ship: {formatVND(shopShipFee)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="divide-y divide-gray-100">
                  {group.items.map((item) => {
                    const itemKey = `${item.product_id}-${item.variant_id || 'def'}`;
                    const isChecked = cart.selectedKeys.includes(itemKey);
                    const isPickerOpen = variantPickerKey === itemKey;
                    const variants = productVariantsMap[item.product_id] || [];

                    return (
                      <div
                        key={itemKey}
                        className={`p-4 transition ${isChecked ? 'bg-brand-50/20' : ''}`}
                      >
                        <div className="flex items-start sm:items-center gap-3.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => cart.toggleSelectItem(itemKey)}
                            className="w-4 h-4 mt-2 sm:mt-0 rounded border-gray-300 text-brand-600 focus:ring-brand-500 shrink-0"
                          />

                          <Link to={`/products/${item.product_id}`} className="shrink-0">
                            <img
                              src={getThumbUrl(item.image) || 'https://placehold.co/100'}
                              alt={item.name}
                              className="w-20 h-20 object-cover rounded-xl border border-gray-200"
                            />
                          </Link>

                          <div className="flex-1 min-w-0">
                            <Link
                              to={`/products/${item.product_id}`}
                              className="font-medium text-gray-900 hover:text-brand-600 line-clamp-2 text-sm"
                            >
                              {item.name}
                            </Link>

                            {/* Nút chọn lại phân loại nhanh */}
                            <div className="relative inline-block mt-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenVariantPicker(item)}
                                className="inline-flex items-center gap-1.5 text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 px-2.5 py-1 rounded-lg transition"
                              >
                                <span>
                                  Phân loại: <b>{item.variant_label || 'Mặc định'}</b>
                                </span>
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>

                              {isPickerOpen && (
                                <div className="absolute left-0 top-full mt-1.5 z-30 w-72 bg-white rounded-xl shadow-xl border border-gray-200 p-3 space-y-2.5">
                                  <div className="flex justify-between items-center text-xs font-bold text-gray-700">
                                    <span>Chọn phân loại khác</span>
                                    <button
                                      type="button"
                                      onClick={() => setVariantPickerKey(null)}
                                    >
                                      <X className="w-4 h-4 text-gray-400" />
                                    </button>
                                  </div>

                                  {loadingVariants ? (
                                    <div className="text-xs text-gray-400 py-3 text-center">
                                      Đang tải phân loại...
                                    </div>
                                  ) : variants.length === 0 ? (
                                    <div className="text-xs text-gray-400 py-2">
                                      Sản phẩm này chỉ có 1 phân loại.
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
                                      {variants.map((v) => {
                                        const label = v.option_values
                                          ? Object.values(v.option_values).join(' / ')
                                          : v.sku;
                                        const active = v.id === item.variant_id;
                                        const outOfStock =
                                          (v.available_quantity ?? v.stock_quantity) <= 0;

                                        return (
                                          <button
                                            key={v.id}
                                            type="button"
                                            disabled={outOfStock}
                                            onClick={() => {
                                              cart.changeVariant(item, v);
                                              setVariantPickerKey(null);
                                              toast.success(`Đã đổi sang: ${label}`);
                                            }}
                                            className={`text-xs px-2.5 py-1.5 rounded-lg border transition text-left ${
                                              active
                                                ? 'border-brand-600 bg-brand-50 text-brand-700 font-semibold'
                                                : outOfStock
                                                ? 'border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed'
                                                : 'border-gray-200 hover:border-brand-400 text-gray-700'
                                            }`}
                                          >
                                            <div>{label}</div>
                                            <div className="text-[10px] text-gray-400">
                                              {formatVND(v.sale_price || v.price_amount)}
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                              <div className="text-brand-600 font-bold text-sm">
                                {formatVND(item.price)}
                              </div>

                              <div className="flex items-center gap-3">
                                <div className="flex items-center border border-gray-300 rounded-lg bg-white">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      cart.updateQty(
                                        item.product_id,
                                        item.quantity - 1,
                                        item.variant_id
                                      )
                                    }
                                    className="px-2.5 py-1 hover:bg-gray-100 text-sm"
                                  >
                                    -
                                  </button>
                                  <span className="w-8 text-center text-xs font-semibold">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      cart.updateQty(
                                        item.product_id,
                                        item.quantity + 1,
                                        item.variant_id
                                      )
                                    }
                                    className="px-2.5 py-1 hover:bg-gray-100 text-sm"
                                  >
                                    +
                                  </button>
                                </div>

                                <Link
                                  to={`/?q=${encodeURIComponent(
                                    item.name.split(' ').slice(0, 3).join(' ')
                                  )}`}
                                  title="Tìm sản phẩm tương tự"
                                  className="text-xs text-gray-500 hover:text-brand-600 hidden sm:inline-flex items-center gap-1"
                                >
                                  <Search className="w-3.5 h-3.5" /> Tương tự
                                </Link>
                                <button
                                  type="button"
                                  onClick={() =>
                                    cart.remove(item.product_id, item.variant_id)
                                  }
                                  className="text-gray-400 hover:text-red-500 p-1.5"
                                  title="Xóa khỏi giỏ"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Thanh Voucher của Shop (Thu thập & Chọn mã thật từ Backend) */}
                <div className="px-4 py-2.5 bg-orange-50/40 border-t border-gray-100 rounded-b-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-orange-600 shrink-0" />
                    <span className="font-semibold text-gray-700">
                      Voucher của Shop:
                    </span>
                    {chosenObj ? (
                      <span className="inline-flex items-center gap-1 bg-orange-100 text-orange-700 font-bold px-2 py-0.5 rounded">
                        {chosenObj.code} (-{formatVND(chosenObj.discount_amount)})
                      </span>
                    ) : uncollectedCount > 0 ? (
                      <span className="text-orange-600 font-medium">
                        Shop có {uncollectedCount} mã chưa thu thập!
                      </span>
                    ) : (
                      <span className="text-gray-400">
                        {chosenInShop.length === 0
                          ? 'Tích chọn sản phẩm để xem mã'
                          : shopVoucherList.length > 0
                          ? 'Chưa đạt điều kiện áp dụng'
                          : 'Không có mã giảm giá'}
                      </span>
                    )}
                  </div>

                  {chosenInShop.length > 0 && shopVoucherList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setVoucherModalTarget(shopId)}
                      className="font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-0.5"
                    >
                      <span>
                        {uncollectedCount > 0
                          ? 'Thu thập & Chọn mã'
                          : 'Chọn mã khác'}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* CỘT PHẢI (4 CỘT): GỌN TRONG 1 KHUNG MÀN HÌNH */}
        <div className="lg:col-span-4 space-y-3 sticky top-20">
          {/* 1. Khu vực giao hàng */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-brand-600" /> Khu vực nhận hàng
              </span>
              <span className="text-[11px] text-gray-400">
                {(summary.totalWeight / 1000).toFixed(2)} kg
              </span>
            </div>

            <select
              value={shippingZoneId}
              onChange={(e) => setShippingZoneId(e.target.value)}
              className="input text-xs py-1.5"
            >
              {SHIPPING_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label} — Từ {formatVND(z.baseFee)}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Khung Voucher Sàn (Đúng ngành hàng & Freeship từ Backend) */}
          <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5 text-brand-600" /> Nexus Voucher & Freeship
              </span>
              <button
                type="button"
                onClick={() => setVoucherModalTarget('PLATFORM')}
                className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center"
              >
                Chọn / Đổi mã <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1.5">
              {/* Mã Freeship */}
              <div
                onClick={() => setVoucherModalTarget('PLATFORM')}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 cursor-pointer hover:bg-emerald-50 transition text-xs"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Truck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  {summary.activeFreeshipVoucher ? (
                    <span className="font-semibold text-emerald-800 truncate">
                      {summary.activeFreeshipVoucher.code} (-
                      {formatVND(summary.shippingDiscount)})
                    </span>
                  ) : (
                    <span className="text-gray-500 truncate">
                      {voucherData.freeship_vouchers.length > 0
                        ? 'Chưa có mã Freeship đủ ĐK'
                        : 'Chưa có mã Freeship'}
                    </span>
                  )}
                </div>
                {summary.activeFreeshipVoucher && (
                  <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-medium shrink-0">
                    Tốt nhất
                  </span>
                )}
              </div>

              {/* Voucher Toàn Sàn / Ngành hàng */}
              <div
                onClick={() => setVoucherModalTarget('PLATFORM')}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-indigo-50/70 border border-indigo-200/80 cursor-pointer hover:bg-indigo-50 transition text-xs"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <Tag className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  {summary.activePlatformVoucher ? (
                    <span className="font-semibold text-indigo-800 truncate">
                      {summary.activePlatformVoucher.code} (-
                      {formatVND(summary.platformDiscount)})
                    </span>
                  ) : (
                    <span className="text-gray-500 truncate">
                      {voucherData.platform_vouchers.length > 0
                        ? 'Chưa có mã đủ ĐK ngành hàng'
                        : 'Chưa có mã sàn khả dụng'}
                    </span>
                  )}
                </div>
                {summary.activePlatformVoucher && (
                  <span className="text-[10px] bg-indigo-600 text-white px-1.5 py-0.5 rounded font-medium shrink-0">
                    Tốt nhất
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 3. Tóm tắt thanh toán */}
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 space-y-3">
            <h2 className="text-sm font-bold text-gray-900 border-b pb-2.5">
              Tóm tắt thanh toán ({cart.selectedItems.length} sản phẩm)
            </h2>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-gray-600">
                <span>Tạm tính tiền hàng</span>
                <span className="font-medium text-gray-900">
                  {formatVND(summary.subtotal)}
                </span>
              </div>

              <div className="flex justify-between text-gray-600">
                <span>Phí vận chuyển ({summary.activeShopCount} kiện)</span>
                <span>{formatVND(summary.rawShippingTotal)}</span>
              </div>

              {summary.shopDiscountTotal > 0 && (
                <div className="flex justify-between text-orange-600">
                  <span>Voucher của Shop</span>
                  <span>-{formatVND(summary.shopDiscountTotal)}</span>
                </div>
              )}

              {summary.platformDiscount > 0 && (
                <div className="flex justify-between text-indigo-600">
                  <span>Voucher Sàn / Danh mục</span>
                  <span>-{formatVND(summary.platformDiscount)}</span>
                </div>
              )}

              {summary.shippingDiscount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Giảm phí vận chuyển</span>
                  <span>-{formatVND(summary.shippingDiscount)}</span>
                </div>
              )}

              <div className="border-t pt-2.5 mt-2 flex justify-between items-baseline">
                <span className="font-bold text-sm text-gray-900">Tổng thanh toán</span>
                <div className="text-right">
                  <div className="text-brand-600 font-bold text-xl">
                    {formatVND(summary.finalTotal)}
                  </div>
                  {summary.totalSaved > 0 && (
                    <div className="text-[11px] text-emerald-600 font-medium">
                      Tiết kiệm {formatVND(summary.totalSaved)}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <Button
              size="lg"
              className="w-full"
              disabled={cart.selectedItems.length === 0}
              onClick={handleProceedCheckout}
            >
              Mua hàng ({cart.selectedItems.length}){' '}
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </div>
        </div>
      </div>

      {/* MODAL CHỌN / THU THẬP VOUCHER (ĐỒNG BỘ VỚI CHECKOUT) */}
      {voucherModalTarget !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
            <div className="px-6 py-4 border-b flex items-center justify-between">
              <h3 className="font-bold text-gray-900 text-lg">
                {voucherModalTarget === 'PLATFORM'
                  ? 'Chọn Nexus Voucher & Freeship'
                  : 'Chọn & Thu thập Voucher của Shop'}
              </h3>
              <button
                type="button"
                onClick={() => setVoucherModalTarget(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto text-sm">
              {voucherModalTarget === 'PLATFORM' ? (
                <>
                  {/* Nhóm 1: Freeship */}
                  <div className="space-y-2.5">
                    <div className="font-bold text-emerald-700 flex items-center gap-1.5">
                      <Truck className="w-4 h-4" /> Mã Miễn Phí Vận Chuyển (Chọn 1)
                    </div>
                    {voucherData.freeship_vouchers.length === 0 ? (
                      <div className="text-xs text-gray-400">
                        Chưa có mã miễn phí vận chuyển nào.
                      </div>
                    ) : (
                      voucherData.freeship_vouchers.map((v) => {
                        const checked = selectedFreeshipCode === v.code;
                        return (
                          <div
                            key={v.id}
                            onClick={() => {
                              if (!v.eligible) return;
                              setSelectedFreeshipCode(checked ? null : v.code);
                            }}
                            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                              !v.eligible
                                ? 'opacity-50 bg-gray-50 cursor-not-allowed'
                                : checked
                                ? 'border-emerald-600 bg-emerald-50/40 cursor-pointer'
                                : 'border-gray-200 hover:border-emerald-400 cursor-pointer'
                            }`}
                          >
                            <div>
                              <div className="font-bold text-gray-900">
                                {v.code} — Giảm ship tối đa{' '}
                                {formatVND(
                                  v.discount_type === 'FIXED'
                                    ? v.discount_value
                                    : v.max_discount_amount || 30000
                                )}
                              </div>
                              <div className="text-xs text-gray-500">
                                Đơn tối thiểu {formatVND(v.min_order_amount)}
                              </div>
                              {!v.eligible && v.reason && (
                                <div className="text-[11px] text-red-500 mt-0.5">
                                  {v.reason}
                                </div>
                              )}
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!v.eligible}
                              readOnly
                              className="w-4 h-4 text-emerald-600 rounded"
                            />
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Nhóm 2: Voucher Sàn / Danh mục */}
                  <div className="space-y-2.5 pt-2 border-t">
                    <div className="font-bold text-indigo-700 flex items-center gap-1.5">
                      <Ticket className="w-4 h-4" /> Mã Giảm Giá Toàn Sàn / Danh Mục (Chọn 1)
                    </div>
                    {voucherData.platform_vouchers.length === 0 ? (
                      <div className="text-xs text-gray-400">
                        Chưa có mã giảm giá sàn nào.
                      </div>
                    ) : (
                      voucherData.platform_vouchers.map((v) => {
                        const checked = selectedPlatformCode === v.code;
                        return (
                          <div
                            key={v.id}
                            onClick={() => {
                              if (!v.eligible) return;
                              setSelectedPlatformCode(checked ? null : v.code);
                            }}
                            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                              !v.eligible
                                ? 'opacity-50 bg-gray-50 cursor-not-allowed'
                                : checked
                                ? 'border-indigo-600 bg-indigo-50/40 cursor-pointer'
                                : 'border-gray-200 hover:border-indigo-400 cursor-pointer'
                            }`}
                          >
                            <div>
                              <div className="font-bold text-gray-900">
                                {v.code} —{' '}
                                {v.discount_type === 'PERCENT'
                                  ? `Giảm ${v.discount_value}%`
                                  : `Giảm ${formatVND(v.discount_value)}`}
                              </div>
                              <div className="text-xs text-gray-500">
                                {v.description ||
                                  `Đơn tối thiểu ${formatVND(v.min_order_amount)}`}
                              </div>
                              {!v.eligible && v.reason && (
                                <div className="text-[11px] text-red-500 mt-0.5">
                                  {v.reason}
                                </div>
                              )}
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!v.eligible}
                              readOnly
                              className="w-4 h-4 text-indigo-600 rounded"
                            />
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                /* Modal Voucher của Shop */
                <div className="space-y-3">
                  {(voucherData.shop_vouchers[voucherModalTarget] || []).map(
                    (v) => {
                      const checked =
                        selectedShopVouchers[voucherModalTarget] === v.code;
                      return (
                        <div
                          key={v.id}
                          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                            checked
                              ? 'border-orange-600 bg-orange-50/40'
                              : 'border-gray-200'
                          }`}
                        >
                          <div>
                            <div className="font-bold text-gray-900">
                              {v.code} —{' '}
                              {v.discount_type === 'PERCENT'
                                ? `Giảm ${v.discount_value}%`
                                : `Giảm ${formatVND(v.discount_value)}`}
                            </div>
                            <div className="text-xs text-gray-500">
                              Đơn tối thiểu {formatVND(v.min_order_amount)}
                            </div>
                            {v.reason && (
                              <div className="text-[11px] text-amber-600 mt-0.5">
                                {v.reason}
                              </div>
                            )}
                          </div>

                          {!v.is_collected ? (
                            <Button
                              size="sm"
                              isLoading={collectingId === v.id}
                              onClick={() =>
                                handleCollectShopVoucher(voucherModalTarget, v)
                              }
                            >
                              Thu thập
                            </Button>
                          ) : v.eligible ? (
                            <Button
                              size="sm"
                              variant={checked ? 'primary' : 'outline'}
                              onClick={() => {
                                setSelectedShopVouchers((prev) => ({
                                  ...prev,
                                  [voucherModalTarget]: checked ? null : v.code,
                                }));
                              }}
                            >
                              {checked ? (
                                <>
                                  <Check className="w-3.5 h-3.5 mr-1" /> Đang dùng
                                </>
                              ) : (
                                'Áp dụng'
                              )}
                            </Button>
                          ) : (
                            <span className="text-xs text-gray-400 font-medium">
                              Chưa đủ ĐK
                            </span>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 bg-gray-50 border-t flex justify-end">
              <Button onClick={() => setVoucherModalTarget(null)}>Xong</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}