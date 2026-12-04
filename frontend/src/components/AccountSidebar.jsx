import { Link, NavLink } from 'react-router-dom';
import {
  Coins,
  CreditCard,
  KeyRound,
  MapPin,
  Package,
  Store,
  Ticket,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AccountSidebar() {
  const { user } = useAuth();
  const hasShop = user?.roles?.includes('SELLER') || user?.shop;

  const navItems = [
    { to: '/profile', label: 'Hồ sơ cá nhân', icon: User, end: true },
    { to: '/orders', label: 'Đơn mua', icon: Package },
    { to: '/profile/wallet', label: 'Ví & Hoàn tiền', icon: Wallet },
    { to: '/profile/bank', label: 'Ngân hàng', icon: CreditCard },
    { to: '/profile/addresses', label: 'Sổ địa chỉ', icon: MapPin },
    { to: '/profile/password', label: 'Đổi mật khẩu', icon: KeyRound },
    { to: '/profile/vouchers', label: 'Kho Voucher', icon: Ticket },
    { to: '/profile/coins', label: 'Nexus Xu', icon: Coins },
    {
      to: hasShop ? '/seller' : '/profile/register-shop',
      label: hasShop ? 'Kênh Người Bán' : 'Đăng ký Mở Shop',
      icon: Store,
    },
  ];

  const displayName = user?.full_name || user?.username || 'Khách hàng';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <aside className="w-full md:w-64 shrink-0">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 space-y-4">
        {/* Header User */}
        <div className="flex items-center gap-3 pb-3 border-b border-gray-100">
          <div className="w-11 h-11 rounded-full bg-brand-600 text-white flex items-center justify-center font-bold text-base shrink-0 overflow-hidden">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={displayName}
                className="w-full h-full object-cover"
              />
            ) : (
              initial
            )}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-gray-900 text-sm truncate">
              {displayName}
            </div>
            <div className="text-xs text-gray-500 truncate">
              {user?.email || ''}
            </div>
          </div>
        </div>

        {/* Danh sách Menu */}
        <nav className="space-y-1 text-sm">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium transition ${
                    isActive
                      ? 'bg-brand-50 text-brand-600 font-semibold'
                      : 'text-gray-700 hover:bg-gray-50 hover:text-brand-600'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          <Link
            to="/profile/delete"
            className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-medium text-red-600 hover:bg-red-50 transition mt-2"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Xóa tài khoản</span>
          </Link>
        </nav>
      </div>
    </aside>
  );
}