import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  Globe,
  HelpCircle,
  Search,
  ShoppingCart,
  Store,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useRealtime } from '../context/RealtimeContext';
import ChatWidget from './ChatWidget';
import { applyPageLanguage } from '../utils/autoTranslate';

const UI_TEXT = {
  'Tiếng Việt': {
    sellerCenter: 'Kênh Người Bán',
    registerShop: 'Đăng ký Mở Shop',
    home: 'Trang chủ',
    connect: 'Kết nối',
    notifications: 'Thông báo',
    newNotifs: 'Thông báo mới nhận',
    noNotifs: 'Chưa có thông báo nào.',
    support: 'Hỗ trợ',
    myAccount: 'Tài khoản của tôi',
    myOrders: 'Đơn mua',
    logout: 'Đăng xuất',
    searchPlaceholder: 'Tìm kiếm sản phẩm, thương hiệu hoặc mã sản phẩm...',
    login: 'Đăng nhập',
    register: 'Đăng ký',
    footerTitle: '© 2026 Nexus Market — Hệ thống Sàn Thương mại Điện tử Đa Gian hàng',
    privacy: 'Chính sách bảo mật',
    helpCenter: 'Trung tâm hỗ trợ',
    sellOnNexus: 'Đăng ký bán hàng',
  },
  English: {
    sellerCenter: 'Seller Centre',
    registerShop: 'Open a Shop',
    home: 'Home',
    connect: 'Follow us',
    notifications: 'Notifications',
    newNotifs: 'Recent Notifications',
    noNotifs: 'No notifications yet.',
    support: 'Help',
    myAccount: 'My Account',
    myOrders: 'My Purchases',
    logout: 'Logout',
    searchPlaceholder: 'Search for products, brands or SKUs...',
    login: 'Login',
    register: 'Sign Up',
    footerTitle: '© 2026 Nexus Market — Multi-Vendor E-Commerce Platform',
    privacy: 'Privacy Policy',
    helpCenter: 'Help Centre',
    sellOnNexus: 'Sell on Nexus',
  },
};

export default function Layout() {
  const { user, logout } = useAuth();
  const cart = useCart();
  const { notifications, unreadCount, markAllRead } = useRealtime();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [lang, setLang] = useState(
    () => localStorage.getItem('nexus_lang') || 'Tiếng Việt'
  );
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef(null);

  const t = UI_TEXT[lang] || UI_TEXT['Tiếng Việt'];
  const hasShop = user?.roles?.includes('SELLER') || user?.shop;
  const sellerLink = hasShop ? '/seller' : '/profile/register-shop';

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) {
        setLangOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    applyPageLanguage(lang);
    const observer = new MutationObserver(() => {
      applyPageLanguage(lang);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => observer.disconnect();
  }, [lang]);

  const handleSelectLang = (nextLang) => {
    setLang(nextLang);
    localStorage.setItem('nexus_lang', nextLang);
    setLangOpen(false);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      {/* TOP BAR */}
      <div className="bg-brand-700 text-white text-xs py-1.5 relative z-50">
        <div className="max-w-7xl mx-auto px-4 flex justify-between items-center">
          <div className="flex gap-4 items-center">
            <Link to={sellerLink} className="hover:text-brand-200 font-medium">
              {t.sellerCenter}
            </Link>
            <span className="opacity-40">|</span>
            <Link to="/" className="hover:text-brand-200">
              {t.home}
            </Link>
            <span className="opacity-40">|</span>
            <span>
              {t.connect} <span className="font-bold">f</span>{' '}
              <span className="font-bold">ig</span>
            </span>
          </div>

          <div className="flex gap-4 items-center">
            {/* Chuông Thông báo Real-time */}
            <div className="relative group/notif py-0.5">
              <button
                type="button"
                onMouseEnter={markAllRead}
                className="hover:text-brand-200 flex items-center gap-1 relative"
              >
                <Bell className="w-3.5 h-3.5" /> {t.notifications}
                {unreadCount > 0 && (
                  <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 rounded-full">
                    {unreadCount}
                  </span>
                )}
              </button>
              <div className="absolute right-0 top-full pt-1.5 w-80 opacity-0 invisible group-hover/notif:opacity-100 group-hover/notif:visible transition-all z-50">
                <div className="bg-white rounded-xl shadow-xl border border-gray-100 text-gray-800 overflow-hidden">
                  <div className="px-4 py-2.5 bg-gray-50 border-b text-xs font-bold text-gray-600">
                    {t.newNotifs}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-gray-400">
                        {t.noNotifs}
                      </div>
                    ) : (
                      notifications.map((n, idx) => (
                        <div key={idx} className="p-3 hover:bg-gray-50 text-xs">
                          <div className="font-semibold text-gray-900">
                            {n.title}
                          </div>
                          <div className="text-gray-500 mt-0.5">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <Link
              to="/support"
              className="hover:text-brand-200 flex items-center gap-1"
            >
              <HelpCircle className="w-3.5 h-3.5" /> {t.support}
            </Link>

            {/* Ngôn ngữ (Hỗ trợ cả Hover liền mạch lẫn Click) */}
            <div
              ref={langRef}
              onMouseEnter={() => setLangOpen(true)}
              onMouseLeave={() => setLangOpen(false)}
              className="relative py-0.5"
            >
              <button
                type="button"
                onClick={() => setLangOpen((prev) => !prev)}
                className="flex items-center gap-1 hover:text-brand-200 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{lang}</span>
              </button>

              {langOpen && (
                <div className="absolute top-full right-0 pt-1.5 z-50">
                  <div className="bg-white text-gray-800 shadow-xl rounded-xl border border-gray-100 w-36 py-1 overflow-hidden text-xs">
                    {['Tiếng Việt', 'English'].map((option) => {
                      const active = lang === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => handleSelectLang(option)}
                          className={`w-full px-3.5 py-2 text-left flex items-center justify-between hover:bg-brand-50 transition ${
                            active
                              ? 'font-bold text-brand-600 bg-brand-50/40'
                              : 'text-gray-700'
                          }`}
                        >
                          <span>{option}</span>
                          {active && <Check className="w-3.5 h-3.5 text-brand-600" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* User Dropdown */}
            {user && (
              <div className="relative group/user py-0.5">
                <div className="flex items-center gap-2 cursor-pointer hover:text-brand-200">
                  <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center font-bold text-[10px]">
                    {user.full_name?.charAt(0) ||
                      user.username?.charAt(0) ||
                      'U'}
                  </div>
                  <span className="font-medium">
                    {user.username || user.full_name}
                  </span>
                </div>
                <div className="absolute right-0 top-full pt-1.5 w-48 opacity-0 invisible group-hover/user:opacity-100 group-hover/user:visible transition-all z-50">
                  <div className="bg-white rounded-xl shadow-xl border border-gray-100 text-gray-800 p-2">
                    <Link
                      to="/profile"
                      className="block px-3 py-2 text-sm rounded-lg hover:bg-gray-50"
                    >
                      {t.myAccount}
                    </Link>
                    <Link
                      to="/orders"
                      className="block px-3 py-2 text-sm rounded-lg hover:bg-gray-50"
                    >
                      {t.myOrders}
                    </Link>
                    <Link
                      to={sellerLink}
                      className="block px-3 py-2 text-sm rounded-lg hover:bg-orange-50 text-orange-600 font-semibold border-t border-gray-100 mt-1 pt-2"
                    >
                      {hasShop ? t.sellerCenter : t.registerShop}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        navigate('/');
                      }}
                      className="block w-full text-left px-3 py-2 text-sm text-red-600 rounded-lg hover:bg-red-50 mt-1"
                    >
                      {t.logout}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MAIN HEADER */}
      <header className="bg-brand-600 text-white sticky top-0 z-40 shadow-md">
        <div className="max-w-7xl mx-auto px-4 h-20 flex items-center gap-6">
          <Link
            to="/"
            className="flex items-center gap-2 text-2xl sm:text-3xl font-bold tracking-tighter shrink-0"
          >
            <Store className="w-9 h-9" />
            Nexus<span className="text-brand-200">Market</span>
          </Link>

          <form
            onSubmit={handleSearch}
            className="hidden md:flex flex-1 max-w-3xl flex-col gap-1"
          >
            <div className="flex relative">
              <input
                type="text"
                placeholder={t.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 px-4 rounded-l-lg text-gray-900 focus:outline-none"
              />
              <button
                type="submit"
                className="bg-brand-900 hover:bg-black text-white px-6 rounded-r-lg transition-colors flex items-center justify-center"
              >
                <Search className="w-5 h-5" />
              </button>
            </div>
            <div className="flex gap-3 text-xs text-brand-100">
              <Link to="/?q=Áo" className="hover:underline">
                Áo thun nam
              </Link>
              <Link to="/?q=iPhone" className="hover:underline">
                iPhone
              </Link>
              <Link to="/?q=Giày" className="hover:underline">
                Giày thể thao
              </Link>
              <Link to="/?q=Tai nghe" className="hover:underline">
                Tai nghe
              </Link>
            </div>
          </form>

          <div className="ml-auto flex items-center gap-6 shrink-0">
            <Link
              to="/cart"
              className="relative group p-2 hover:text-brand-200 transition-colors"
            >
              <ShoppingCart className="w-7 h-7" />
              {cart?.count > 0 && (
                <span className="absolute top-0 right-0 bg-white text-brand-600 text-xs font-bold px-2 py-0.5 rounded-full border border-brand-600">
                  {cart.count}
                </span>
              )}
            </Link>
            {!user && (
              <div className="flex items-center gap-3">
                <Link
                  to="/login"
                  className="text-sm font-bold hover:text-brand-200"
                >
                  {t.login}
                </Link>
                <span className="opacity-40">|</span>
                <Link
                  to="/register"
                  className="text-sm font-bold hover:text-brand-200"
                >
                  {t.register}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6">
        <Outlet />
      </main>

      <ChatWidget />

      <footer className="bg-white border-t border-gray-200 py-8 text-xs text-gray-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="font-semibold text-gray-700">{t.footerTitle}</div>
          <div className="flex gap-6">
            <Link to="/privacy" className="hover:text-brand-600">
              {t.privacy}
            </Link>
            <Link to="/support" className="hover:text-brand-600">
              {t.helpCenter}
            </Link>
            <Link to={sellerLink} className="hover:text-brand-600">
              {t.sellOnNexus}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}