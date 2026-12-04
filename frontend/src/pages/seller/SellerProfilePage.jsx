import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  History,
  Image as ImageIcon,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  Store,
  X,
  XCircle,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import client from '../../api/client';
import { useToast } from '../../context/ToastContext';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';
import VietnamAddressPicker, {
  buildFullAddress,
} from '../../components/VietnamAddressPicker';
import { formatDate } from '../../utils/format';

const FIELD_LABELS = {
  name: 'Tên Gian hàng',
  contact_email: 'Email liên hệ',
  contact_phone: 'Số điện thoại',
  warehouse_contact: 'Người phụ trách kho',
  warehouse_phone: 'SĐT kho',
  warehouse_address: 'Địa chỉ kho lấy hàng',
  return_address: 'Địa chỉ nhận hàng hoàn',
};

const HISTORY_STATUS_META = {
  PENDING: {
    label: 'Chờ Admin duyệt',
    icon: Clock,
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  APPROVED: {
    label: 'Đã duyệt',
    icon: CheckCircle2,
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REJECTED: {
    label: 'Từ chối',
    icon: XCircle,
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  REPLACED: {
    label: 'Đã cập nhật phiếu mới',
    icon: History,
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function parseInitialLocation(bInfo = {}) {
  if (bInfo.warehouse_location && typeof bInfo.warehouse_location === 'object') {
    return {
      province_code: bInfo.warehouse_location.province_code || '',
      province_name: bInfo.warehouse_location.province_name || '',
      ward_code: bInfo.warehouse_location.ward_code || '',
      ward_name: bInfo.warehouse_location.ward_name || '',
      street_address: bInfo.warehouse_location.street_address || '',
      full_address:
        bInfo.warehouse_location.full_address || bInfo.warehouse_address || '',
    };
  }
  return {
    province_code: '',
    province_name: '',
    ward_code: '',
    ward_name: '',
    street_address: bInfo.warehouse_address || '',
    full_address: bInfo.warehouse_address || '',
  };
}

export default function SellerProfilePage() {
  const [shop, setShop] = useState(null);
  const [form, setForm] = useState({
    name: '',
    contact_email: '',
    contact_phone: '',
    description: '',
  });
  const [warehouseLoc, setWarehouseLoc] = useState({});
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const avatarInputRef = useRef(null);
  const bannerInputRef = useRef(null);
  const toast = useToast();

  const loadShop = () => {
    setLoading(true);
    sellerApi
      .getMyShop()
      .then((res) => {
        const s = res.data || {};
        const bInfo = s.business_info || {};
        setShop(s);
        setForm({
          name: s.name || '',
          contact_email: s.contact_email || '',
          contact_phone: s.contact_phone || '',
          description: s.description || '',
        });
        setWarehouseLoc(parseInitialLocation(bInfo));
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadShop();
  }, []);

  const handleImageUpload = async (file, targetField) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP).');
      return;
    }

    const isBanner = targetField === 'banner_url';
    isBanner ? setUploadingBanner(true) : setUploadingAvatar(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const upRes = await client.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const imageUrl = upRes.data?.url || upRes.data?.file_url;
      if (!imageUrl) {
        throw new Error('Không nhận được đường dẫn ảnh từ máy chủ.');
      }

      await sellerApi.updateMyShop({ [targetField]: imageUrl });
      setShop((prev) => ({ ...prev, [targetField]: imageUrl }));
      toast.success(
        isBanner
          ? 'Đã cập nhật ảnh bìa gian hàng!'
          : 'Đã cập nhật ảnh đại diện gian hàng!'
      );
    } catch (err) {
      toast.error(err.message || 'Tải ảnh lên thất bại.');
    } finally {
      isBanner ? setUploadingBanner(false) : setUploadingAvatar(false);
    }
  };

  const handleStartEdit = () => {
    const bInfo = shop.business_info || {};
    setForm({
      name: shop.name || '',
      contact_email: shop.contact_email || '',
      contact_phone: shop.contact_phone || '',
      description: shop.description || '',
    });
    setWarehouseLoc(parseInitialLocation(bInfo));
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    const bInfo = shop.business_info || {};
    setForm({
      name: shop.name || '',
      contact_email: shop.contact_email || '',
      contact_phone: shop.contact_phone || '',
      description: shop.description || '',
    });
    setWarehouseLoc(parseInitialLocation(bInfo));
    setIsEditing(false);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (
   !warehouseLoc.province_name ||
   !warehouseLoc.ward_name ||
   !(warehouseLoc.street_address || '').trim()
 ) {
   toast.error(
     'Vui lòng chọn đầy đủ Tỉnh/Thành phố, Phường/Xã và nhập địa chỉ cụ thể của kho.'
   );
   return;
 }

    setSaving(true);
    try {
      const fullAddr = buildFullAddress(warehouseLoc);
      const normalizedLoc = {
        ...warehouseLoc,
        street_address: warehouseLoc.street_address.trim(),
        full_address: fullAddr,
      };
      const trimmedName = form.name.trim();
      const trimmedPhone = form.contact_phone.trim();

      const res = await sellerApi.updateMyShop({
      name: trimmedName,
      description: form.description.trim(),
      contact_email: form.contact_email.trim(),
      contact_phone: trimmedPhone,
      business_info: {
        warehouse_address: fullAddr,
        warehouse_location: normalizedLoc,
      },
    });
      toast.success(
        res.data?.message || 'Đã cập nhật thông tin Gian hàng!'
      );
      setIsEditing(false);
      loadShop();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading || !shop) return <Spinner />;

  const bInfo = shop.business_info || {};
  const historyList = Array.isArray(shop.profile_update_history)
    ? shop.profile_update_history
    : [];

  return (
    <div className="max-w-4xl space-y-6">
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleImageUpload(e.target.files?.[0], 'logo_url');
          e.target.value = '';
        }}
      />
      <input
        ref={bannerInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleImageUpload(e.target.files?.[0], 'banner_url');
          e.target.value = '';
        }}
      />

      {/* 1. Thẻ nhận diện thương hiệu Gian hàng kiểu TikTok Shop */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="h-44 sm:h-52 bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500 relative group">
          {shop.banner_url && (
            <img
              src={shop.banner_url}
              alt="Ảnh bìa gian hàng"
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-black/15 group-hover:bg-black/25 transition" />

          <button
            type="button"
            disabled={uploadingBanner}
            onClick={() => bannerInputRef.current?.click()}
            className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold backdrop-blur-sm transition shadow-sm"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            {uploadingBanner ? 'Đang tải ảnh bìa...' : 'Đổi ảnh bìa ngang'}
          </button>
        </div>

        <div className="px-6 pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 relative z-10">
            <div className="flex items-end gap-4">
              <div className="relative group">
                <div className="w-24 h-24 rounded-full bg-white p-1.5 shadow-lg border border-slate-100 flex items-center justify-center overflow-hidden">
                  {shop.logo_url ? (
                    <img
                      src={shop.logo_url}
                      alt={shop.name}
                      className="w-full h-full object-cover rounded-full"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-orange-500 text-white flex items-center justify-center font-extrabold text-3xl">
                      {(shop.name || 'S').charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  title="Đổi ảnh đại diện Shop"
                  className="absolute bottom-0.5 right-0.5 w-8 h-8 rounded-full bg-slate-900/85 hover:bg-slate-900 text-white flex items-center justify-center shadow-md border-2 border-white transition"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-bold text-slate-900">
                    {shop.name}
                  </h1>
                  <StatusBadge status={shop.status} />
                </div>
                <div className="text-xs font-mono text-slate-500 mt-0.5">
                  ID #{shop.id} · @{shop.slug}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={`/shops/${shop.slug}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Xem trang Shop
              </Link>

              {!isEditing && (
                <Button size="sm" onClick={handleStartEdit}>
                  <Edit3 className="w-4 h-4 mr-1.5" /> Chỉnh sửa Hồ sơ
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Khối thông tin chi tiết: Chế độ Xem vs Chế độ Sửa */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
        <div className="flex items-center justify-between border-b pb-4 mb-5">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-base text-slate-900">
                Thông tin Định danh & Địa chỉ Kho Gian hàng
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isEditing
                  ? 'Thay đổi Tên, Email, SĐT hoặc Địa chỉ kho sẽ tạo phiếu yêu cầu gửi Admin phê duyệt.'
                  : 'Tự động đồng bộ sang Cài đặt Vận hành & tính thời gian giao hàng dự kiến.'}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5" /> Đã xác minh
          </span>
        </div>

        {!isEditing ? (
          /* CHẾ ĐỘ XEM (READ-ONLY) */
          <div className="space-y-4 text-sm">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-slate-400" /> Tên Gian hàng
                </div>
                <div className="font-bold text-slate-900 mt-1.5">
                  {shop.name}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" /> Email liên hệ
                </div>
                <div className="font-semibold text-slate-900 mt-1.5">
                  {shop.contact_email || 'Chưa cập nhật'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" /> Số điện thoại
                </div>
                <div className="font-mono font-semibold text-slate-900 mt-1.5">
                  {shop.contact_phone || 'Chưa cập nhật'}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-xs text-slate-500 flex items-center gap-1.5 mb-1">
                <MapPin className="w-3.5 h-3.5 text-rose-500" /> Địa chỉ kho lấy hàng & nhận hàng hoàn
              </div>
              <div className="font-semibold text-slate-900">
                {bInfo.warehouse_address || (
                  <span className="italic font-normal text-amber-600">
                    Chưa cập nhật địa chỉ kho. Bấm "Chỉnh sửa Hồ sơ" để thiết lập chuẩn Tỉnh/Thành – Quận/Huyện – Phường/Xã.
                  </span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-xs text-slate-500 mb-1.5">
                Giới thiệu Gian hàng
              </div>
              <div className="text-slate-700 leading-relaxed whitespace-pre-line">
                {shop.description || (
                  <span className="italic text-slate-400">
                    Chưa có mô tả giới thiệu gian hàng.
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* CHẾ ĐỘ CHỈNH SỬA (EDIT FORM) */
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="label flex items-center gap-1.5">
                Tên Gian hàng *
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                  <Lock className="w-3 h-3" /> Cần Admin duyệt nếu đổi
                </span>
              </label>
              <input
                required
                className="input"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label flex items-center gap-1.5">
                  Email liên hệ *
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                </label>
                <input
                  type="email"
                  required
                  className="input"
                  value={form.contact_email}
                  onChange={(e) =>
                    setForm({ ...form, contact_email: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="label flex items-center gap-1.5">
                  Số điện thoại *
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                </label>
                <input
                  required
                  className="input font-mono"
                  value={form.contact_phone}
                  onChange={(e) =>
                    setForm({ ...form, contact_phone: e.target.value })
                  }
                />
              </div>
            </div>

            {/* Chọn địa chỉ hành chính chuẩn 3 cấp + số nhà/đường */}
            <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-rose-500" /> Địa chỉ kho lấy hàng & nhận hàng hoàn *
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200/60">
                  <Lock className="w-3 h-3" /> Cần Admin duyệt nếu đổi
                </span>
              </div>

              <VietnamAddressPicker
                value={warehouseLoc}
                onChange={setWarehouseLoc}
              />
            </div>

            <div>
              <label className="label flex items-center gap-1.5">
                Giới thiệu Gian hàng
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                  Cập nhật ngay lập tức
                </span>
              </label>
              <textarea
                rows={4}
                className="input"
                placeholder="Nhập mô tả giới thiệu về sản phẩm, cam kết chất lượng của gian hàng..."
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={handleCancelEdit}
                disabled={saving}
              >
                <X className="w-4 h-4 mr-1.5" /> Hủy
              </Button>
              <Button type="submit" isLoading={saving}>
                <Save className="w-4 h-4 mr-1.5" /> Lưu / Gửi duyệt thay đổi
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* 3. Lịch sử Yêu cầu Chỉnh sửa & Kiểm duyệt Admin */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <History className="w-4 h-4 text-indigo-600" />
            <span>Lịch sử Yêu cầu Thay đổi Hồ sơ & Kho hàng</span>
          </div>
          <span className="text-xs text-slate-400">
            {historyList.length} phiếu yêu cầu
          </span>
        </div>

        {historyList.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Chưa có yêu cầu chỉnh sửa thông tin định danh nào được gửi lên Admin.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {historyList.map((item) => {
              const stMeta =
                HISTORY_STATUS_META[item.status] || HISTORY_STATUS_META.PENDING;
              const Icon = stMeta.icon;
              const changes = item.changes || {};

              return (
                <div key={item.id} className="p-5 space-y-3 hover:bg-slate-50/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-xs text-slate-700 bg-slate-100 px-2.5 py-1 rounded">
                        #{item.id}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full border ${stMeta.badge}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {stMeta.label}
                      </span>
                    </div>

                    <div className="text-xs text-slate-400">
                      Gửi lúc: {formatDate(item.requested_at)}
                      {item.reviewed_at &&
                        ` · Duyệt lúc: ${formatDate(item.reviewed_at)}`}
                    </div>
                  </div>

                  <div className="bg-slate-50 rounded-xl border border-slate-200/70 divide-y divide-slate-200/60 text-xs">
                    {Object.entries(changes).map(([fieldKey, diff]) => (
                      <div
                        key={fieldKey}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-700">
                          {FIELD_LABELS[fieldKey] || fieldKey}:
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="line-through text-slate-400">
                            {diff.old || '(Trống)'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                          <span className="font-bold text-slate-900">
                            {diff.new}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}