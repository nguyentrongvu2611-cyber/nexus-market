import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  PlusCircle,
  Wallet,
  Ticket,
  Scale,
  Store,
  Settings,
  ArrowLeft,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const MENU = [
  { to: '/seller', label: 'Tổng quan Shop', icon: LayoutDashboard, end: true },
  { to: '/seller/orders', label: 'Quản lý Đơn hàng', icon: ShoppingBag },
  { to: '/seller/products', label: 'Tất cả Sản phẩm', icon: Package, end: true },
  { to: '/seller/products/create', label: 'Thêm Sản phẩm mới', icon: PlusCircle },
  { to: '/seller/finance', label: 'Tài chính & Rút tiền', icon: Wallet },
  { to: '/seller/marketing', label: 'Kênh Marketing (Voucher)', icon: Ticket },
  { to: '/seller/disputes', label: 'Khiếu nại / Trả hàng', icon: Scale },
  { to: '/seller/profile', label: 'Hồ sơ Gian hàng', icon: Store },
  { to: '/seller/settings', label: 'Cài đặt Shop', icon: Settings },
];

export default function SellerLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center font-bold">
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">
              {user?.shop?.name || 'Kênh Người Bán'}
            </div>
            <div className="text-[11px] text-slate-400">Nexus Seller Center</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {MENU.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-orange-50 text-orange-600 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 space-y-1">
          <Link
            to="/"
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            <ArrowLeft className="w-4 h-4" /> Về trang mua sắm
          </Link>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            <LogOut className="w-4 h-4" /> Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 p-6 lg:p-8 overflow-y-auto">
        <div className="max-w-7xl mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}