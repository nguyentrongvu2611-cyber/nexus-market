import { useEffect, useState } from 'react';
import {
  TrendingUp,
  Users,
  ShoppingBag,
  ArrowUpRight,
  DollarSign,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../../api/admin';
import { useToast } from '../../context/ToastContext';
import { Skeleton } from '../../components/Skeleton';
import { formatVND } from '../../utils/format';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const loadDashboardData = () => {
    setLoading(true);
    adminApi
      .getDashboardStats()
      .then((res) => setStats(res.data))
      .catch((err) => toast.error(err.message || 'Không thể tải thống kê'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">Tổng quan Hệ thống</h1>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan Hệ thống</h1>
          <p className="text-slate-500 mt-1 text-sm">
            Cập nhật lúc: {new Date().toLocaleString('vi-VN')}
          </p>
        </div>
        <button
          onClick={loadDashboardData}
          className="bg-white border text-sm rounded-xl px-4 py-2 hover:bg-slate-50 shadow-sm transition-all font-medium text-slate-700 flex items-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> Làm mới
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-gradient-to-br from-indigo-500 to-indigo-700 rounded-2xl p-6 text-white shadow-lg shadow-indigo-200 relative overflow-hidden">
          <div className="absolute -right-4 -top-4 opacity-20">
            <DollarSign className="w-24 h-24" />
          </div>
          <div className="text-indigo-100 text-sm font-medium mb-1">
            Tổng doanh thu hoa hồng sàn
          </div>
          <div className="text-3xl font-bold">
            {formatVND(stats?.total_revenue || 0)}
          </div>
          <div className="mt-4 flex items-center gap-1 text-xs bg-white/20 w-fit px-2 py-1 rounded">
            <ArrowUpRight className="w-3 h-3" /> Thời gian thực
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="p-3 rounded-xl bg-orange-100 text-orange-600 w-fit">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold text-slate-900">
              {(stats?.total_orders || 0).toLocaleString()}
            </div>
            <div className="text-sm text-slate-500 mt-1">
              Tổng đơn hàng (Sub-orders)
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="p-3 rounded-xl bg-emerald-100 text-emerald-600 w-fit">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold text-slate-900">
              {(stats?.total_shops || 0).toLocaleString()}
            </div>
            <div className="text-sm text-slate-500 mt-1">
              Gian hàng đang hoạt động
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
          <div className="p-3 rounded-xl bg-blue-100 text-blue-600 w-fit">
            <Users className="w-6 h-6" />
          </div>
          <div className="mt-4">
            <div className="text-2xl font-bold text-slate-900">
              {(stats?.total_users || 0).toLocaleString()}
            </div>
            <div className="text-sm text-slate-500 mt-1">
              Tổng tài khoản đăng ký
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}