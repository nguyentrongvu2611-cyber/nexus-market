import { useEffect, useState } from 'react';
import { CheckCircle, Store, Mail, Phone, FileText } from 'lucide-react';
import { adminApi } from '../../api/admin';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import { formatDate } from '../../utils/format';

export default function AdminShopsPage() {
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

  const loadPending = () => {
    setLoading(true);
    adminApi
      .getPendingShops()
      .then((res) => setShops(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadPending();
  }, []);

  const handleApprove = async (shopId) => {
    setBusyId(shopId);
    try {
      await adminApi.approveShop(shopId);
      toast.success('Đã phê duyệt gian hàng & cấp quyền SELLER!');
      loadPending();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Duyệt Gian hàng đăng ký mới
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Kiểm tra thông tin pháp lý KYC trước khi cấp quyền mở bán trên sàn.
        </p>
      </div>

      {loading ? (
        <Spinner />
      ) : shops.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center text-slate-500 border border-slate-100">
          Không có yêu cầu mở gian hàng nào đang chờ duyệt.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {shops.map((s) => (
            <div
              key={s.id}
              className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                      <Store className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-lg">
                        {s.name}
                      </h3>
                      <span className="text-xs font-mono text-slate-400">
                        @{s.slug} · ID #{s.id}
                      </span>
                    </div>
                  </div>
                  <span className="text-xs bg-amber-100 text-amber-800 px-2.5 py-1 rounded-full font-semibold">
                    Chờ duyệt
                  </span>
                </div>

                <div className="text-sm text-slate-600 space-y-1.5 pt-2 border-t">
                  <div className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-slate-400" />
                    <span>{s.contact_email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="w-4 h-4 text-slate-400" />
                    <span>{s.contact_phone}</span>
                  </div>
                  {s.business_info && Object.keys(s.business_info).length > 0 && (
                    <div className="bg-slate-50 p-3 rounded-xl text-xs font-mono text-slate-600 mt-2">
                      <div className="font-sans font-semibold text-slate-700 mb-1 flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" /> Hồ sơ pháp lý:
                      </div>
                      {JSON.stringify(s.business_info)}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t flex items-center justify-between">
                <span className="text-xs text-slate-400">
                  Gửi lúc: {formatDate(s.created_at)}
                </span>
                <Button
                  variant="success"
                  size="sm"
                  isLoading={busyId === s.id}
                  onClick={() => handleApprove(s.id)}
                >
                  <CheckCircle className="w-4 h-4 mr-1.5" /> Phê duyệt Shop
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}