import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api/admin';
import Spinner from '../../components/Spinner';
import ErrorBanner from '../../components/ErrorBanner';
import StatusBadge from '../../components/StatusBadge';

export default function AdminApprovedShopsPage() {
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadShops = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.getApprovedShops();
      setShops(res.data || []);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShops();
  }, [loadShops]);

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Gian hàng đang hoạt động
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Danh sách các Shop đã được xác thực và đang kinh doanh trên Nexus Market.
        </p>
      </div>

      {error && <ErrorBanner error={error} onDismiss={() => setError(null)} />}

      {loading ? (
        <Spinner />
      ) : shops.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center text-slate-500 border border-slate-100">
          Chưa có cửa hàng nào được duyệt.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 border-b font-semibold uppercase text-xs">
                <tr>
                  <th className="px-4 py-3.5">ID Shop</th>
                  <th className="px-4 py-3.5">Tên Gian hàng</th>
                  <th className="px-4 py-3.5">Chủ sở hữu</th>
                  <th className="px-4 py-3.5">Email liên hệ</th>
                  <th className="px-4 py-3.5">Số điện thoại</th>
                  <th className="px-4 py-3.5">Phân loại</th>
                  <th className="px-4 py-3.5">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shops.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3.5 font-mono font-medium">#{s.id}</td>
                    <td className="px-4 py-3.5 font-bold text-slate-900">
                      {s.name}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-indigo-600">
                      User #{s.owner_id}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {s.contact_email}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {s.contact_phone}
                    </td>
                    <td className="px-4 py-3.5">
                      {s.is_platform_shop ? (
                        <span className="bg-blue-100 text-blue-700 text-xs px-2.5 py-0.5 rounded-full font-bold">
                          Nexus Mall
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Đối tác</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={s.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}