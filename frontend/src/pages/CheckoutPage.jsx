import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Store,
  Ticket,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { authApi } from '../api/auth';
import client from '../api/client';
import { ordersApi } from '../api/orders';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { formatVND } from '../utils/format';
import { Button } from '../components/ui/Button';
import Spinner from '../components/Spinner';
import VietnamAddressPicker from '../components/VietnamAddressPicker';

const SHIPPING_ZONES = [
  { id: 'INNER_HCM', label: 'Nội thành TP.HCM (Gần)', baseFee: 16500, per500g: 3000 },
  { id: 'SOUTH', label: 'Miền Nam / Lân cận', baseFee: 25000, per500g: 5000 },
  { id: 'CENTRAL', label: 'Miền Trung', baseFee: 32000, per500g: 7000 },
  { id: 'NORTH', label: 'Miền Bắc (Xa)', baseFee: 38000, per500g: 9000 },
];

function detectZoneFromCity(city = '') {
  const c = city.toLowerCase();
  if (!c) return SHIPPING_ZONES[0];
  if (c.includes('hồ chí minh') || c.includes('hcm') || c.includes('sài gòn')) {
    return SHIPPING_ZONES[0];
  }
  if (
    [
      'bình dương',
      'đồng nai',
      'long an',
      'tây ninh',
      'bà rịa',
      'vũng tàu',
      'cần thơ',
      'tiền giang',
      'bến tre',
      'an giang',
      'kiên giang',
      'đồng tháp',
      'vĩnh long',
      'trà vinh',
      'sóc trăng',
      'bạc liêu',
      'cà mau',
      'hậu giang',
      'bình phước',
    ].some((k) => c.includes(k))
  ) {
    return SHIPPING_ZONES[1];
  }
  if (
    [
      'đà nẵng',
      'huế',
      'quảng nam',
      'quảng ngãi',
      'bình định',
      'phú yên',
      'khánh hòa',
      'nha trang',
      'ninh thuận',
      'bình thuận',
      'lâm đồng',
      'đà lạt',
      'đắk lắk',
      'gia lai',
      'kon tum',
      'đắk nông',
      'nghệ an',
      'thanh hóa',
      'hà tĩnh',
      'quảng bình',
      'quảng trị',
    ].some((k) => c.includes(k))
  ) {
    return SHIPPING_ZONES[2];
  }
  return SHIPPING_ZONES[3];
}

function calcShopShippingFee(shopItems, zone) {
  if (!shopItems.length) return 0;
  const totalWeight = shopItems.reduce(
    (sum, it) => sum + (Number(it.weight_g) || 500) * it.quantity,
    0
  );
  const extraSteps = Math.max(0, Math.ceil((totalWeight - 500) / 500));
  return zone.baseFee + extraSteps * zone.per500g;
}

const OTHER_PAYMENT_METHODS = [
  {
    code: 'COD',
    title: 'Thanh toán khi nhận hàng (COD)',
    desc: 'Kiểm tra hàng và thanh toán tiền mặt trực tiếp cho nhân viên giao hàng.',
  },
  {
    code: 'VIETQR',
    title: 'Chuyển khoản ngân hàng (VietQR)',
    desc: 'Quét mã QR chuyển khoản nhanh 24/7, xác nhận tự động.',
  },
  {
    code: 'MOMO',
    title: 'Ví điện tử MoMo',
    desc: 'Thanh toán nhanh qua ứng dụng ví MoMo.',
  },
  {
    code: 'VNPAY',
    title: 'Cổng thanh toán VNPAY',
    desc: 'Thẻ ATM nội địa, thẻ quốc tế Visa/Mastercard hoặc VNPAY-QR.',
  },
];

function normalizeAddress(addr, fallbackName = '', fallbackPhone = '') {
  if (!addr) {
    return {
      id: null,
      recipient_name: fallbackName,
      phone: fallbackPhone,
      address_line: '',
      ward: '',
      district: '',
      city: '',
      is_default: false,
    };
  }
  return {
    id: addr.id || Date.now(),
    recipient_name:
      addr.recipient_name || addr.full_name || addr.name || fallbackName,
    phone: addr.phone || addr.recipient_phone || fallbackPhone,
    address_line: addr.address_line || addr.street || addr.detail || '',
    ward: addr.ward || '',
    district: addr.district || '',
    city: addr.city || addr.province || '',
    is_default: Boolean(addr.is_default),
  };
}

export default function CheckoutPage() {
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const directItems = location.state?.items || null;

  const checkoutGroups = useMemo(() => {
    if (Array.isArray(directItems) && directItems.length > 0) {
      const map = new Map();
      for (const it of directItems) {
        const key = it.shop?.id ?? 0;
        if (!map.has(key)) {
          map.set(key, { shop: it.shop, items: [], subtotal: 0 });
        }
        const g = map.get(key);
        g.items.push(it);
        g.subtotal += it.price * it.quantity;
      }
      return Array.from(map.values());
    }
    return cart.groups;
  }, [directItems, cart.groups]);

  // Sổ địa chỉ & Số dư Ví Nexus
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [walletBalance, setWalletBalance] = useState(0);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [addressModalOpen, setAddressModalOpen] = useState(false);
  const [addingNewAddress, setAddingNewAddress] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [newAddrLoc, setNewAddrLoc] = useState({});
  const [newAddrForm, setNewAddrForm] = useState({
    recipient_name: '',
    phone: '',
    save_to_profile: true,
    is_default: false,
  });

  // Dữ liệu Voucher 3 tầng (Shop + Platform + Freeship)
  const [voucherData, setVoucherData] = useState({
    shop_vouchers: {},
    platform_vouchers: [],
    freeship_vouchers: [],
  });
  const [selectedShopVouchers, setSelectedShopVouchers] = useState({});
  const [selectedPlatformCode, setSelectedPlatformCode] = useState(null);
  const [selectedFreeshipCode, setSelectedFreeshipCode] = useState(null);
  const [collectingId, setCollectingId] = useState(null);
  const [voucherModalTarget, setVoucherModalTarget] = useState(null);

  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 1. Nạp sổ địa chỉ & số dư Ví Nexus
  useEffect(() => {
    let mounted = true;
    Promise.all([
      authApi.getProfile(),
      client.get('/orders/my-wallet').catch(() => ({ data: { available_balance: 0 } })),
    ])
      .then(([profRes, walletRes]) => {
        if (!mounted) return;
        const data = profRes.data || {};
        const rawList = Array.isArray(data.addresses) ? data.addresses : [];
        const normalized = rawList.map((a) =>
          normalizeAddress(a, data.full_name || '', data.phone || '')
        );
        setSavedAddresses(normalized);
        const def =
          normalized.find((a) => a.is_default) || normalized[0] || null;
        setSelectedAddress(def);
        setNewAddrForm((prev) => ({
          ...prev,
          recipient_name: data.full_name || '',
          phone: data.phone || '',
          is_default: normalized.length === 0,
        }));

        const bal = walletRes.data?.available_balance || 0;
        setWalletBalance(bal);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingProfile(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // 2. Đánh giá voucher
  const evaluateVouchers = useCallback(
    async (preserveManual = false) => {
      const flatItems = checkoutGroups.flatMap((g) =>
        g.items.map((it) => ({
          product_id: Number(it.product_id),
          variant_id: it.variant_id ? Number(it.variant_id) : null,
          quantity: Number(it.quantity),
        }))
      );
      if (!flatItems.length) return;

      try {
        const res = await ordersApi.evaluateCheckoutVouchers({
          items: flatItems,
        });
        const data = res.data || {};
        setVoucherData({
          shop_vouchers: data.shop_vouchers || {},
          platform_vouchers: data.platform_vouchers || [],
          freeship_vouchers: data.freeship_vouchers || [],
        });

        const pre = location.state?.preselectedVouchers;
        const rec = data.recommended || {};
        if (!preserveManual) {
          setSelectedShopVouchers(pre?.shop_vouchers || rec.shop_vouchers || {});
          setSelectedPlatformCode(
            pre ? pre.platform_voucher : rec.platform_voucher || null
          );
          setSelectedFreeshipCode(
            pre ? pre.freeship_voucher : rec.freeship_voucher || null
          );
        }
      } catch {
        // Bỏ qua nếu chưa có voucher
      }
    },
    [checkoutGroups, location.state]
  );

  useEffect(() => {
    evaluateVouchers(false);
  }, [evaluateVouchers]);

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

  const activeShippingZone = useMemo(() => {
    if (selectedAddress?.city) return detectZoneFromCity(selectedAddress.city);
    return location.state?.shippingZone || SHIPPING_ZONES[0];
  }, [selectedAddress, location.state]);

  const shopShippingMap = useMemo(() => {
    const map = {};
    for (const g of checkoutGroups) {
      const sid = g.shop?.id ?? 0;
      map[sid] = calcShopShippingFee(g.items, activeShippingZone);
    }
    return map;
  }, [checkoutGroups, activeShippingZone]);

  const itemsSubtotal = useMemo(
    () => checkoutGroups.reduce((sum, g) => sum + g.subtotal, 0),
    [checkoutGroups]
  );

  const shippingTotal = useMemo(
    () => Object.values(shopShippingMap).reduce((sum, fee) => sum + fee, 0),
    [shopShippingMap]
  );

  const shopDiscountTotal = useMemo(() => {
    let total = 0;
    for (const g of checkoutGroups) {
      const sid = g.shop?.id ?? 0;
      const chosenCode = selectedShopVouchers[sid];
      if (!chosenCode) continue;
      const list = voucherData.shop_vouchers[sid] || [];
      const found = list.find((v) => v.code === chosenCode && v.eligible);
      if (found) total += found.discount_amount || 0;
    }
    return total;
  }, [checkoutGroups, selectedShopVouchers, voucherData.shop_vouchers]);

  const activePlatformVoucher = useMemo(
    () =>
      (voucherData.platform_vouchers || []).find(
        (v) => v.code === selectedPlatformCode && v.eligible
      ) || null,
    [voucherData.platform_vouchers, selectedPlatformCode]
  );

  const activeFreeshipVoucher = useMemo(
    () =>
      (voucherData.freeship_vouchers || []).find(
        (v) => v.code === selectedFreeshipCode && v.eligible
      ) || null,
    [voucherData.freeship_vouchers, selectedFreeshipCode]
  );

  const platformDiscountTotal = activePlatformVoucher?.discount_amount || 0;
  const shippingDiscountTotal = Math.min(
    activeFreeshipVoucher?.discount_amount || 0,
    shippingTotal
  );

  const grandTotal = Math.max(
    0,
    itemsSubtotal -
      shopDiscountTotal -
      platformDiscountTotal +
      Math.max(0, shippingTotal - shippingDiscountTotal)
  );

  const walletEnough = walletBalance >= grandTotal;

  const handleSaveNewAddress = async (e) => {
    e.preventDefault();
    if (
      !newAddrForm.recipient_name.trim() ||
      !newAddrForm.phone.trim() ||
      !newAddrLoc.province_name ||
      !newAddrLoc.ward_name ||
      !(newAddrLoc.street_address || '').trim()
    ) {
      toast.error('Vui lòng nhập đầy đủ họ tên, SĐT, Tỉnh/TP, Phường/Xã và địa chỉ cụ thể.');
      return;
    }

    const created = {
      id: Date.now(),
      recipient_name: newAddrForm.recipient_name.trim(),
      phone: newAddrForm.phone.trim(),
      address_line: newAddrLoc.street_address.trim(),
      ward: newAddrLoc.ward_name,
      district: '',
      city: newAddrLoc.province_name,
      is_default:
        savedAddresses.length === 0 ? true : Boolean(newAddrForm.is_default),
    };

    if (newAddrForm.save_to_profile) {
      setSavingAddress(true);
      try {
        const base = created.is_default
          ? savedAddresses.map((a) => ({ ...a, is_default: false }))
          : [...savedAddresses];
        const nextList = [...base, created];
        await authApi.updateProfile({ addresses: nextList });
        setSavedAddresses(nextList);
        toast.success('Đã lưu địa chỉ mới vào Sổ địa chỉ!');
      } catch (err) {
        toast.error(err.message);
      } finally {
        setSavingAddress(false);
      }
    }

    setSelectedAddress(created);
    setAddingNewAddress(false);
    setAddressModalOpen(false);
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddress) {
      toast.error('Vui lòng chọn hoặc thêm địa chỉ nhận hàng.');
      setAddingNewAddress(true);
      setAddressModalOpen(true);
      return;
    }

    if (paymentMethod === 'NEXUS_WALLET' && !walletEnough) {
      toast.error('Số dư Ví Nexus không đủ để thanh toán đơn hàng này.');
      return;
    }

    const flatItems = checkoutGroups.flatMap((g) =>
      g.items.map((it) => ({
        product_id: Number(it.product_id),
        variant_id: it.variant_id ? Number(it.variant_id) : null,
        quantity: Number(it.quantity),
      }))
    );

    const shopVoucherMap = {};
    for (const [sid, code] of Object.entries(selectedShopVouchers)) {
      if (code) shopVoucherMap[Number(sid)] = code;
    }

    setSubmitting(true);
    try {
      const res = await ordersApi.checkout({
        source: 'DIRECT',
        items: flatItems,
        shipping_address: {
          recipient_name: selectedAddress.recipient_name,
          phone: selectedAddress.phone,
          address_line: selectedAddress.address_line,
          ward: selectedAddress.ward || null,
          district: selectedAddress.district || null,
          city: selectedAddress.city,
        },
        payment_method: paymentMethod,
        voucher_codes: Object.keys(shopVoucherMap).length
          ? shopVoucherMap
          : null,
        platform_voucher_code: activePlatformVoucher?.code || null,
        freeship_voucher_code: activeFreeshipVoucher?.code || null,
        customer_note: customerNote.trim() || null,
      });

      if (location.state?.fromCart) {
        cart.removeSelected();
      } else if (!directItems) {
        cart.clear();
      }

      const orderNumber = res.data?.parent_order?.order_number || '';
      toast.success(
        paymentMethod === 'NEXUS_WALLET'
          ? `Thanh toán qua Ví Nexus thành công!${orderNumber ? ` Mã đơn: ${orderNumber}` : ''}`
          : `Đặt hàng thành công!${orderNumber ? ` Mã đơn: ${orderNumber}` : ''}`
      );
      navigate('/orders');
    } catch (err) {
      toast.error(err.message || 'Đặt hàng thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingProfile) return <Spinner label="Đang tải thông tin thanh toán..." />;

  if (checkoutGroups.length === 0) {
    return (
      <div className="bg-white rounded-2xl p-16 text-center shadow-sm border border-gray-100">
        <h2 className="text-xl font-bold text-gray-900">
          Chưa có sản phẩm nào để thanh toán
        </h2>
        <Link to="/" className="inline-block mt-4">
          <Button>Quay lại mua sắm</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-3 gap-6 items-start">
      {/* CỘT TRÁI (2/3) */}
      <div className="lg:col-span-2 space-y-5">
        {/* 1. Địa chỉ nhận hàng */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-brand-500 via-indigo-400 to-brand-600" />
          <div className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-brand-600 text-base">
                <MapPin className="w-5 h-5" />
                <span>Địa chỉ nhận hàng</span>
              </div>
              <div className="flex items-center gap-2">
                {savedAddresses.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAddingNewAddress(false);
                      setAddressModalOpen(true);
                    }}
                  >
                    Chọn địa chỉ khác ({savedAddresses.length})
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setAddingNewAddress(true);
                    setAddressModalOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4 mr-1" /> Thêm địa chỉ mới
                </Button>
              </div>
            </div>

            {selectedAddress ? (
              <div className="bg-gray-50/80 border border-gray-200/80 rounded-xl p-4 text-sm space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-gray-900">
                    {selectedAddress.recipient_name}
                  </span>
                  <span className="text-gray-300">|</span>
                  <span className="font-semibold text-gray-700">
                    {selectedAddress.phone}
                  </span>
                  {selectedAddress.is_default && (
                    <span className="text-[11px] font-semibold bg-brand-50 text-brand-600 border border-brand-200 px-2 py-0.5 rounded-full">
                      Mặc định
                    </span>
                  )}
                  <span className="text-[11px] text-gray-500 ml-auto">
                    Khu vực: {activeShippingZone.label}
                  </span>
                </div>
                <div className="text-gray-600">
                  {[
                    selectedAddress.address_line,
                    selectedAddress.ward,
                    selectedAddress.district,
                    selectedAddress.city,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </div>
              </div>
            ) : (
              <div className="border-2 border-dashed border-amber-200 bg-amber-50/50 rounded-xl p-5 text-center">
                <Button
                  size="sm"
                  onClick={() => {
                    setAddingNewAddress(true);
                    setAddressModalOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4 mr-1" /> Nhập địa chỉ nhận hàng
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* 2. Kiện hàng & Voucher của từng Shop */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 space-y-4">
          <div className="flex items-center gap-2 font-bold text-gray-900 text-base">
            <Store className="w-5 h-5 text-brand-600" />
            <span>Kiện hàng & Ưu đãi của Shop</span>
          </div>

          <div className="space-y-4">
            {checkoutGroups.map((group) => {
              const shopId = group.shop?.id ?? 0;
              const shopVoucherList = voucherData.shop_vouchers[shopId] || [];
              const uncollectedCount = shopVoucherList.filter(
                (v) => !v.is_collected
              ).length;
              const chosenCode = selectedShopVouchers[shopId];
              const chosenObj = shopVoucherList.find(
                (v) => v.code === chosenCode && v.eligible
              );

              return (
                <div
                  key={shopId}
                  className="border border-gray-200 rounded-xl overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100 flex justify-between items-center text-sm">
                    <div className="font-semibold text-gray-900 flex items-center gap-2">
                      <Store className="w-4 h-4 text-brand-600" />
                      <span>Shop: {group.shop?.name || 'Nexus Store'}</span>
                    </div>
                    <span className="text-xs text-gray-500">
                      Phí vận chuyển: {formatVND(shopShippingMap[shopId] || 0)}
                    </span>
                  </div>

                  <div className="p-4 divide-y divide-gray-100">
                    {(() => {
                      const shopDisc = chosenObj?.discount_amount || 0;
                      const eligProdIds = new Set(
                        (activePlatformVoucher?.eligible_product_ids || []).map(
                          Number
                        )
                      );

                      const totalEligiblePlatSubtotal =
                        activePlatformVoucher && platformDiscountTotal > 0
                          ? checkoutGroups.reduce(
                              (sum, g) =>
                                sum +
                                g.items.reduce(
                                  (s, it) =>
                                    eligProdIds.has(Number(it.product_id))
                                      ? s + it.price * it.quantity
                                      : s,
                                  0
                                ),
                              0
                            )
                          : 0;

                      let remShopDisc = shopDisc;
                      const shopItemDiscs = group.items.map((it, idx) => {
                        if (shopDisc <= 0 || group.subtotal <= 0) return 0;
                        const lineSub = it.price * it.quantity;
                        if (idx === group.items.length - 1) return remShopDisc;
                        const share = Math.floor(
                          (lineSub * shopDisc) / group.subtotal
                        );
                        remShopDisc -= share;
                        return share;
                      });

                      const eligIndices = group.items
                        .map((it, idx) =>
                          eligProdIds.has(Number(it.product_id)) ? idx : -1
                        )
                        .filter((idx) => idx !== -1);

                      const platItemDiscs = group.items.map(() => 0);
                      if (
                        activePlatformVoucher &&
                        platformDiscountTotal > 0 &&
                        totalEligiblePlatSubtotal > 0 &&
                        eligIndices.length > 0
                      ) {
                        const groupEligSub = eligIndices.reduce(
                          (s, idx) =>
                            s +
                            group.items[idx].price * group.items[idx].quantity,
                          0
                        );
                        let groupPlatAlloc = Math.round(
                          (groupEligSub * platformDiscountTotal) /
                            totalEligiblePlatSubtotal
                        );
                        eligIndices.forEach((itemIdx, pos) => {
                          if (pos === eligIndices.length - 1) {
                            platItemDiscs[itemIdx] = groupPlatAlloc;
                          } else {
                            const lineSub =
                              group.items[itemIdx].price *
                              group.items[itemIdx].quantity;
                            const share = Math.floor(
                              (lineSub * groupPlatAlloc) / groupEligSub
                            );
                            platItemDiscs[itemIdx] = share;
                            groupPlatAlloc -= share;
                          }
                        });
                      }

                      return group.items.map((it, idx) => {
                        const lineSub = it.price * it.quantity;
                        const sDisc = shopItemDiscs[idx] || 0;
                        const pDisc = platItemDiscs[idx] || 0;
                        const itemDisc = Math.min(lineSub, sDisc + pDisc);
                        const finalLinePrice = Math.max(0, lineSub - itemDisc);

                        return (
                          <div
                            key={idx}
                            className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={it.image || 'https://placehold.co/64'}
                                alt={it.name}
                                className="w-14 h-14 rounded-lg border object-cover shrink-0"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-sm font-medium text-gray-900 line-clamp-1">
                                  {it.name}
                                </div>
                                {it.variant_label && (
                                  <div className="text-xs text-gray-400">
                                    Phân loại: {it.variant_label}
                                  </div>
                                )}
                                <div className="text-xs text-gray-500">
                                  x{it.quantity}
                                </div>
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {sDisc > 0 && (
                                    <span className="text-[10px] font-medium bg-orange-50 text-orange-700 border border-orange-200 px-1.5 py-0.5 rounded">
                                      Mã Shop ({chosenObj.code}): -
                                      {formatVND(sDisc)}
                                    </span>
                                  )}
                                  {pDisc > 0 && (
                                    <span className="text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded">
                                      Mã Sàn ({activePlatformVoucher.code}): -
                                      {formatVND(pDisc)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="text-right whitespace-nowrap shrink-0">
                              {itemDisc > 0 ? (
                                <>
                                  <div className="text-xs text-gray-400 line-through">
                                    {formatVND(lineSub)}
                                  </div>
                                  <div className="text-sm font-bold text-brand-600">
                                    {formatVND(finalLinePrice)}
                                  </div>
                                  <div className="inline-block text-[10px] font-medium text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded mt-0.5">
                                    Tiết kiệm {formatVND(itemDisc)}
                                  </div>
                                </>
                              ) : (
                                <div className="text-sm font-semibold text-gray-800">
                                  {formatVND(lineSub)}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>

                  {/* Thanh Voucher của Shop */}
                  <div className="px-4 py-3 bg-orange-50/40 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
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
                          {shopVoucherList.length > 0
                            ? 'Chưa đạt điều kiện áp dụng'
                            : 'Không có mã giảm giá'}
                        </span>
                      )}
                    </div>

                    {shopVoucherList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setVoucherModalTarget(shopId)}
                        className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-0.5"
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
        </div>

        {/* 3. Nexus Voucher Sàn & Mã Miễn Phí Vận Chuyển */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-gray-900 text-base">
              <Sparkles className="w-5 h-5 text-brand-600" />
              <span>Nexus Voucher & Miễn Phí Vận Chuyển</span>
            </div>
            <button
              type="button"
              onClick={() => setVoucherModalTarget('PLATFORM')}
              className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
            >
              <span>Chọn hoặc đổi mã sàn</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div
              onClick={() => setVoucherModalTarget('PLATFORM')}
              className="p-3.5 rounded-xl border border-indigo-100 bg-indigo-50/40 cursor-pointer hover:border-indigo-300 transition flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Ticket className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900">
                    Voucher Toàn Sàn / Danh Mục
                  </div>
                  {activePlatformVoucher ? (
                    <div className="text-xs text-indigo-700 font-semibold truncate">
                      Đang dùng: {activePlatformVoucher.code} (-
                      {formatVND(activePlatformVoucher.discount_amount)})
                    </div>
                  ) : (
                    <div className="text-xs text-gray-400 truncate">
                      {voucherData.platform_vouchers.length > 0
                        ? 'Chưa có mã đủ điều kiện'
                        : 'Chưa có mã sàn khả dụng'}
                    </div>
                  )}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
            </div>

            <div
              onClick={() => setVoucherModalTarget('PLATFORM')}
              className="p-3.5 rounded-xl border border-emerald-100 bg-emerald-50/40 cursor-pointer hover:border-emerald-300 transition flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-gray-900">
                    Mã Miễn Phí Vận Chuyển
                  </div>
                  {activeFreeshipVoucher ? (
                    <div className="text-xs text-emerald-700 font-semibold truncate">
                      Đang dùng: {activeFreeshipVoucher.code} (-
                      {formatVND(shippingDiscountTotal)})
                    </div>
                  ) : (
                    <div className="text-xs text-gray-400 truncate">
                      {voucherData.freeship_vouchers.length > 0
                        ? 'Chưa có mã đủ điều kiện'
                        : 'Chưa có mã Freeship khả dụng'}
                    </div>
                  )}
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
            </div>
          </div>
        </div>

        {/* 4. Phương thức thanh toán (Có Ví Nexus của sàn) */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 space-y-4">
          <div className="flex items-center gap-2 font-bold text-gray-900 text-base">
            <CreditCard className="w-5 h-5 text-brand-600" />
            <span>Phương thức thanh toán & Ghi chú</span>
          </div>

          {/* Thẻ chọn Ví Nexus nổi bật */}
          <div
            onClick={() => {
              if (walletEnough) {
                setPaymentMethod('NEXUS_WALLET');
              } else {
                toast.error(
                  `Số dư Ví Nexus hiện tại (${formatVND(walletBalance)}) không đủ. Vui lòng nạp thêm tiền!`
                );
              }
            }}
            className={`p-4 rounded-2xl border-2 transition flex flex-wrap items-center justify-between gap-3 ${
              paymentMethod === 'NEXUS_WALLET'
                ? 'border-emerald-600 bg-emerald-50/50 shadow-sm cursor-pointer'
                : walletEnough
                ? 'border-emerald-200 bg-emerald-50/20 hover:border-emerald-400 cursor-pointer'
                : 'border-gray-200 bg-gray-50/80 opacity-85 cursor-not-allowed'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-gray-900">
                    Ví Nexus (Tài khoản Ví của Sàn)
                  </span>
                  <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
                    Số dư: {formatVND(walletBalance)}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  {walletEnough
                    ? 'Thanh toán tức thì bằng số dư Ví Nexus — xác nhận đơn ngay lập tức.'
                    : `Còn thiếu ${formatVND(grandTotal - walletBalance)} để thanh toán đơn này.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!walletEnough && (
                <Link
                  to="/profile/wallet"
                  onClick={(e) => e.stopPropagation()}
                  className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold transition"
                >
                  + Nạp tiền ngay
                </Link>
              )}
              {paymentMethod === 'NEXUS_WALLET' && (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {OTHER_PAYMENT_METHODS.map((pm) => {
              const active = paymentMethod === pm.code;
              return (
                <button
                  key={pm.code}
                  type="button"
                  onClick={() => setPaymentMethod(pm.code)}
                  className={`p-3.5 rounded-xl border text-left transition ${
                    active
                      ? 'border-brand-600 bg-brand-50/40 ring-1 ring-brand-600/20'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-gray-900">
                      {pm.title}
                    </span>
                    {active && (
                      <CheckCircle2 className="w-4 h-4 text-brand-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                    {pm.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div>
            <label className="label">Lời nhắn cho Người bán (Tùy chọn)</label>
            <input
              type="text"
              className="input"
              placeholder="VD: Giao giờ hành chính, gọi trước khi giao..."
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* CỘT PHẢI (1/3): TÓM TẮT ĐƠN HÀNG */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 space-y-4 sticky top-24">
        <h2 className="text-lg font-bold text-gray-900">Tóm tắt đơn hàng</h2>

        <div className="space-y-2.5 text-sm">
          <div className="flex justify-between text-gray-600">
            <span>Tạm tính tiền hàng</span>
            <span className="font-medium text-gray-900">
              {formatVND(itemsSubtotal)}
            </span>
          </div>

          <div className="flex justify-between text-gray-600">
            <span>Phí vận chuyển ({checkoutGroups.length} Shop)</span>
            <span className="font-medium text-gray-900">
              {formatVND(shippingTotal)}
            </span>
          </div>

          {shopDiscountTotal > 0 && (
            <div className="flex justify-between text-orange-600">
              <span>Voucher của Shop</span>
              <span className="font-semibold">
                -{formatVND(shopDiscountTotal)}
              </span>
            </div>
          )}

          {platformDiscountTotal > 0 && (
            <div className="flex justify-between text-indigo-600">
              <span>Voucher Sàn / Danh mục</span>
              <span className="font-semibold">
                -{formatVND(platformDiscountTotal)}
              </span>
            </div>
          )}

          {shippingDiscountTotal > 0 && (
            <div className="flex justify-between text-emerald-600">
              <span>Giảm phí vận chuyển</span>
              <span className="font-semibold">
                -{formatVND(shippingDiscountTotal)}
              </span>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-gray-100 flex items-baseline justify-between">
          <span className="font-bold text-gray-900">Tổng thanh toán</span>
          <span className="text-2xl font-bold text-brand-600">
            {formatVND(grandTotal)}
          </span>
        </div>

        <Button
          size="lg"
          className="w-full"
          isLoading={submitting}
          onClick={handlePlaceOrder}
        >
          {paymentMethod === 'NEXUS_WALLET'
            ? `Thanh toán Ví Nexus (${formatVND(grandTotal)})`
            : 'Đặt Hàng'}
        </Button>

        <div className="flex items-center justify-center gap-1.5 text-xs text-emerald-600 pt-1">
          <ShieldCheck className="w-4 h-4" />
          <span>Tiền của bạn được giữ an toàn trên Escrow</span>
        </div>
      </div>

      {/* MODAL CHỌN / THU THẬP VOUCHER */}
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

      {/* MODAL CHỌN / THÊM ĐỊA CHỈ (2 CẤP HÀNH CHÍNH MỚI) */}
      {addressModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b flex items-center justify-between">
              <h3 className="font-bold text-gray-900 text-lg">
                {addingNewAddress
                  ? 'Thêm địa chỉ nhận hàng mới'
                  : 'Chọn địa chỉ nhận hàng'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setAddressModalOpen(false);
                  setAddingNewAddress(false);
                }}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!addingNewAddress ? (
              <div className="p-6 space-y-3 overflow-y-auto">
                {savedAddresses.map((addr) => {
                  const isPicked = selectedAddress?.id === addr.id;
                  return (
                    <div
                      key={addr.id}
                      onClick={() => {
                        setSelectedAddress(addr);
                        setAddressModalOpen(false);
                      }}
                      className={`p-4 rounded-xl border cursor-pointer transition flex items-start justify-between gap-3 ${
                        isPicked
                          ? 'border-brand-600 bg-brand-50/40'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <div className="space-y-1 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-gray-900">
                            {addr.recipient_name}
                          </span>
                          <span className="text-gray-300">|</span>
                          <span className="text-gray-700 font-medium">
                            {addr.phone}
                          </span>
                          {addr.is_default && (
                            <span className="text-[11px] font-semibold bg-brand-600 text-white px-2 py-0.5 rounded-full">
                              Mặc định
                            </span>
                          )}
                        </div>
                        <div className="text-gray-600">
                          {[addr.address_line, addr.ward, addr.district, addr.city]
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </div>
                      {isPicked && (
                        <CheckCircle2 className="w-5 h-5 text-brand-600 shrink-0 mt-0.5" />
                      )}
                    </div>
                  );
                })}
                <div className="pt-2 flex justify-between">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setAddingNewAddress(true)}
                  >
                    <Plus className="w-4 h-4 mr-1" /> Thêm địa chỉ mới
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAddressModalOpen(false)}
                  >
                    Đóng
                  </Button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSaveNewAddress}
                className="p-6 space-y-4 overflow-y-auto"
              >
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">Tên người nhận *</label>
                    <input
                      className="input"
                      value={newAddrForm.recipient_name}
                      onChange={(e) =>
                        setNewAddrForm({
                          ...newAddrForm,
                          recipient_name: e.target.value,
                        })
                      }
                      required
                    />
                  </div>
                  <div>
                    <label className="label">Số điện thoại *</label>
                    <input
                      className="input"
                      value={newAddrForm.phone}
                      onChange={(e) =>
                        setNewAddrForm({ ...newAddrForm, phone: e.target.value })
                      }
                      required
                    />
                  </div>
                </div>

                <VietnamAddressPicker
                  value={newAddrLoc}
                  onChange={setNewAddrLoc}
                />

                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={newAddrForm.save_to_profile}
                    onChange={(e) =>
                      setNewAddrForm({
                        ...newAddrForm,
                        save_to_profile: e.target.checked,
                      })
                    }
                  />
                  <span>Lưu vào Sổ địa chỉ cá nhân</span>
                </label>
                <div className="pt-2 flex justify-end gap-2">
                  {savedAddresses.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setAddingNewAddress(false)}
                    >
                      Quay lại
                    </Button>
                  )}
                  <Button type="submit" isLoading={savingAddress}>
                    Hoàn thành & Chọn địa chỉ này
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}