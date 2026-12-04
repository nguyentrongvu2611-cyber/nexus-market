import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
} from 'lucide-react';
import { catalogApi } from '../api/catalog';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Button';
import Spinner from '../components/Spinner';
import { formatVND, getThumbUrl } from '../utils/format';

export default function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const cart = useCart();
  const toast = useToast();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);

  const [activeImage, setActiveImage] = useState('');
  const [hoverImage, setHoverImage] = useState('');
  const [selectedOptions, setSelectedOptions] = useState({});
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    setLoading(true);
    catalogApi
      .product(id)
      .then((res) => {
        const p = res.data;
        setProduct(p);
        setActiveImage(p?.image_urls?.[0] || p?.variants?.[0]?.image_url || '');
        setSelectedOptions({});
        setQuantity(1);
      })
      .catch((err) => toast.error(err.message || 'Không tìm thấy sản phẩm.'))
      .finally(() => setLoading(false));
  }, [id, toast]);

  const attributes = product?.attributes || [];
  const variants = product?.variants || [];

  // Map ảnh đại diện cho từng giá trị ở Nhóm 1 (VD: Màu Đen -> ảnh áo đen)
  const optionImageMap = useMemo(() => {
    if (!attributes.length) return {};
    const firstAttrName = attributes[0].name;
    const map = {};
    for (const v of variants) {
      const optVal = v.option_values?.[firstAttrName];
      if (optVal && v.image_url && !map[optVal]) {
        map[optVal] = v.image_url;
      }
    }
    return map;
  }, [attributes, variants]);

  // Tìm biến thể SKU khớp với các lựa chọn hiện tại
  const matchedVariant = useMemo(() => {
    if (!variants.length) return null;
    if (!attributes.length) return variants[0];
    const allSelected = attributes.every((a) => selectedOptions[a.name]);
    if (!allSelected) return null;
    return (
      variants.find((v) =>
        attributes.every(
          (a) => v.option_values?.[a.name] === selectedOptions[a.name]
        )
      ) || null
    );
  }, [attributes, variants, selectedOptions]);

  // Kiểm tra 1 lựa chọn có còn hàng với các lựa chọn khác đang chọn hay không
  const isOptionAvailable = (attrName, optVal) => {
    return variants.some((v) => {
      if (v.option_values?.[attrName] !== optVal) return false;
      const otherMatch = Object.entries(selectedOptions).every(
        ([k, val]) => k === attrName || !val || v.option_values?.[k] === val
      );
      return otherMatch && (v.available_quantity ?? v.stock_quantity) > 0;
    });
  };

  const handleSelectOption = (attrName, optVal, isFirstTier) => {
    setSelectedOptions((prev) => {
      const next = { ...prev };
      if (next[attrName] === optVal) {
        delete next[attrName];
      } else {
        next[attrName] = optVal;
      }
      return next;
    });
    if (isFirstTier && optionImageMap[optVal]) {
      setActiveImage(optionImageMap[optVal]);
    }
    setQuantity(1);
  };

  const displayImage = hoverImage || activeImage || product?.image_urls?.[0];
  const displayPrice = matchedVariant
    ? matchedVariant.sale_price || matchedVariant.price_amount
    : product?.price_amount || 0;
  const maxStock = matchedVariant
    ? matchedVariant.available_quantity ?? matchedVariant.stock_quantity
    : product?.available_quantity ?? product?.stock_quantity ?? 0;

  const ensureVariantSelected = () => {
    if (attributes.length > 0 && !matchedVariant) {
      toast.error(
        `Vui lòng chọn đầy đủ ${attributes.map((a) => a.name).join(' và ')}.`
      );
      return false;
    }
    if (maxStock <= 0) {
      toast.error('Phân loại này hiện đã hết hàng.');
      return false;
    }
    return true;
  };

  const handleAddToCart = () => {
    if (!ensureVariantSelected()) return;
    cart.add(product, quantity, matchedVariant || variants[0]);
    toast.success('Đã thêm sản phẩm vào giỏ hàng!');
  };

  const handleBuyNow = () => {
    if (!ensureVariantSelected()) return;
    cart.add(product, quantity, matchedVariant || variants[0]);
    navigate('/checkout');
  };

  if (loading) return <Spinner label="Đang tải chi tiết sản phẩm..." />;
  if (!product) {
    return (
      <div className="bg-white rounded-2xl p-12 text-center text-gray-500">
        Sản phẩm không tồn tại hoặc đã bị gỡ bỏ.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 grid md:grid-cols-12 gap-8">
        {/* CỘT TRÁI: ẢNH LỚN + THUMBNAILS */}
        <div className="md:col-span-5 space-y-3">
          <div className="aspect-square rounded-2xl bg-gray-100 border border-gray-100 overflow-hidden">
            {displayImage ? (
              <img
                src={displayImage}
                alt={product.name}
                className="w-full h-full object-cover transition-all duration-200"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-gray-400">
                Chưa có ảnh
              </div>
            )}
          </div>

          {product.image_urls?.length > 1 && (
            <div className="grid grid-cols-5 gap-2">
              {product.image_urls.map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onMouseEnter={() => setHoverImage(url)}
                  onMouseLeave={() => setHoverImage('')}
                  onClick={() => setActiveImage(url)}
                  className={`aspect-square rounded-lg overflow-hidden border-2 transition ${
                    activeImage === url
                      ? 'border-brand-600'
                      : 'border-transparent hover:border-gray-300'
                  }`}
                >
                  <img
                    src={getThumbUrl(url)}
                    alt=""
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* CỘT PHẢI: THÔNG TIN & CHỌN PHÂN LOẠI */}
        <div className="md:col-span-7 flex flex-col justify-between space-y-6">
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 leading-snug">
                {product.name}
              </h1>
              <div className="mt-2 flex items-center gap-4 text-xs text-gray-500">
                <span>
                  Mã SP: <b className="font-mono">{product.nexus_code}</b>
                </span>
                {product.brand_name && (
                  <span>
                    Thương hiệu: <b className="text-gray-800">{product.brand_name}</b>
                  </span>
                )}
              </div>
            </div>

            <div className="bg-gray-50 rounded-xl p-4">
              <div className="text-3xl font-bold text-brand-600">
                {formatVND(displayPrice)}
              </div>
            </div>

            <div className="space-y-2 text-sm text-gray-600">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-emerald-600" />
                <span>Giao hàng toàn quốc — Hỗ trợ đồng kiểm</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-brand-600" />
                <span>Đảm bảo hoàn tiền 100% trong 7 ngày nếu sản phẩm lỗi</span>
              </div>
            </div>

            {/* CÁC NHÓM PHÂN LOẠI (MÀU SẮC / KÍCH CỠ / DUNG LƯỢNG) */}
            {attributes.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-gray-100">
                {attributes.map((attr, tierIdx) => {
                  const isFirstTier = tierIdx === 0;
                  return (
                    <div key={attr.id || attr.name} className="flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
                      <span className="text-sm font-medium text-gray-500 sm:w-28 shrink-0 pt-1.5">
                        {attr.name}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(attr.options || []).map((optVal) => {
                          const selected = selectedOptions[attr.name] === optVal;
                          const available = isOptionAvailable(attr.name, optVal);
                          const optImg = isFirstTier ? optionImageMap[optVal] : null;

                          return (
                            <button
                              key={optVal}
                              type="button"
                              disabled={!available}
                              onMouseEnter={() => {
                                if (optImg) setHoverImage(optImg);
                              }}
                              onMouseLeave={() => setHoverImage('')}
                              onClick={() =>
                                handleSelectOption(attr.name, optVal, isFirstTier)
                              }
                              className={`relative flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium transition ${
                                selected
                                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                                  : available
                                  ? 'border-gray-200 bg-white text-gray-700 hover:border-brand-400'
                                  : 'border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed line-through'
                              }`}
                            >
                              {optImg && (
                                <img
                                  src={getThumbUrl(optImg)}
                                  alt={optVal}
                                  className="w-6 h-6 rounded object-cover"
                                />
                              )}
                              <span>{optVal}</span>
                              {selected && (
                                <Check className="w-3.5 h-3.5 text-brand-600" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* SỐ LƯỢNG */}
            <div className="flex items-center gap-4 pt-2">
              <span className="text-sm font-medium text-gray-500 w-28">
                Số lượng
              </span>
              <div className="flex items-center border border-gray-300 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="px-3 py-1.5 hover:bg-gray-100 text-gray-600"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min="1"
                  max={Math.max(1, maxStock)}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(
                      Math.max(
                        1,
                        Math.min(maxStock || 1, Number(e.target.value) || 1)
                      )
                    )
                  }
                  className="w-14 text-center text-sm font-semibold focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) => Math.min(maxStock || 1, q + 1))
                  }
                  className="px-3 py-1.5 hover:bg-gray-100 text-gray-600"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <span className="text-xs text-gray-500">
                {maxStock > 0 ? `${maxStock} sản phẩm có sẵn` : 'Hết hàng'}
              </span>
            </div>
          </div>

          {/* NÚT MUA */}
          <div className="flex flex-wrap gap-3 pt-4 border-t border-gray-100">
            <Button
              size="lg"
              variant="outline"
              className="flex-1 border-brand-600 text-brand-600 hover:bg-brand-50"
              onClick={handleAddToCart}
            >
              <ShoppingCart className="w-5 h-5 mr-2" /> Thêm vào giỏ hàng
            </Button>
            <Button size="lg" className="flex-1" onClick={handleBuyNow}>
              Mua ngay
            </Button>
          </div>
        </div>
      </div>
      {/* THÔNG SỐ KỸ THUẬT SẢN PHẨM */}
      {(product.specifications?.length > 0 || product.category_name || product.brand_name) && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-4">
          <h2 className="font-bold text-lg text-gray-900 bg-gray-50 px-4 py-2.5 rounded-xl">
            Thông số kỹ thuật sản phẩm
          </h2>
          <div className="grid sm:grid-cols-2 gap-x-8 gap-y-2.5 px-2 text-sm">
            {product.category_name && (
              <div className="flex gap-4 py-1 border-b border-gray-50">
                <span className="text-gray-500 w-40 shrink-0">Danh mục</span>
                <span className="text-brand-600 font-medium">{product.category_name}</span>
              </div>
            )}
            {product.brand_name && (
              <div className="flex gap-4 py-1 border-b border-gray-50">
                <span className="text-gray-500 w-40 shrink-0">Thương hiệu</span>
                <span className="text-gray-900">{product.brand_name}</span>
              </div>
            )}
            <div className="flex gap-4 py-1 border-b border-gray-50">
              <span className="text-gray-500 w-40 shrink-0">Kho hàng</span>
              <span className="text-gray-900">
                {product.available_quantity > 0 ? `Còn ${product.available_quantity} sản phẩm` : 'Hết hàng'}
              </span>
            </div>
            {(product.specifications || []).map((s, idx) => (
              <div key={idx} className="flex gap-4 py-1 border-b border-gray-50">
                <span className="text-gray-500 w-40 shrink-0">{s.label}</span>
                <span className="text-gray-900">{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* HƯỚNG DẪN CHỌN KÍCH CỠ */}
      {product.size_guide?.rows?.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-4">
          <h2 className="font-bold text-lg text-gray-900 bg-gray-50 px-4 py-2.5 rounded-xl">
            Hướng dẫn chọn kích cỡ
          </h2>
          <div className="border rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-center">
              <thead className="bg-gray-50 text-gray-700 border-b font-semibold">
                <tr>
                  {(product.size_guide.columns || []).map((col, idx) => (
                    <th key={idx} className="px-4 py-3">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {product.size_guide.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-gray-50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-4 py-2.5 ${cIdx === 0 ? 'font-bold text-gray-900' : 'text-gray-600'}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-gray-400">
            * Kích thước có thể chênh lệch 1–2 cm tùy phương pháp đo.
          </p>
        </div>
      )}
      
      {/* THÔNG TIN SHOP & MÔ TẢ */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center font-bold">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <div className="font-bold text-gray-900">
              {product.shop?.name || 'Gian hàng Nexus'}
            </div>
            <div className="text-xs text-gray-500">Gian hàng đối tác đã xác thực</div>
          </div>
        </div>
        {(product.shop?.id || product.shop_id) && (
            <Link
              to={`/shops/${product.shop?.id || product.shop_id}`}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 border border-brand-200 hover:bg-brand-50 px-4 py-2 rounded-xl transition"
            >
              <Store className="w-4 h-4" /> Xem Shop
            </Link>
          )}
      </div>
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-3">
        <h2 className="font-bold text-lg text-gray-900">Mô tả sản phẩm</h2>
        <div className="text-sm text-gray-700 whitespace-pre-line leading-relaxed">
          {product.description || 'Chưa có mô tả chi tiết cho sản phẩm này.'}
        </div>
      </div>
    </div>
  );
}