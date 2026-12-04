import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  Building2,
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  MapPin,
  PauseCircle,
  Phone,
  Plus,
  Save,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Truck,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import { authApi } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';

const BANK_GROUPS = [
  {
    label: 'Ngân hàng phổ biến',
    banks: [
      'Vietcombank - Ngân hàng TMCP Ngoại thương Việt Nam',
      'MBBank - Ngân hàng TMCP Quân đội',
      'Techcombank - Ngân hàng TMCP Kỹ thương Việt Nam',
      'BIDV - Ngân hàng TMCP Đầu tư và Phát triển Việt Nam',
      'VietinBank - Ngân hàng TMCP Công thương Việt Nam',
      'Agribank - Ngân hàng Nông nghiệp và Phát triển Nông thôn',
      'ACB - Ngân hàng TMCP Á Châu',
      'VPBank - Ngân hàng TMCP Việt Nam Thịnh Vượng',
      'TPBank - Ngân hàng TMCP Tiên Phong',
      'Sacombank - Ngân hàng TMCP Sài Gòn Thương Tín',
    ],
  },
  {
    label: 'Ngân hàng TMCP & Liên doanh khác',
    banks: [
      'HDBank - Ngân hàng TMCP Phát triển TP.HCM',
      'VIB - Ngân hàng TMCP Quốc tế Việt Nam',
      'SHB - Ngân hàng TMCP Sài Gòn - Hà Nội',
      'MSB - Ngân hàng TMCP Hàng Hải Việt Nam',
      'OCB - Ngân hàng TMCP Phương Đông',
      'SeABank - Ngân hàng TMCP Đông Nam Á',
      'Eximbank - Ngân hàng TMCP Xuất Nhập Khẩu Việt Nam',
      'LPBank - Ngân hàng TMCP Lộc Phát Việt Nam',
      'Nam A Bank - Ngân hàng TMCP Nam Á',
      'Bac A Bank - Ngân hàng TMCP Bắc Á',
      'ABBank - Ngân hàng TMCP An Bình',
      'PVcomBank - Ngân hàng TMCP Đại Chúng Việt Nam',
      'VietBank - Ngân hàng TMCP Việt Nam Thương Tín',
      'BVBank - Ngân hàng TMCP Bản Việt',
      'BaoViet Bank - Ngân hàng TMCP Bảo Việt',
      'KienlongBank - Ngân hàng TMCP Kiên Long',
      'NCB - Ngân hàng TMCP Quốc Dân',
      'Saigonbank - Ngân hàng TMCP Sài Gòn Công Thương',
      'PG Bank - Ngân hàng TMCP Thịnh vượng và Phát triển',
      'VietABank - Ngân hàng TMCP Việt Á',
      'Woori Bank - Ngân hàng TNHH MTV Woori Việt Nam',
      'Shinhan Bank - Ngân hàng TNHH MTV Shinhan Việt Nam',
      'HSBC - Ngân hàng TNHH MTV HSBC Việt Nam',
      'Standard Chartered - Ngân hàng TNHH MTV Standard Chartered',
    ],
  },
  {
    label: 'Ngân hàng số',
    banks: [
      'Cake by VPBank - Ngân hàng số Cake',
      'Timo by BVBank - Ngân hàng số Timo',
      'Ubank by VPBank - Ngân hàng số Ubank',
      'TNEX - Ngân hàng số TNEX',
      'Liobank - Ngân hàng số Liobank (OCB)',
    ],
  },
];

const CARRIERS = [
  { id: 'GHN', name: 'Giao Hàng Nhanh (GHN)', desc: 'Giao tiêu chuẩn 1–3 ngày' },
  {
    id: 'GHTK',
    name: 'Giao Hàng Tiết Kiệm (GHTK)',
    desc: 'Phủ sóng toàn quốc, hỗ trợ thu hồi hoàn',
  },
  { id: 'JT', name: 'J&T Express', desc: 'Lấy hàng tận nơi 7 ngày/tuần' },
];

function toUnsignedUpper(str) {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .trim();
}

export default function SellerSettingsPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [shop, setShop] = useState(null);
  const [banks, setBanks] = useState([]);
  const [ownerFullName, setOwnerFullName] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingBank, setSavingBank] = useState(false);
  const [savingOps, setSavingOps] = useState(false);
  const [showAddBank, setShowAddBank] = useState(false);

  const [bankForm, setBankForm] = useState({
    bank_name: BANK_GROUPS[0].banks[0],
    account_number: '',
    branch: '',
    is_default: false,
  });

  const [ops, setOps] = useState({
    allow_cod: true,
    enabled_carriers: ['GHN', 'GHTK'],
    prep_time: 'SAME_DAY',
    low_stock_threshold: 5,
    vacation_mode: false,
    vacation_note:
      'Shop đang tạm nghỉ lễ, mọi đơn hàng sẽ được xử lý ngay khi mở cửa lại.',
  });

  const lockedHolderName = toUnsignedUpper(
    ownerFullName || user?.full_name || ''
  );

  const loadAll = () => {
    setLoading(true);
    Promise.all([sellerApi.getMyShop(), authApi.getProfile()])
      .then(([shopRes, profRes]) => {
        const sData = shopRes.data || {};
        setShop(sData);

        const bInfo = sData.business_info || {};
        setOps((prev) => ({
          ...prev,
          allow_cod: bInfo.allow_cod !== undefined ? bInfo.allow_cod : true,
          enabled_carriers: Array.isArray(bInfo.enabled_carriers)
            ? bInfo.enabled_carriers
            : ['GHN', 'GHTK'],
          prep_time: bInfo.prep_time || 'SAME_DAY',
          low_stock_threshold: bInfo.low_stock_threshold ?? 5,
          vacation_mode: Boolean(bInfo.vacation_mode),
          vacation_note: bInfo.vacation_note || prev.vacation_note,
        }));

        const pData = profRes.data || {};
        setOwnerFullName(pData.full_name || user?.full_name || '');
        const list = Array.isArray(pData.bank_accounts)
          ? pData.bank_accounts
          : [];
        setBanks(list);
      })
      .catch((err) => toast.error(err.message || 'Không thể tải cài đặt Shop.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveOperations = async (e) => {
    e.preventDefault();
    if (ops.enabled_carriers.length === 0) {
      toast.error('Vui lòng bật ít nhất 1 đơn vị vận chuyển.');
      return;
    }
    setSavingOps(true);
    try {
      const mergedBusinessInfo = {
        ...(shop.business_info || {}),
        ...ops,
      };
      const res = await sellerApi.updateMyShop({
        business_info: mergedBusinessInfo,
      });
      toast.success(
        res.data?.message || 'Đã lưu cấu hình vận hành của Shop!'
      );
      loadAll();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu cấu hình vận hành.');
    } finally {
      setSavingOps(false);
    }
  };

  const toggleCarrier = (id) => {
    setOps((prev) => {
      const exists = prev.enabled_carriers.includes(id);
      const next = exists
        ? prev.enabled_carriers.filter((c) => c !== id)
        : [...prev.enabled_carriers, id];
      return { ...prev, enabled_carriers: next };
    });
  };

  const persistBanks = async (nextList, msg) => {
    setSavingBank(true);
    try {
      await authApi.updateProfile({ bank_accounts: nextList });
      setBanks(nextList);
      toast.success(msg);
    } catch (err) {
      toast.error(err.message || 'Lưu thất bại.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleAddBank = async (e) => {
    e.preventDefault();
    const cleanNumber = bankForm.account_number.replace(/\s+/g, '');
    if (!/^\d{6,20}$/.test(cleanNumber)) {
      toast.error('Số tài khoản phải gồm từ 6 đến 20 chữ số.');
      return;
    }
    if (!lockedHolderName) {
      toast.error('Không xác định được họ tên chủ tài khoản định danh.');
      return;
    }

    const isDefault = banks.length === 0 ? true : Boolean(bankForm.is_default);
    const baseList = isDefault
      ? banks.map((b) => ({ ...b, is_default: false }))
      : [...banks];

    const newAcc = {
      id: Date.now(),
      bank_name: bankForm.bank_name,
      account_number: cleanNumber,
      account_holder: lockedHolderName,
      branch: bankForm.branch.trim(),
      is_default: isDefault,
    };

    await persistBanks(
      [...baseList, newAcc],
      'Đã thêm tài khoản ngân hàng nhận tiền cho Shop!'
    );
    setBankForm({
      bank_name: BANK_GROUPS[0].banks[0],
      account_number: '',
      branch: '',
      is_default: false,
    });
    setShowAddBank(false);
  };

  const handleSetDefault = async (id) => {
    const nextList = banks.map((b) => ({ ...b, is_default: b.id === id }));
    await persistBanks(nextList, 'Đã đặt làm tài khoản nhận tiền mặc định.');
  };

  const handleDeleteBank = async (id) => {
    if (!window.confirm('Gỡ liên kết tài khoản ngân hàng này?')) return;
    let nextList = banks.filter((b) => b.id !== id);
    if (nextList.length > 0 && !nextList.some((b) => b.is_default)) {
      nextList[0] = { ...nextList[0], is_default: true };
    }
    await persistBanks(nextList, 'Đã gỡ tài khoản ngân hàng.');
  };

  const copyShopLink = () => {
    const url = `${window.location.origin}/shops/${shop.slug}`;
    navigator.clipboard?.writeText(url);
    toast.success(`Đã sao chép liên kết gian hàng: ${url}`);
  };

  if (loading || !shop) return <Spinner />;

  const bInfo = shop.business_info || {};

  return (
    <div className="max-w-5xl space-y-6">
      {/* 1. Tổng quan Định danh & Chính sách Sàn */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-2.5">
            <Store className="w-5 h-5 text-indigo-600" />
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                Cài đặt Vận hành & Thanh toán Shop
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Thiết lập đơn vị vận chuyển, cảnh báo tồn kho, chế độ tạm nghỉ và tài khoản nhận giải ngân.
              </p>
            </div>
          </div>

          <Button type="button" size="sm" variant="outline" onClick={copyShopLink}>
            <Copy className="w-3.5 h-3.5 mr-1.5" /> Sao chép link Shop
          </Button>
        </div>

        <div className="grid sm:grid-cols-4 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">Mã định danh Shop</div>
            <div className="font-mono font-bold text-slate-900 mt-1">
              #{shop.id} · @{shop.slug}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">Chu kỳ đối soát Sổ tạm</div>
            <div className="font-bold text-amber-700 mt-1">7 ngày sau giao hàng</div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">Phí hoa hồng Sàn</div>
            <div className="font-bold text-indigo-700 mt-1">8% / đơn thành công</div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <div className="text-xs text-slate-500">Trạng thái Gian hàng</div>
            <div className="font-bold text-emerald-600 mt-1 flex items-center gap-1">
              <ShieldCheck className="w-4 h-4" />
              {shop.status === 'APPROVED' ? 'Đang hoạt động' : shop.status}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Form Cấu hình Vận hành (Tự đồng bộ địa chỉ kho từ Hồ sơ Gian hàng) */}
      <form onSubmit={handleSaveOperations} className="space-y-6">
        <div className="grid lg:grid-cols-2 gap-6">
          {/* Thẻ Kho lấy hàng (Tự động đồng bộ Read-only từ Hồ sơ Gian hàng) */}
          <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-rose-500" />
                  <div>
                    <h2 className="font-bold text-base text-slate-900">
                      Kho lấy hàng & Nhận hàng hoàn
                    </h2>
                    <p className="text-xs text-slate-500">
                      Tự động đồng bộ từ Hồ sơ Gian hàng đã xác minh.
                    </p>
                  </div>
                </div>

                <Link
                  to="/seller/profile"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Sửa tại Hồ sơ
                </Link>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="text-xs text-slate-500 flex items-center gap-1">
                    <Store className="w-3.5 h-3.5 text-slate-400" /> Tên Gian hàng / Phụ trách
                  </div>
                  <div className="font-bold text-slate-900 mt-1">
                    {shop.name}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
                  <div className="text-xs text-slate-500 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-slate-400" /> SĐT liên hệ kho
                  </div>
                  <div className="font-mono font-bold text-slate-900 mt-1">
                    {shop.contact_phone || 'Chưa cập nhật'}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 text-sm">
                <div className="text-xs text-slate-500 mb-1">
                  Địa chỉ kho lấy hàng & hoàn trả
                </div>
                <div className="font-semibold text-slate-900">
                  {bInfo.warehouse_address || (
                    <span className="italic font-normal text-amber-600">
                      Chưa thiết lập địa chỉ kho. Vào mục "Hồ sơ Gian hàng" để bổ sung.
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200/60 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Mọi thay đổi Tên Shop, SĐT hoặc Địa chỉ kho được quản lý tập trung tại <b>Hồ sơ Gian hàng</b> và qua Admin xét duyệt.
              </span>
            </div>
          </div>

          {/* Vận chuyển & Phương thức thanh toán */}
          <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b pb-3">
              <Truck className="w-5 h-5 text-blue-600" />
              <div>
                <h2 className="font-bold text-base text-slate-900">
                  Vận chuyển & Xử lý đơn hàng
                </h2>
                <p className="text-xs text-slate-500">
                  Chọn đối tác giao hàng và cam kết thời gian đóng gói.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="label">Đơn vị vận chuyển kích hoạt</label>
              {CARRIERS.map((c) => {
                const active = ops.enabled_carriers.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                      active
                        ? 'border-blue-200 bg-blue-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {c.name}
                      </div>
                      <div className="text-xs text-slate-500">{c.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleCarrier(c.id)}
                      className="w-4 h-4 rounded text-blue-600"
                    />
                  </label>
                );
              })}
            </div>

            <div className="grid sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="label">Cam kết chuẩn bị hàng</label>
                <select
                  className="input"
                  value={ops.prep_time}
                  onChange={(e) =>
                    setOps({ ...ops, prep_time: e.target.value })
                  }
                >
                  <option value="SAME_DAY">Trong ngày (Đơn trước 16h)</option>
                  <option value="NEXT_DAY">Trong vòng 24 giờ</option>
                  <option value="TWO_DAYS">1 – 2 ngày làm việc</option>
                </select>
              </div>

              <div className="flex items-end">
                <label className="w-full flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                  <span className="text-xs font-semibold text-slate-700">
                    Cho phép thanh toán COD
                  </span>
                  <input
                    type="checkbox"
                    checked={ops.allow_cod}
                    onChange={(e) =>
                      setOps({ ...ops, allow_cod: e.target.checked })
                    }
                    className="w-4 h-4 rounded text-emerald-600"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Cảnh báo tồn kho & Chế độ tạm nghỉ bán */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b pb-3">
            <BellRing className="w-5 h-5 text-amber-500" />
            <h2 className="font-bold text-base text-slate-900">
              Cảnh báo Tồn kho & Chế độ Tạm nghỉ bán
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-4 items-start">
            <div>
              <label className="label">Ngưỡng cảnh báo sắp hết hàng</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={500}
                  className="input font-bold"
                  value={ops.low_stock_threshold}
                  onChange={(e) =>
                    setOps({
                      ...ops,
                      low_stock_threshold: Number(e.target.value || 1),
                    })
                  }
                />
                <span className="text-xs text-slate-500 whitespace-nowrap">
                  sản phẩm
                </span>
              </div>
            </div>

            <div className="md:col-span-2 space-y-2.5">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-amber-200/80 bg-amber-50/40">
                <div className="flex items-center gap-2.5">
                  <PauseCircle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      Chế độ Tạm nghỉ bán (Vacation Mode)
                    </div>
                    <div className="text-xs text-slate-500">
                      Tạm ngưng nhận đơn mới khi Shop kiểm kho hoặc nghỉ lễ.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={ops.vacation_mode}
                  onChange={(e) =>
                    setOps({ ...ops, vacation_mode: e.target.checked })
                  }
                  className="w-5 h-5 rounded text-amber-600 cursor-pointer"
                />
              </div>

              {ops.vacation_mode && (
                <input
                  type="text"
                  className="input"
                  placeholder="Lời nhắn hiển thị cho khách hàng khi Shop tạm nghỉ..."
                  value={ops.vacation_note}
                  onChange={(e) =>
                    setOps({ ...ops, vacation_note: e.target.value })
                  }
                />
              )}
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t">
            <Button type="submit" isLoading={savingOps}>
              <Save className="w-4 h-4 mr-1.5" /> Lưu cấu hình Vận hành
            </Button>
          </div>
        </div>
      </form>

      {/* 3. Tài khoản Ngân hàng nhận giải ngân */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="font-bold text-base text-slate-900">
                Tài khoản Ngân hàng nhận tiền giải ngân
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dùng để rút tiền từ Sổ chính tại mục <b>Tài chính & Rút tiền</b>.
              </p>
            </div>
          </div>

          {!showAddBank && (
            <Button
              size="sm"
              onClick={() => {
                setBankForm({
                  bank_name: BANK_GROUPS[0].banks[0],
                  account_number: '',
                  branch: '',
                  is_default: banks.length === 0,
                });
                setShowAddBank(true);
              }}
            >
              <Plus className="w-4 h-4 mr-1.5" /> Thêm tài khoản ngân hàng
            </Button>
          )}
        </div>

        {showAddBank && (
          <form
            onSubmit={handleAddBank}
            className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4"
          >
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Ngân hàng *</label>
                <select
                  className="input bg-white"
                  value={bankForm.bank_name}
                  onChange={(e) =>
                    setBankForm({ ...bankForm, bank_name: e.target.value })
                  }
                >
                  {BANK_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.banks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Số tài khoản *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  className="input bg-white font-mono"
                  placeholder="VD: 1028372631"
                  value={bankForm.account_number}
                  onChange={(e) =>
                    setBankForm({
                      ...bankForm,
                      account_number: e.target.value.replace(/[^\d]/g, ''),
                    })
                  }
                />
              </div>
              <div>
                <label className="label flex items-center gap-1.5">
                  Tên chủ tài khoản (Định danh mặc định) *
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                </label>
                <input
                  type="text"
                  readOnly
                  disabled
                  className="input bg-slate-100 text-slate-700 font-bold uppercase cursor-not-allowed"
                  value={lockedHolderName}
                />
                <p className="text-[11px] text-amber-700 mt-1">
                  Tự động khóa theo họ tên chủ tài khoản để ngăn hành vi rút tiền sang tài khoản lạ.
                </p>
              </div>
              <div>
                <label className="label">Chi nhánh (Tùy chọn)</label>
                <input
                  type="text"
                  className="input bg-white"
                  placeholder="VD: CN TP. Hồ Chí Minh"
                  value={bankForm.branch}
                  onChange={(e) =>
                    setBankForm({ ...bankForm, branch: e.target.value })
                  }
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={bankForm.is_default}
                onChange={(e) =>
                  setBankForm({ ...bankForm, is_default: e.target.checked })
                }
                className="w-4 h-4 rounded border-slate-300 text-emerald-600"
              />
              <span>Đặt làm tài khoản ngân hàng mặc định</span>
            </label>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAddBank(false)}
              >
                Hủy
              </Button>
              <Button type="submit" isLoading={savingBank}>
                Lưu tài khoản
              </Button>
            </div>
          </form>
        )}

        {banks.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Shop chưa cấu hình tài khoản ngân hàng nào. Bấm{' '}
            <b>Thêm tài khoản ngân hàng</b> để thiết lập.
          </div>
        ) : (
          <div className="space-y-3">
            {banks.map((acc, idx) => (
              <div
                key={acc.id || idx}
                className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-4 ${
                  acc.is_default
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <span>{acc.bank_name}</span>
                    {acc.is_default && (
                      <span className="inline-flex items-center gap-1 text-[11px] bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Mặc định
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono font-semibold text-slate-700 mt-1">
                    STK: {acc.account_number} · Chủ TK: {acc.account_holder}
                    {acc.branch ? ` · ${acc.branch}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!acc.is_default && acc.id && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={savingBank}
                      onClick={() => handleSetDefault(acc.id)}
                    >
                      <Star className="w-3.5 h-3.5 mr-1" /> Đặt mặc định
                    </Button>
                  )}
                  {acc.id && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-rose-600 border-rose-200 hover:bg-rose-50"
                      disabled={savingBank}
                      onClick={() => handleDeleteBank(acc.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" /> Xóa
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}