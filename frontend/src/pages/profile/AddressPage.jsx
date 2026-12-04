import { useEffect, useState } from 'react';
import { MapPin, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { authApi } from '../../api/auth';
import { useToast } from '../../context/ToastContext';
import Spinner from '../../components/Spinner';
import { Button } from '../../components/ui/Button';

export default function AddressPage() {
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    recipient_name: '',
    phone: '',
    address_line: '',
    ward: '',
    district: '',
    city: '',
    is_default: false,
  });
  const toast = useToast();

  useEffect(() => {
    setLoading(true);
    authApi
      .getProfile()
      .then((res) => setAddresses(res.data?.addresses || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const persistAddresses = async (nextList, msg) => {
    setSaving(true);
    try {
      await authApi.updateProfile({ addresses: nextList });
      setAddresses(nextList);
      toast.success(msg);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    const isFirst = addresses.length === 0;
    const makeDefault = isFirst || form.is_default;
    const baseList = makeDefault
      ? addresses.map((a) => ({ ...a, is_default: false }))
      : addresses;

    const newAddr = {
      id: Date.now(),
      ...form,
      is_default: makeDefault,
    };

    await persistAddresses([...baseList, newAddr], 'Đã thêm địa chỉ mới!');
    setForm({
      recipient_name: '',
      phone: '',
      address_line: '',
      ward: '',
      district: '',
      city: '',
      is_default: false,
    });
    setShowForm(false);
  };

  const handleSetDefault = async (id) => {
    const nextList = addresses.map((a) => ({
      ...a,
      is_default: a.id === id,
    }));
    await persistAddresses(nextList, 'Đã đặt làm địa chỉ mặc định.');
  };

  const handleRemove = async (id) => {
    if (!window.confirm('Xóa địa chỉ này?')) return;
    await persistAddresses(
      addresses.filter((a) => a.id !== id),
      'Đã xóa địa chỉ.'
    );
  };

  if (loading) return <Spinner />;

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3 border-b border-gray-100 pb-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Địa chỉ của tôi</h1>
          <p className="text-sm text-gray-500 mt-1">
            Quản lý địa chỉ nhận hàng mặc định khi thanh toán.
          </p>
        </div>
        <Button size="sm" onClick={() => setShowForm(!showForm)}>
          <Plus className="w-4 h-4 mr-1.5" /> Thêm Địa chỉ mới
        </Button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAdd}
          className="bg-gray-50 p-4 rounded-xl border border-gray-200 grid sm:grid-cols-2 gap-4"
        >
          <div>
            <label className="label">Họ tên người nhận</label>
            <input
              required
              className="input bg-white"
              value={form.recipient_name}
              onChange={(e) =>
                setForm({ ...form, recipient_name: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Số điện thoại</label>
            <input
              required
              className="input bg-white"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Địa chỉ cụ thể (Số nhà, tên đường)</label>
            <input
              required
              className="input bg-white"
              value={form.address_line}
              onChange={(e) =>
                setForm({ ...form, address_line: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Phường / Xã</label>
            <input
              required
              className="input bg-white"
              value={form.ward}
              onChange={(e) => setForm({ ...form, ward: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Quận / Huyện</label>
            <input
              required
              className="input bg-white"
              value={form.district}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Tỉnh / Thành phố</label>
            <input
              required
              className="input bg-white"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </div>
          <div className="flex items-center gap-2 pt-6">
            <input
              type="checkbox"
              id="addrDefault"
              checked={form.is_default}
              onChange={(e) =>
                setForm({ ...form, is_default: e.target.checked })
              }
              className="w-4 h-4 text-brand-600"
            />
            <label htmlFor="addrDefault" className="text-sm text-gray-700">
              Đặt làm địa chỉ mặc định
            </label>
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowForm(false)}
            >
              Hủy
            </Button>
            <Button type="submit" size="sm" isLoading={saving}>
              Lưu địa chỉ
            </Button>
          </div>
        </form>
      )}

      {addresses.length === 0 ? (
        <div className="text-center py-12 text-gray-400 text-sm">
          Bạn chưa lưu địa chỉ nhận hàng nào.
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {addresses.map((addr) => (
            <div
              key={addr.id}
              className="py-4 flex flex-wrap justify-between items-start gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-gray-900">
                    {addr.recipient_name}
                  </span>
                  <span className="text-gray-400">|</span>
                  <span className="text-sm text-gray-600">{addr.phone}</span>
                  {addr.is_default && (
                    <span className="text-xs bg-brand-50 text-brand-700 border border-brand-200 px-2 py-0.5 rounded font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Mặc định
                    </span>
                  )}
                </div>
                <div className="text-sm text-gray-600 flex items-start gap-1.5">
                  <MapPin className="w-4 h-4 text-gray-400 shrink-0 mt-0.5" />
                  <span>
                    {addr.address_line}, {addr.ward}, {addr.district},{' '}
                    {addr.city}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!addr.is_default && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleSetDefault(addr.id)}
                  >
                    Thiết lập mặc định
                  </Button>
                )}
                <button
                  onClick={() => handleRemove(addr.id)}
                  className="text-gray-400 hover:text-red-600 p-2"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}