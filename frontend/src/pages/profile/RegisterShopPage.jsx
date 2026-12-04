import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Store, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import { sellerApi } from '../../api/seller';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';

export default function RegisterShopPage() {
  const { user, reload } = useAuth();
  const toast = useToast();

  const [shop, setShop] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: '',
    slug: '',
    contact_email: user?.email || '',
    contact_phone: user?.phone || '',
    tax_code: '',
    business_address: '',
  });

  const loadShop = () => {
    setLoading(true);
    sellerApi
      .getMyShop()
      .then((res) => setShop(res.data))
      .catch(() => setShop(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadShop();
  }, []);

  const handleNameChange = (val) => {
    const autoSlug = val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    setForm((prev) => ({ ...prev, name: val, slug: autoSlug }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await sellerApi.registerShop({
        name: form.name.trim(),
        slug: form.slug.trim(),
        contact_email: form.contact_email.trim(),
        contact_phone: form.contact_phone.trim(),
        business_info: {
          tax_code: form.tax_code.trim(),
          business_address: form.business_address.trim(),
        },
      });
      await reload();
      toast.success('Đã gửi hồ sơ đăng ký Gian hàng! Vui lòng chờ Admin duyệt.');
      loadShop();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spinner />;

  if (shop) {
    return (
      <div className="bg-white rounded-2xl p-8 shadow-sm border border-gray-100 space-y-6">
        <div className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900">{shop.name}</h1>
              <div className="text-xs font-mono text-gray-500">@{shop.slug}</div>
            </div>
          </div>
          <StatusBadge status={shop.status} />
        </div>

        {shop.status === 'PENDING' && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-sm text-amber-800">
            <Clock className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Hồ sơ đang chờ Admin xét duyệt</div>
              <p className="mt-1 text-xs">
                Quản trị viên đang kiểm tra thông tin KYC của bạn. Sau khi được
                duyệt, bạn có thể truy cập Kênh Người Bán để đăng sản phẩm.
              </p>
            </div>
          </div>
        )}

        {shop.status === 'APPROVED' && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-emerald-800">
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <div>
                <div className="font-bold">Gian hàng đã hoạt động!</div>
                <div className="text-xs">
                  Bạn đã có quyền quản lý sản phẩm và xử lý đơn hàng.
                </div>
              </div>
            </div>
            <Link to="/seller">
              <Button variant="success">Vào Kênh Người Bán</Button>
            </Link>
          </div>
        )}

        {shop.status === 'REJECTED' && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-800">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Hồ sơ bị từ chối</div>
              <p className="mt-1 text-xs">
                Lý do: {shop.status_reason || 'Thông tin pháp lý chưa hợp lệ.'}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
      <div className="border-b border-gray-100 pb-4 mb-6">
        <h1 className="text-xl font-bold text-gray-900">
          Đăng ký Mở Gian hàng (KYC)
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Trở thành đối tác bán hàng chính thức trên Nexus Market.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Tên Gian hàng</label>
            <input
              required
              placeholder="VD: Nexus Tech Store"
              className="input"
              value={form.name}
              onChange={(e) => handleNameChange(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Đường dẫn (Slug)</label>
            <input
              required
              className="input font-mono text-xs"
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Email liên hệ Shop</label>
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
            <label className="label">Số điện thoại Shop</label>
            <input
              required
              className="input"
              value={form.contact_phone}
              onChange={(e) =>
                setForm({ ...form, contact_phone: e.target.value })
              }
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Mã số thuế / CCCD chủ hộ</label>
            <input
              required
              placeholder="VD: 079200012345"
              className="input font-mono"
              value={form.tax_code}
              onChange={(e) => setForm({ ...form, tax_code: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Địa chỉ kho lấy hàng</label>
            <input
              required
              placeholder="VD: Quận 12, TP. Hồ Chí Minh"
              className="input"
              value={form.business_address}
              onChange={(e) =>
                setForm({ ...form, business_address: e.target.value })
              }
            />
          </div>
        </div>

        <div className="pt-2">
          <Button type="submit" size="lg" isLoading={submitting}>
            Gửi hồ sơ xét duyệt
          </Button>
        </div>
      </form>
    </div>
  );
}