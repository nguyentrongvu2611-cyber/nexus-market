import { useEffect, useState } from 'react';
import { CheckCircle, Package } from 'lucide-react';
import { adminApi } from '../../api/admin';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { formatDate } from '../../utils/format';

export default function AdminProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const toast = useToast();

  const loadProducts = () => {
    setLoading(true);
    adminApi
      .getPendingProducts()
      .then((res) => setProducts(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProducts();
  }, []);

  const handleApprove = async (id) => {
    setBusyId(id);
    try {
      await adminApi.approveProduct(id);
      toast.success('Đã phê duyệt sản phẩm hiển thị lên trang chủ!');
      loadProducts();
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
          Kiểm duyệt Sản phẩm mới
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Duyệt các sản phẩm Seller vừa đăng tải để mở bán công khai.
        </p>
      </div>

      {loading ? (
        <Spinner />
      ) : products.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center text-slate-500 border border-slate-100">
          Không có sản phẩm nào đang chờ duyệt.
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 border-b font-semibold uppercase text-xs">
              <tr>
                <th className="px-4 py-3.5">Mã Nexus</th>
                <th className="px-4 py-3.5">Tên sản phẩm</th>
                <th className="px-4 py-3.5">Shop ID</th>
                <th className="px-4 py-3.5">Ngày tạo</th>
                <th className="px-4 py-3.5">Trạng thái</th>
                <th className="px-4 py-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3.5 font-mono text-xs text-indigo-600 font-bold">
                    {p.nexus_code}
                  </td>
                  <td className="px-4 py-3.5 font-semibold text-slate-900 flex items-center gap-2">
                    <Package className="w-4 h-4 text-slate-400" />
                    {p.name}
                  </td>
                  <td className="px-4 py-3.5 font-mono">#{p.shop_id}</td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">
                    {formatDate(p.created_at)}
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Button
                      size="sm"
                      variant="success"
                      isLoading={busyId === p.id}
                      onClick={() => handleApprove(p.id)}
                    >
                      <CheckCircle className="w-4 h-4 mr-1" /> Duyệt mở bán
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}