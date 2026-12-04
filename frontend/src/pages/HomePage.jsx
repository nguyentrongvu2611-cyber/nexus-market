import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Flame, ChevronRight, Star, Tag } from 'lucide-react';
import { catalogApi } from '../api/catalog';
import { formatVND } from '../utils/format';
import { Skeleton } from '../components/Skeleton';
import { Button } from '../components/ui/Button';

export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = searchParams.get('q') || '';
  const selectedCat = searchParams.get('category_id') || '';

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    catalogApi
      .categories()
      .then((res) => setCategories(res.data || []))
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    setLoading(true);
    catalogApi
      .products({
        limit: 24,
        q: query || undefined,
        category_id: selectedCat || undefined,
      })
      .then((res) => setProducts(res.data || []))
      .catch(() => setProducts([]))
      .finally(() => setLoading(false));
  }, [query, selectedCat]);

  const handleSelectCategory = (catId) => {
    const next = new URLSearchParams(searchParams);
    if (!catId || String(catId) === selectedCat) {
      next.delete('category_id');
    } else {
      next.set('category_id', String(catId));
    }
    setSearchParams(next);
  };

  return (
    <div className="space-y-8">
      {/* Banner chính khi ở trang chủ */}
      {!query && !selectedCat && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 h-[280px] md:h-[360px]">
          <div className="md:col-span-3 rounded-2xl bg-gradient-to-r from-brand-600 to-brand-800 relative overflow-hidden flex items-center p-8 md:p-12 shadow-lg">
            <div className="relative z-10 max-w-lg">
              <span className="bg-white/20 text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                Sàn TMĐT Đa Gian Hàng
              </span>
              <h1 className="text-3xl md:text-5xl font-extrabold text-white mt-4 leading-tight">
                Mua Sắm Thông Minh <br /> Thanh Toán An Toàn
              </h1>
              <p className="text-brand-100 mt-3 mb-6 text-sm md:text-base">
                Bảo vệ người mua 100% qua hệ thống ký quỹ Escrow, đối soát minh bạch 3 bên.
              </p>
              <a href="#products-section">
                <Button
                  size="lg"
                  className="bg-white text-brand-700 hover:bg-gray-100 font-bold"
                >
                  Khám phá ngay
                </Button>
              </a>
            </div>
          </div>

          <div className="hidden md:flex flex-col gap-4">
            <div className="flex-1 bg-white rounded-2xl p-5 shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center shrink-0">
                <Star className="w-6 h-6" />
              </div>
              <div>
                <div className="font-bold text-gray-800">Shop Xác Thực KYC</div>
                <div className="text-xs text-gray-500">
                  Kiểm duyệt pháp lý chặt chẽ
                </div>
              </div>
            </div>
            <div className="flex-1 bg-white rounded-2xl p-5 shadow-sm border border-gray-100 flex items-center gap-4">
              <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center shrink-0">
                <Flame className="w-6 h-6" />
              </div>
              <div>
                <div className="font-bold text-gray-800">Bảo vệ Escrow</div>
                <div className="text-xs text-gray-500">
                  Hoàn tiền 100% nếu có tranh chấp
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Danh mục sản phẩm từ DB */}
      {categories.length > 0 && (
        <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
          <div className="font-bold text-gray-700 uppercase tracking-wide text-xs mb-3 flex items-center gap-2">
            <Tag className="w-4 h-4 text-brand-600" /> Danh mục ngành hàng
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleSelectCategory('')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                !selectedCat
                  ? 'bg-brand-600 text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              Tất cả
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => handleSelectCategory(cat.id)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                  String(cat.id) === selectedCat
                    ? 'bg-brand-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lưới sản phẩm */}
      <div
        id="products-section"
        className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100"
      >
        <div className="flex items-center justify-between mb-5 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2">
            {query ? (
              <h2 className="text-xl font-bold text-gray-800">
                Kết quả tìm kiếm: "{query}"
              </h2>
            ) : (
              <>
                <Flame className="text-accent-500 w-6 h-6 fill-accent-500" />
                <h2 className="text-xl font-bold text-gray-800 uppercase">
                  Gợi ý hôm nay
                </h2>
              </>
            )}
          </div>
          {(query || selectedCat) && (
            <Link
              to="/"
              className="text-brand-600 text-sm font-medium flex items-center hover:underline"
            >
              Xem tất cả <ChevronRight className="w-4 h-4" />
            </Link>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-64 rounded-xl" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-gray-400 mb-2">
              Không tìm thấy sản phẩm nào đang mở bán.
            </div>
            <Link to="/" className="text-brand-600 font-medium hover:underline">
              Quay lại danh sách đầy đủ
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
            {products.map((product) => (
              <Link
                to={`/products/${product.id}`}
                key={product.id}
                className="group bg-white flex flex-col border border-gray-100 hover:border-brand-500 transition-all rounded-xl p-2.5 hover:shadow-md"
              >
                <div className="aspect-square rounded-lg overflow-hidden bg-gray-50">
                  <img
                    src={product.image_urls?.[0] || 'https://placehold.co/400'}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="mt-3 flex-1 flex flex-col">
                  <div className="text-[11px] text-gray-400 truncate">
                    {product.shop?.name}
                  </div>
                  <h3 className="text-sm font-medium text-gray-800 line-clamp-2 mt-0.5 leading-snug">
                    {product.name}
                  </h3>
                  <div className="mt-auto pt-3 flex items-center justify-between">
                    <span className="text-brand-600 font-bold text-base">
                      {formatVND(product.price_amount)}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      Kho: {product.available_quantity ?? product.stock_quantity}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}