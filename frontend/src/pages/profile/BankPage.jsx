import { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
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

export default function BankPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [accounts, setAccounts] = useState([]);
  const [profileFullName, setProfileFullName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    bank_name: BANK_GROUPS[0].banks[0],
    account_number: '',
    branch: '',
    is_default: false,
  });

  const lockedHolderName = toUnsignedUpper(
    profileFullName || user?.full_name || ''
  );

  const loadBanks = async () => {
    setLoading(true);
    try {
      const res = await authApi.getProfile();
      const data = res.data || {};
      const list = Array.isArray(data.bank_accounts) ? data.bank_accounts : [];
      const fullName = data.full_name || user?.full_name || '';
      setAccounts(list);
      setProfileFullName(fullName);
    } catch (err) {
      toast.error(
        err.message || 'Không thể tải danh sách tài khoản ngân hàng.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBanks();
  }, []);

  const openAddForm = () => {
    setForm({
      bank_name: BANK_GROUPS[0].banks[0],
      account_number: '',
      branch: '',
      is_default: accounts.length === 0,
    });
    setShowForm(true);
  };

  const persistAccounts = async (nextList, successMsg) => {
    setSaving(true);
    try {
      await authApi.updateProfile({ bank_accounts: nextList });
      setAccounts(nextList);
      toast.success(successMsg);
    } catch (err) {
      toast.error(err.message || 'Cập nhật thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    const cleanNumber = form.account_number.replace(/\s+/g, '');
    if (!/^\d{6,20}$/.test(cleanNumber)) {
      toast.error('Số tài khoản phải gồm từ 6 đến 20 chữ số.');
      return;
    }
    if (!lockedHolderName) {
      toast.error(
        'Vui lòng cập nhật Họ và tên trong Hồ sơ cá nhân trước khi thêm tài khoản ngân hàng.'
      );
      return;
    }

    const isDefault = accounts.length === 0 ? true : Boolean(form.is_default);
    const baseList = isDefault
      ? accounts.map((a) => ({ ...a, is_default: false }))
      : [...accounts];

    const newItem = {
      id: Date.now(),
      bank_name: form.bank_name,
      account_number: cleanNumber,
      account_holder: lockedHolderName,
      branch: form.branch.trim(),
      is_default: isDefault,
    };

    await persistAccounts(
      [...baseList, newItem],
      'Đã liên kết tài khoản ngân hàng thành công!'
    );
    setShowForm(false);
  };

  const handleSetDefault = async (id) => {
    const nextList = accounts.map((a) => ({
      ...a,
      is_default: a.id === id,
    }));
    await persistAccounts(nextList, 'Đã đặt làm tài khoản mặc định.');
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Bạn có chắc muốn gỡ liên kết tài khoản ngân hàng này?'))
      return;
    let nextList = accounts.filter((a) => a.id !== id);
    if (nextList.length > 0 && !nextList.some((a) => a.is_default)) {
      nextList[0] = { ...nextList[0], is_default: true };
    }
    await persistAccounts(nextList, 'Đã xóa tài khoản ngân hàng.');
  };

  if (loading) return <Spinner />;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">
            Tài khoản Ngân hàng
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Dùng để nhận tiền hoàn trả từ Ví Nexus hoặc giải ngân doanh thu bán hàng.
          </p>
        </div>
        {!showForm && (
          <Button onClick={openAddForm}>
            <Plus className="w-4 h-4 mr-1.5" /> Thêm Tài khoản
          </Button>
        )}
      </div>

      {/* Form thêm mới */}
      {showForm && (
        <form
          onSubmit={handleAdd}
          className="bg-gray-50/80 border border-gray-200 rounded-2xl p-5 space-y-4"
        >
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="label">Tên Ngân hàng *</label>
              <select
                className="input bg-white"
                value={form.bank_name}
                onChange={(e) =>
                  setForm({ ...form, bank_name: e.target.value })
                }
                required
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
                className="input bg-white font-mono"
                placeholder="VD: 0123456789"
                value={form.account_number}
                onChange={(e) =>
                  setForm({
                    ...form,
                    account_number: e.target.value.replace(/[^\d]/g, ''),
                  })
                }
                required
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
                className="input bg-gray-100 text-gray-700 font-bold uppercase cursor-not-allowed"
                value={lockedHolderName}
              />
              <p className="text-[11px] text-amber-700 mt-1">
                Khóa mặc định theo họ tên chủ tài khoản đã đăng ký để chống rút tiền giả mạo.
              </p>
            </div>

            <div>
              <label className="label">Chi nhánh (Tùy chọn)</label>
              <input
                type="text"
                className="input bg-white"
                placeholder="VD: CN TP. Hồ Chí Minh"
                value={form.branch}
                onChange={(e) => setForm({ ...form, branch: e.target.value })}
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) =>
                setForm({ ...form, is_default: e.target.checked })
              }
              className="w-4 h-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
            />
            <span>Đặt làm tài khoản ngân hàng mặc định</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowForm(false)}
              disabled={saving}
            >
              Hủy
            </Button>
            <Button type="submit" isLoading={saving}>
              Lưu tài khoản
            </Button>
          </div>
        </form>
      )}

      {/* Danh sách tài khoản đã liên kết */}
      {accounts.length === 0 ? (
        <div className="py-14 text-center text-gray-400">
          <CreditCard className="w-12 h-12 mx-auto mb-2.5 opacity-30" />
          <div className="text-sm">Bạn chưa liên kết tài khoản ngân hàng nào.</div>
        </div>
      ) : (
        <div className="space-y-3">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 transition ${
                acc.is_default
                  ? 'border-brand-200 bg-brand-50/30'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-brand-100 text-brand-700 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-gray-900 flex flex-wrap items-center gap-2">
                    <span>{acc.bank_name}</span>
                    {acc.is_default && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-brand-600 text-white px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" /> Mặc định
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-mono font-semibold text-gray-800 mt-1">
                    STK: {acc.account_number}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    Chủ TK: <b className="text-gray-700">{acc.account_holder}</b>
                    {acc.branch ? ` • Chi nhánh: ${acc.branch}` : ''}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!acc.is_default && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => handleSetDefault(acc.id)}
                  >
                    <Star className="w-3.5 h-3.5 mr-1" /> Đặt mặc định
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="text-red-600 border-red-200 hover:bg-red-50"
                  disabled={saving}
                  onClick={() => handleDelete(acc.id)}
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> Xóa
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}