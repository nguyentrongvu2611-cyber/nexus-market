import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { catalogApi } from '../../api/catalog';
import { sellerApi } from '../../api/seller';
import { uploadFile } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import { getThumbUrl } from '../../utils/format';

// Gợi ý nhanh nhóm phân loại theo ngành hàng
const INDUSTRY_PRESETS = [
  {
    label: 'Quần áo (Màu + Size)',
    keywords: ['áo', 'quần', 'váy', 'thời trang', 'đồ bộ', 'jacket', 'hoodie'],
    tier1: { name: 'Màu sắc', options: ['Đen', 'Trắng'] },
    tier2: { name: 'Kích cỡ', options: ['S', 'M', 'L', 'XL'] },
  },
  {
    label: 'Giày dép (Màu + Size)',
    keywords: ['giày', 'dép', 'sandal', 'sneaker', 'boot'],
    tier1: { name: 'Màu sắc', options: ['Đen', 'Trắng'] },
    tier2: { name: 'Size giày', options: ['38', '39', '40', '41', '42'] },
  },
  {
    label: 'Điện thoại (Màu + Dung lượng)',
    keywords: ['điện thoại', 'iphone', 'samsung', 'tablet', 'ipad', 'di động'],
    tier1: { name: 'Màu sắc', options: ['Titan Tự Nhiên', 'Đen'] },
    tier2: { name: 'Dung lượng', options: ['128GB', '256GB', '512GB'] },
  },
  {
    label: 'Laptop (Màu + Cấu hình)',
    keywords: ['laptop', 'macbook', 'máy tính', 'pc'],
    tier1: { name: 'Màu sắc', options: ['Bạc', 'Xám không gian'] },
    tier2: { name: 'Cấu hình', options: ['8GB/256GB', '16GB/512GB'] },
  },
  {
    label: 'Mỹ phẩm (Loại + Dung tích)',
    keywords: ['mỹ phẩm', 'son', 'kem', 'serum', 'sữa rửa mặt', 'nước hoa', 'làm đẹp'],
    tier1: { name: 'Phân loại', options: ['Bản thường', 'Bản cấp ẩm'] },
    tier2: { name: 'Dung tích', options: ['30ml', '50ml', '100ml'] },
  },
  {
    label: 'Thực phẩm (Vị + Trọng lượng)',
    keywords: ['thực phẩm', 'đồ ăn', 'bánh', 'kẹo', 'trà', 'cà phê', 'ăn vặt'],
    tier1: { name: 'Hương vị', options: ['Truyền thống', 'Cay'] },
    tier2: { name: 'Trọng lượng', options: ['250g', '500g', '1kg'] },
  },
  {
    label: 'Phụ kiện ĐT (Màu + Dòng máy)',
    keywords: ['ốp lưng', 'phụ kiện', 'cường lực', 'tai nghe', 'sạc'],
    tier1: { name: 'Màu sắc', options: ['Trong suốt', 'Đen nhám'] },
    tier2: { name: 'Dòng máy', options: ['iPhone 14', 'iPhone 15', 'iPhone 16'] },
  },
];

export default function CreateProductPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [categories, setCategories] = useState([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadingOptIdx, setUploadingOptIdx] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const { id } = useParams();
  const isEdit = Boolean(id);

  const [specs, setSpecs] = useState([
    { label: 'Chất liệu', value: '' },
    { label: 'Xuất xứ', value: 'Việt Nam' },
    { label: 'Phong cách', value: '' },
    { label: 'Gửi từ', value: 'TP. Hồ Chí Minh' },
  ]);
  const [enableSizeGuide, setEnableSizeGuide] = useState(false);
  const [sizeGuide, setSizeGuide] = useState({
    columns: ['Size', 'Chiều rộng (cm)', 'Vai (cm)', 'Chiều dài (cm)', 'Chiều cao (cm)', 'Cân nặng (kg)'],
    rows: [
      ['M', '46.5', '42', '64', '155-165', '44-53'],
      ['L', '49.3', '44', '66', '160-170', '54-62'],
      ['XL', '52', '45', '68', '160-172', '63-69'],
      ['XXL', '54', '46.5', '70', '160-175', '70-76'],
    ],
  });

  const [form, setForm] = useState({
    name: '',
    brand_name: '',
    category_id: '',
    short_description: '',
    description: '',
    price: '',
    stock: '',
    weight: 500,
    images: [],
  });

  // Phân loại đa cấp (tối đa 2 nhóm giống Shopee)
  const [useVariants, setUseVariants] = useState(false);
  const [tier1, setTier1] = useState({
    name: 'Màu sắc',
    options: [{ value: '', image_url: '' }],
  });
  const [enableTier2, setEnableTier2] = useState(false);
  const [tier2, setTier2] = useState({
    name: 'Kích cỡ',
    options: [''],
  });

  // Lưu giá/tồn kho/sku của từng tổ hợp theo key "opt1||opt2"
  const [matrixValues, setMatrixValues] = useState({});
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkStock, setBulkStock] = useState('');

  useEffect(() => {
    catalogApi
      .categories()
      .then((res) => setCategories(res.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isEdit) return;
    sellerApi
      .getProduct(id)
      .then((res) => {
        const p = res.data;
        if (!p) return;

        const firstVar = p.variants?.[0];
        setForm({
          name: p.name || '',
          brand_name: p.brand_name || '',
          category_id: p.category_id ? String(p.category_id) : '',
          short_description: p.short_description || '',
          description: p.description || '',
          price: firstVar ? String(firstVar.price_amount) : '',
          stock: firstVar ? String(firstVar.stock_quantity) : '',
          weight: firstVar?.weight_g || 500,
          images: p.image_urls || [],
        });

        if (p.specifications?.length) {
          setSpecs(p.specifications);
        }
        if (p.size_guide?.rows?.length) {
          setEnableSizeGuide(true);
          setSizeGuide(p.size_guide);
        }

        const attrs = p.attributes || [];
        if (attrs.length > 0) {
          setUseVariants(true);
          const t1Name = attrs[0].name;
          const t2Name = attrs[1]?.name;

          // Map lại ảnh đại diện cho từng lựa chọn Nhóm 1
          const imgMap = {};
          for (const v of p.variants || []) {
            const k = v.option_values?.[t1Name];
            if (k && v.image_url && !imgMap[k]) imgMap[k] = v.image_url;
          }
          setTier1({
            name: t1Name,
            options: (attrs[0].options || []).map((val) => ({
              value: val,
              image_url: imgMap[val] || '',
            })),
          });

          if (attrs.length > 1) {
            setEnableTier2(true);
            setTier2({ name: t2Name, options: attrs[1].options || [''] });
          }

          // Đổ lại giá, tồn kho, SKU vào bảng ma trận
          const nextMatrix = {};
          for (const v of p.variants || []) {
            const v1 = v.option_values?.[t1Name] || '';
            const v2 = t2Name ? v.option_values?.[t2Name] || '' : '';
            const key = t2Name ? `${v1}||${v2}` : v1;
            nextMatrix[key] = {
              price: String(v.price_amount ?? ''),
              stock: String(v.stock_quantity ?? ''),
              sku: v.sku || '',
            };
          }
          setMatrixValues(nextMatrix);
        }
      })
      .catch((err) => toast.error(err.message || 'Không thể tải thông tin sản phẩm.'));
  }, [id, isEdit, toast]);

  // Sinh ma trận tổ hợp SKU tự động từ Nhóm 1 x Nhóm 2
  const variantMatrix = useMemo(() => {
    if (!useVariants) return [];
    const opts1 = tier1.options.filter((o) => o.value.trim());
    if (!opts1.length) return [];

    const t1Name = tier1.name.trim() || 'Phân loại 1';
    if (!enableTier2) {
      return opts1.map((o1) => ({
        key: o1.value.trim(),
        option_values: { [t1Name]: o1.value.trim() },
        image_url: o1.image_url || '',
        labels: [o1.value.trim()],
      }));
    }

    const opts2 = tier2.options.filter((v) => v.trim());
    const t2Name = tier2.name.trim() || 'Phân loại 2';
    if (!opts2.length) {
      return opts1.map((o1) => ({
        key: o1.value.trim(),
        option_values: { [t1Name]: o1.value.trim() },
        image_url: o1.image_url || '',
        labels: [o1.value.trim()],
      }));
    }

    const rows = [];
    for (const o1 of opts1) {
      for (const o2 of opts2) {
        rows.push({
          key: `${o1.value.trim()}||${o2.trim()}`,
          option_values: { [t1Name]: o1.value.trim(), [t2Name]: o2.trim() },
          image_url: o1.image_url || '',
          labels: [o1.value.trim(), o2.trim()],
        });
      }
    }
    return rows;
  }, [useVariants, tier1, enableTier2, tier2]);

  const applyPreset = (preset) => {
    setUseVariants(true);
    setTier1({
      name: preset.tier1.name,
      options: preset.tier1.options.map((v) => ({ value: v, image_url: '' })),
    });
    setEnableTier2(true);
    setTier2({
      name: preset.tier2.name,
      options: [...preset.tier2.options],
    });
  };

  const handleCategoryChange = (catId) => {
    setForm((prev) => ({ ...prev, category_id: catId }));
    if (!catId) return;

    const selectedCat = categories.find((c) => String(c.id) === String(catId));
    if (!selectedCat?.name) return;

    const catName = selectedCat.name.toLowerCase();
    const matched = INDUSTRY_PRESETS.find((p) =>
      p.keywords.some((kw) => catName.includes(kw))
    );

    if (matched) {
      applyPreset(matched);
      toast.info(`Đã tự động gợi ý phân loại: ${matched.label}`);
    }
  };

  const applyBulkToAll = () => {
    if (!bulkPrice && !bulkStock) return;
    setMatrixValues((prev) => {
      const next = { ...prev };
      for (const row of variantMatrix) {
        next[row.key] = {
          ...(next[row.key] || {}),
          ...(bulkPrice !== '' ? { price: bulkPrice } : {}),
          ...(bulkStock !== '' ? { stock: bulkStock } : {}),
        };
      }
      return next;
    });
    toast.success('Đã áp dụng giá & tồn kho cho toàn bộ phân loại!');
  };

  const handleUploadImages = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (form.images.length + files.length > 8) {
      toast.error('Tối đa 8 ảnh cho mỗi sản phẩm.');
      return;
    }

    setUploadingImg(true);
    try {
      const uploadedUrls = [];
      for (const file of files) {
        if (file.size > 5 * 1024 * 1024) {
          toast.error(`Ảnh "${file.name}" vượt quá 5MB.`);
          continue;
        }
        const res = await uploadFile(file);
        const url = res.data?.url || res.url;
        if (url) uploadedUrls.push(url);
      }
      if (uploadedUrls.length) {
        setForm((prev) => ({
          ...prev,
          images: [...prev.images, ...uploadedUrls],
        }));
        toast.success(`Đã tải lên ${uploadedUrls.length} ảnh (WebP).`);
      }
    } catch (err) {
      toast.error(err.message || 'Lỗi tải ảnh lên máy chủ.');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleUploadTier1Image = async (idx, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Dung lượng ảnh tối đa 5MB.');
      return;
    }
    setUploadingOptIdx(idx);
    try {
      const res = await uploadFile(file);
      const url = res.data?.url || res.url;
      if (url) {
        setTier1((prev) => {
          const nextOpts = [...prev.options];
          nextOpts[idx] = { ...nextOpts[idx], image_url: url };
          return { ...prev, options: nextOpts };
        });
      }
    } catch (err) {
      toast.error(err.message || 'Không thể tải ảnh phân loại.');
    } finally {
      setUploadingOptIdx(null);
    }
  };

  const handleSubmit = async (isDraft = false) => {
    if (!form.name.trim()) {
      toast.error('Vui lòng nhập tên sản phẩm.');
      return;
    }
    if (!isDraft && form.images.length === 0) {
      toast.error('Vui lòng tải lên ít nhất 1 ảnh sản phẩm.');
      return;
    }

    const payload = {
      name: form.name.trim(),
      brand_name: form.brand_name.trim() || null,
      category_id: form.category_id ? Number(form.category_id) : null,
      short_description: form.short_description.trim() || null,
      description: form.description.trim() || null,
      weight: Number(form.weight) || 500,
      images: form.images,
      is_draft: isDraft,
      specifications: specs.filter((s) => s.label.trim() && s.value.trim()),
      size_guide: enableSizeGuide ? sizeGuide : null,
    };

    if (useVariants) {
      if (!variantMatrix.length) {
        toast.error('Vui lòng nhập ít nhất 1 giá trị phân loại.');
        return;
      }
      const groups = [
        {
          name: tier1.name.trim() || 'Phân loại 1',
          options: tier1.options.map((o) => o.value.trim()).filter(Boolean),
        },
      ];
      if (enableTier2) {
        const opts2 = tier2.options.map((v) => v.trim()).filter(Boolean);
        if (opts2.length) {
          groups.push({
            name: tier2.name.trim() || 'Phân loại 2',
            options: opts2,
          });
        }
      }
      payload.variation_groups = groups;
      payload.variants = variantMatrix.map((row) => {
        const val = matrixValues[row.key] || {};
        return {
          option_values: row.option_values,
          price_amount: Number(val.price) || 0,
          stock_quantity: Number(val.stock) || 0,
          sku: val.sku?.trim() || undefined,
          image_url: row.image_url || form.images[0] || null,
        };
      });
    } else {
      payload.price = Number(form.price) || 0;
      payload.stock = Number(form.stock) || 0;
    }

    setSubmitting(true);
    try {
      const res = isEdit
        ? await sellerApi.updateProduct(id, payload)
        : await sellerApi.createProduct(payload);
      toast.success(
        res.message ||
          (isEdit ? 'Cập nhật sản phẩm thành công!' : 'Đăng sản phẩm thành công!')
      );
      navigate('/seller/products');
    } catch (err) {
      toast.error(
        err.message || (isEdit ? 'Không thể cập nhật sản phẩm.' : 'Không thể tạo sản phẩm.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to="/seller/products"
          className="p-2 rounded-xl bg-white border hover:bg-gray-50 text-gray-600"
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-gray-900">Thêm sản phẩm mới</h1>
          <p className="text-xs text-gray-500">
            Hỗ trợ phân loại đa cấp (Màu sắc, Kích cỡ, Dung lượng...) và đổi ảnh theo màu giống Shopee.
          </p>
        </div>
      </div>

      {/* 1. Hình ảnh chung */}
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
        <h2 className="font-bold text-gray-900">
          1. Hình ảnh sản phẩm ({form.images.length}/8)
        </h2>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {form.images.map((url, idx) => (
            <div
              key={idx}
              className="relative aspect-square rounded-xl border bg-gray-50 overflow-hidden group"
            >
              <img
                src={getThumbUrl(url)}
                alt={`sp-${idx}`}
                className="w-full h-full object-cover"
              />
              {idx === 0 && (
                <span className="absolute bottom-1 left-1 bg-brand-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                  Ảnh bìa
                </span>
              )}
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    images: prev.images.filter((_, i) => i !== idx),
                  }))
                }
                className="absolute top-1 right-1 bg-black/60 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {form.images.length < 8 && (
            <label className="aspect-square rounded-xl border-2 border-dashed border-gray-300 hover:border-brand-500 hover:bg-brand-50/40 flex flex-col items-center justify-center cursor-pointer transition text-gray-500">
              {uploadingImg ? (
                <Loader2 className="w-6 h-6 animate-spin text-brand-600" />
              ) : (
                <>
                  <ImagePlus className="w-6 h-6 mb-1" />
                  <span className="text-xs font-medium">Thêm ảnh</span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={uploadingImg}
                onChange={handleUploadImages}
              />
            </label>
          )}
        </div>
      </div>

      {/* 2. Thông tin cơ bản */}
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-4">
        <h2 className="font-bold text-gray-900">2. Thông tin cơ bản</h2>
        <div>
          <label className="label">Tên sản phẩm *</label>
          <input
            className="input"
            placeholder="VD: Áo sơ mi tay ngắn nam nữ form rộng / iPhone 16 Pro Max..."
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="label">Danh mục</label>
            <select
              className="input"
              value={form.category_id}
              onChange={(e) => handleCategoryChange(e.target.value)}
              >
              <option value="">-- Chọn danh mục --</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Thương hiệu</label>
            <input
              className="input"
              placeholder="VD: Apple, Uniqlo, No Brand..."
              value={form.brand_name}
              onChange={(e) => setForm({ ...form, brand_name: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Cân nặng đóng gói (gram)</label>
            <input
              type="number"
              min="50"
              className="input"
              value={form.weight}
              onChange={(e) => setForm({ ...form, weight: e.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="label">Mô tả chi tiết</label>
          <textarea
            rows={4}
            className="input"
            placeholder="Chất liệu, thông số kỹ thuật, hướng dẫn chọn size..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
      </div>

      {/* 3. Phân loại hàng đa cấp (Giống Shopee) */}
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-gray-900">3. Thông tin bán hàng & Phân loại</h2>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={useVariants}
              onChange={(e) => setUseVariants(e.target.checked)}
              className="rounded border-gray-300"
            />
            <span className="font-medium text-brand-700">
              Bật phân loại hàng (Màu sắc, Kích cỡ, Dung lượng...)
            </span>
          </label>
        </div>

        {/* Nút chọn nhanh mẫu ngành hàng */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-brand-500" /> Mẫu nhanh:
          </span>
          {INDUSTRY_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="text-xs px-2.5 py-1 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 font-medium transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        {!useVariants ? (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Giá bán (VNĐ) *</label>
              <input
                type="number"
                min="0"
                className="input"
                placeholder="VD: 250000"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Số lượng tồn kho *</label>
              <input
                type="number"
                min="0"
                className="input"
                placeholder="VD: 50"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* NHÓM PHÂN LOẠI 1 (CÓ ẢNH ĐẠI DIỆN) */}
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold uppercase text-gray-500 w-24">
                  Nhóm 1:
                </span>
                <input
                  className="input bg-white max-w-xs"
                  placeholder="VD: Màu sắc"
                  value={tier1.name}
                  onChange={(e) => setTier1({ ...tier1, name: e.target.value })}
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5 pl-0 sm:pl-24">
                {tier1.options.map((opt, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 bg-white p-2 rounded-xl border"
                  >
                    {/* Upload ảnh riêng cho từng màu */}
                    <label
                      title="Tải ảnh riêng cho phân loại này"
                      className="w-10 h-10 rounded-lg border border-dashed border-gray-300 hover:border-brand-500 flex items-center justify-center cursor-pointer overflow-hidden shrink-0 bg-gray-50"
                    >
                      {uploadingOptIdx === idx ? (
                        <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                      ) : opt.image_url ? (
                        <img
                          src={getThumbUrl(opt.image_url)}
                          alt={opt.value}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImagePlus className="w-4 h-4 text-gray-400" />
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleUploadTier1Image(idx, e.target.files?.[0])
                        }
                      />
                    </label>

                    <input
                      className="input py-1.5 text-sm flex-1"
                      placeholder="VD: Đen, Trắng, Xám..."
                      value={opt.value}
                      onChange={(e) => {
                        const next = [...tier1.options];
                        next[idx] = { ...next[idx], value: e.target.value };
                        setTier1({ ...tier1, options: next });
                      }}
                    />

                    {tier1.options.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setTier1({
                            ...tier1,
                            options: tier1.options.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 text-gray-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setTier1({
                      ...tier1,
                      options: [...tier1.options, { value: '', image_url: '' }],
                    })
                  }
                  className="flex items-center justify-center gap-1 border border-dashed border-brand-400 text-brand-600 rounded-xl py-2.5 text-xs font-semibold hover:bg-brand-50 transition"
                >
                  <Plus className="w-4 h-4" /> Thêm lựa chọn
                </button>
              </div>
            </div>

            {/* NHÓM PHÂN LOẠI 2 (KÍCH CỠ / DUNG LƯỢNG) */}
            {!enableTier2 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEnableTier2(true)}
              >
                <Plus className="w-4 h-4 mr-1" /> Thêm nhóm phân loại 2 (Kích cỡ / Dung lượng...)
              </Button>
            ) : (
              <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1">
                    <span className="text-xs font-bold uppercase text-gray-500 w-24">
                      Nhóm 2:
                    </span>
                    <input
                      className="input bg-white max-w-xs"
                      placeholder="VD: Kích cỡ / Dung lượng"
                      value={tier2.name}
                      onChange={(e) =>
                        setTier2({ ...tier2, name: e.target.value })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEnableTier2(false)}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Xóa nhóm 2
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pl-0 sm:pl-24">
                  {tier2.options.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-1">
                      <input
                        className="input bg-white py-1.5 text-sm"
                        placeholder="VD: M, L, 256GB..."
                        value={val}
                        onChange={(e) => {
                          const next = [...tier2.options];
                          next[idx] = e.target.value;
                          setTier2({ ...tier2, options: next });
                        }}
                      />
                      {tier2.options.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTier2({
                              ...tier2,
                              options: tier2.options.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1 text-gray-400 hover:text-red-500"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setTier2({ ...tier2, options: [...tier2.options, ''] })
                    }
                    className="flex items-center justify-center gap-1 border border-dashed border-brand-400 text-brand-600 rounded-xl py-1.5 text-xs font-semibold hover:bg-brand-50 transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm
                  </button>
                </div>
              </div>
            )}

            {/* BẢNG MA TRẬN GIÁ & TỒN KHO */}
            {variantMatrix.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-brand-50/60 p-3 rounded-xl border border-brand-100">
                  <span className="text-xs font-bold text-brand-800">
                    Áp dụng nhanh cho {variantMatrix.length} phân loại:
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      placeholder="Giá chung (VNĐ)"
                      className="input py-1 text-xs w-36 bg-white"
                      value={bulkPrice}
                      onChange={(e) => setBulkPrice(e.target.value)}
                    />
                    <input
                      type="number"
                      min="0"
                      placeholder="Kho chung"
                      className="input py-1 text-xs w-28 bg-white"
                      value={bulkStock}
                      onChange={(e) => setBulkStock(e.target.value)}
                    />
                    <Button type="button" size="sm" onClick={applyBulkToAll}>
                      Áp dụng tất cả
                    </Button>
                  </div>
                </div>

                <div className="border rounded-xl overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 text-xs text-gray-600 uppercase border-b">
                      <tr>
                        <th className="px-3 py-2.5">{tier1.name || 'Nhóm 1'}</th>
                        {enableTier2 && (
                          <th className="px-3 py-2.5">{tier2.name || 'Nhóm 2'}</th>
                        )}
                        <th className="px-3 py-2.5">Giá bán (VNĐ) *</th>
                        <th className="px-3 py-2.5">Tồn kho *</th>
                        <th className="px-3 py-2.5">SKU (tùy chọn)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {variantMatrix.map((row) => {
                        const cell = matrixValues[row.key] || {};
                        return (
                          <tr key={row.key}>
                            <td className="px-3 py-2 font-medium text-gray-800">
                              <div className="flex items-center gap-2">
                                {row.image_url && (
                                  <img
                                    src={getThumbUrl(row.image_url)}
                                    alt=""
                                    className="w-7 h-7 rounded object-cover border"
                                  />
                                )}
                                <span>{row.labels[0]}</span>
                              </div>
                            </td>
                            {enableTier2 && (
                              <td className="px-3 py-2 text-gray-700">
                                {row.labels[1] || '—'}
                              </td>
                            )}
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                className="input py-1 text-sm"
                                placeholder="0"
                                value={cell.price ?? ''}
                                onChange={(e) =>
                                  setMatrixValues((prev) => ({
                                    ...prev,
                                    [row.key]: { ...cell, price: e.target.value },
                                  }))
                                }
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                className="input py-1 text-sm"
                                placeholder="0"
                                value={cell.stock ?? ''}
                                onChange={(e) =>
                                  setMatrixValues((prev) => ({
                                    ...prev,
                                    [row.key]: { ...cell, stock: e.target.value },
                                  }))
                                }
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                className="input py-1 text-sm font-mono"
                                placeholder="Tự động"
                                value={cell.sku ?? ''}
                                onChange={(e) =>
                                  setMatrixValues((prev) => ({
                                    ...prev,
                                    [row.key]: { ...cell, sku: e.target.value },
                                  }))
                                }
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
        {/* 4. Thông số kỹ thuật & Bảng kích cỡ */}
      <div className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-gray-900">4. Thông số kỹ thuật & Bảng kích cỡ</h2>
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={enableSizeGuide}
              onChange={(e) => setEnableSizeGuide(e.target.checked)}
              className="rounded border-gray-300"
            />
            <span className="font-medium text-brand-700">Kèm bảng hướng dẫn chọn size</span>
          </label>
        </div>

        {/* Danh sách Thông số kỹ thuật */}
        <div className="space-y-2">
          {specs.map((item, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <input
                className="input col-span-5 text-sm"
                placeholder="Tên thông số (VD: Chất liệu, Bảo hành...)"
                value={item.label}
                onChange={(e) => {
                  const next = [...specs];
                  next[idx] = { ...next[idx], label: e.target.value };
                  setSpecs(next);
                }}
              />
              <input
                className="input col-span-6 text-sm"
                placeholder="Giá trị (VD: Cotton 100%, 12 tháng...)"
                value={item.value}
                onChange={(e) => {
                  const next = [...specs];
                  next[idx] = { ...next[idx], value: e.target.value };
                  setSpecs(next);
                }}
              />
              <button
                type="button"
                onClick={() => setSpecs(specs.filter((_, i) => i !== idx))}
                className="col-span-1 p-2 text-gray-400 hover:text-red-500 flex justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSpecs([...specs, { label: '', value: '' }])}
          >
            <Plus className="w-4 h-4 mr-1" /> Thêm thông số
          </Button>
        </div>

        {/* Bảng kích cỡ (nếu bật) */}
        {enableSizeGuide && (
          <div className="space-y-2 pt-3 border-t border-gray-100">
            <div className="text-xs font-semibold text-gray-600">
              Bảng hướng dẫn chọn kích cỡ (chỉnh sửa trực tiếp vào ô):
            </div>
            <div className="border rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-gray-50 border-b">
                  <tr>
                    {sizeGuide.columns.map((col, cIdx) => (
                      <th key={cIdx} className="px-2 py-2 font-semibold text-gray-700">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {sizeGuide.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="p-1.5">
                          <input
                            className="input py-1 px-2 text-xs"
                            value={cell}
                            onChange={(e) => {
                              const nextRows = sizeGuide.rows.map((r, i) =>
                                i === rIdx
                                  ? r.map((v, j) => (j === cIdx ? e.target.value : v))
                                  : r
                              );
                              setSizeGuide({ ...sizeGuide, rows: nextRows });
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      {/* Footer */}
      <div className="flex justify-end gap-3 pb-8">
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={() => handleSubmit(true)}
        >
          Lưu bản nháp
        </Button>
        <Button
          type="button"
          isLoading={submitting}
          onClick={() => handleSubmit(false)}
        >
          Gửi duyệt & Đăng bán
        </Button>
      </div>
    </div>
  );
}