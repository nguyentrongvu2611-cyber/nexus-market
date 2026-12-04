import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Calendar,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Package,
  Search,
  ShieldCheck,
  Store,
} from 'lucide-react';
import client from '../api/client';
import { formatDate, formatVND } from '../utils/format';
import { Skeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';
import ShopVoucherBar from '../components/ShopVoucherBar';

export default function ShopDetailPage() {
  const { id } = useParams();
  const shopId = Number(id);

  const [loading, setLoading] = useState(true);
  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [searchKw, setSearchKw] = useState('');
  const [sortBy, setSortBy] = useState('NEWEST');

  useEffect(() => {
    let mounted = true;
    setLoading(true);

    Promise.all([
      client.get(`/shops/${shopId}`).catch(() => ({ data: null })),
      client
        .get('/products', { params: { shop_id: shopId, limit: 100 } })
        .catch(() => ({ data: [] })),
    ])
      .then(([shopRes, prodRes]) => {
        if (!mounted) return;
        const rawList = Array.isArray(prodRes.data)
          ? prodRes.data
          : prodRes.data?.items || [];
        // Lọc dự phòng theo shop_id nếu backend trả về danh sách chung
        const shopProducts = rawList.filter(
          (p) => Number(p.shop_id || p.shop?.id) === shopId
        );

        let shopInfo = shopRes.data;
        if (!shopInfo && shopProducts.length > 0 && shopProducts[0].shop) {
          shopInfo = {
            ...shopProducts[0].shop,
            status: 'APPROVED',
            product_count: shopProducts.length,
          };
        }

        setShop(shopInfo);
        setProducts(shopProducts);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [shopId]);

  const filteredProducts = useMemo(() => {
    const kw = searchKw.trim().toLowerCase();
    let list = products.filter((p) =>
      !kw ? true : (p.name || '').toLowerCase().includes(kw)
    );

    const getPrice = (p) => {
      const v = p.variants?.[0];
      if (!v) return p.min_price || p.price_amount || 0;
      return v.sale_price && v.sale_price > 0 ? v.sale_price : v.price_amount;
    };

    if (sortBy === 'PRICE_ASC') {
      list = [...list].sort((a, b) => getPrice(a) - getPrice(b));
    } else if (sortBy === 'PRICE_DESC') {
      list = [...list].sort((a, b) => getPrice(b) - getPrice(a));
    }
    return list;
  }, [products, searchKw, sortBy]);

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-48 w-full rounded-2xl" />
        <Skeleton className="h-20 w-full rounded-2xl" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (!shop) {
    return (
      <div className="bg-white rounded-2xl p-16 text-center shadow-sm border border-gray-100 space-y-3">
        <Store className="w-14 h-14 text-gray-300 mx-auto" />
        <h2 className="text-xl font-bold text-gray-900">
          Không tìm thấy gian hàng
        </h2>
        <p className="text-sm text-gray-500">
          Gian hàng này không tồn tại hoặc đã tạm ngừng hoạt động.
        </p>
        <Link to="/" className="inline-block pt-2">
          <Button>Quay lại Trang chủ</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. BANNER & THÔNG TIN TỔNG QUAN SHOP */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="h-32 sm:h-40 bg-gradient-to-r from-brand-700 via-indigo-600 to-cyan-600 relative">
          {shop.banner_url && (
            <img
              src={shop.banner_url}
              alt={shop.name}
              className="w-full h-full object-cover opacity-80"
            />
          )}
        </div>

        <div className="px-6 pb-6 -mt-10 relative">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white p-1 shadow-lg border border-gray-100 shrink-0 overflow-hidden flex items-center justify-center">
                {shop.logo_url ? (
                  <img
                    src={shop.logo_url}
                    alt={shop.name}
                    className="w-full h-full object-cover rounded-xl"
                  />
                ) : (
                  <div className="w-full h-full rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center font-extrabold text-2xl">
                    {(shop.name || 'S').charAt(0).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="pb-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900">
                    {shop.name}
                  </h1>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Shop Xác Thực KYC
                  </span>
                </div>
                {shop.description && (
                  <p className="text-xs sm:text-sm text-gray-600 max-w-2xl line-clamp-2">
                    {shop.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('open-shop-chat', {
                      detail: { shopId: shop.id, shopName: shop.name },
                    })
                  )
                }
              >
                <MessageCircle className="w-4 h-4 mr-1.5 text-brand-600" />
                Chat với Shop
              </Button>
            </div>
          </div>

          {/* Các chỉ số thông tin Shop */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-gray-100 text-xs">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                <Package className="w-4 h-4" />
              </div>
              <div>
                <div className="text-gray-400">Sản phẩm</div>
                <div className="font-bold text-sm text-gray-900">
                  {shop.product_count ?? products.length} sản phẩm
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-gray-400">Bảo vệ thanh toán</div>
                <div className="font-bold text-sm text-emerald-700">
                  Ký quỹ Escrow 100%
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-gray-400">Khu vực</div>
                <div className="font-bold text-sm text-gray-900 truncate">
                  {shop.city || shop.address || 'Việt Nam'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <div className="text-gray-400">Tham gia</div>
                <div className="font-bold text-sm text-gray-900">
                  {shop.created_at ? formatDate(shop.created_at) : 'Đối tác 2026'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. MÃ GIẢM GIÁ CỦA SHOP */}
      <ShopVoucherBar shopId={shopId} />

      {/* 3. DANH SÁCH SẢN PHẨM CỦA SHOP */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="font-bold text-gray-900 text-base">
            Tất cả sản phẩm của Shop ({filteredProducts.length})
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchKw}
                onChange={(e) => setSearchKw(e.target.value)}
                placeholder="Tìm trong Shop này..."
                className="pl-9 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 focus:border-brand-500 focus:outline-none w-52"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs rounded-xl border border-gray-200 px-3 py-1.5 bg-white text-gray-700 focus:border-brand-500 focus:outline-none"
            >
              <option value="NEWEST">Mới nhất</option>
              <option value="PRICE_ASC">Giá: Thấp đến Cao</option>
              <option value="PRICE_DESC">Giá: Cao đến Thấp</option>
            </select>
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="py-16 text-center text-sm text-gray-400">
            Shop chưa có sản phẩm phù hợp với từ khóa tìm kiếm.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filteredProducts.map((product) => {
              const firstVar = product.variants?.[0];
              const price = firstVar
                ? firstVar.sale_price && firstVar.sale_price > 0
                  ? firstVar.sale_price
                  : firstVar.price_amount
                : product.min_price || product.price_amount || 0;
              const origPrice =
                firstVar?.sale_price &&
                firstVar.sale_price > 0 &&
                firstVar.price_amount > firstVar.sale_price
                  ? firstVar.price_amount
                  : null;
              const thumb =
                product.image_urls?.[0] ||
                firstVar?.image_url ||
                'https://placehold.co/300';

              return (
                <Link
                  key={product.id}
                  to={`/products/${product.id}`}
                  className="group bg-white rounded-2xl border border-gray-100 hover:border-brand-300 hover:shadow-md transition overflow-hidden flex flex-col"
                >
                  <div className="aspect-square bg-gray-50 overflow-hidden">
                    <img
                      src={thumb}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  </div>
                  <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                    <div className="text-xs sm:text-sm font-medium text-gray-800 line-clamp-2 group-hover:text-brand-600 transition">
                      {product.name}
                    </div>
                    <div>
                      <div className="text-sm sm:text-base font-bold text-brand-600">
                        {formatVND(price)}
                      </div>
                      {origPrice && (
                        <div className="text-[11px] text-gray-400 line-through">
                          {formatVND(origPrice)}
                        </div>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}