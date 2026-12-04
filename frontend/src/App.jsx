import { Route, Routes, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { useEffect } from 'react';
import { applyPageLanguage } from './utils/autoTranslate';

// Layouts
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';

// Customer Pages
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ProductDetailPage from './pages/ProductDetailPage';
import CartPage from './pages/CartPage';
import CheckoutPage from './pages/CheckoutPage';
import CustomerOrdersPage from './pages/CustomerOrdersPage';
import OrderDetailPage from './pages/OrderDetailPage';
import SupportPage from './pages/SupportPage';
import PrivacyPage from './pages/PrivacyPage';

// Profile Pages
import ProfileLayout from './pages/profile/ProfileLayout';
import ProfileInfoPage from './pages/profile/ProfileInfoPage';
import RegisterShopPage from './pages/profile/RegisterShopPage';
import BankPage from './pages/profile/BankPage';
import AddressPage from './pages/profile/AddressPage';
import ChangePasswordPage from './pages/profile/ChangePasswordPage';
import VoucherPage from './pages/profile/VoucherPage';
import CoinsPage from './pages/profile/CoinsPage';
import DeleteAccountPage from './pages/profile/DeleteAccountPage';
import WalletPage from './pages/profile/WalletPage';

// Seller Pages
import SellerLayout from './pages/seller/SellerLayout';
import SellerDashboard from './pages/seller/SellerDashboard';
import SellerOrdersPage from './pages/seller/SellerOrdersPage';
import SellerProductsPage from './pages/seller/SellerProductsPage';
import CreateProductPage from './pages/seller/CreateProductPage';
import SellerProfilePage from './pages/seller/SellerProfilePage';
import SellerFinancePage from './pages/seller/SellerFinancePage';
import SellerMarketingPage from './pages/seller/SellerMarketingPage';
import SellerDisputesPage from './pages/seller/SellerDisputesPage';
import SellerSettingsPage from './pages/seller/SellerSettingsPage';
import ShopDetailPage from './pages/ShopDetailPage';

// Admin Pages
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminShopsPage from './pages/admin/AdminShopsPage';
import AdminApprovedShopsPage from './pages/admin/AdminApprovedShopsPage';
import AdminProductsPage from './pages/admin/AdminProductsPage';
import AdminVouchersPage from './pages/admin/AdminVouchersPage';
import AdminCommissionsPage from './pages/admin/AdminCommissionsPage';
import AdminAccountsPage from './pages/admin/AdminAccountsPage';
import AdminSubOrdersPage from './pages/admin/AdminSubOrdersPage';
import AdminDisputesPage from './pages/admin/AdminDisputesPage';
import AdminPayoutsPage from './pages/admin/AdminPayoutsPage';



function PreventAdmin({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-gray-50" />;
  if (user?.roles?.includes('ADMIN')) return <Navigate to="/admin" replace />;
  return children;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen bg-gray-50" />;
  if (user) {
    if (user.roles?.includes('ADMIN')) return <Navigate to="/admin" replace />;
    if (user.roles?.includes('SELLER')) return <Navigate to="/seller" replace />;
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  useEffect(() => {
    let timer = null;
    const syncLang = () => {
      const savedLang = localStorage.getItem('nexus_lang') || 'Tiếng Việt';
      if (savedLang === 'Tiếng Việt') {
        applyPageLanguage('Tiếng Việt');
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => applyPageLanguage(savedLang), 50);
    };

    syncLang();
    const observer = new MutationObserver(() => {
      const savedLang = localStorage.getItem('nexus_lang') || 'Tiếng Việt';
      if (savedLang !== 'Tiếng Việt') syncLang();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('storage', syncLang);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('storage', syncLang);
    };
  }, []);
  return (
    <Routes>
      {/* AUTH */}
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />

      {/* CUSTOMER */}
      <Route
        element={
          <PreventAdmin>
            <Layout />
          </PreventAdmin>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="/products/:id" element={<ProductDetailPage />} />
        <Route path="/shops/:id" element={<ShopDetailPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />

        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<CustomerOrdersPage />} />
          <Route path="/orders/:id" element={<OrderDetailPage />} />
          <Route path="/profile" element={<ProfileLayout />}>
            <Route index element={<ProfileInfoPage />} />
            <Route path="bank" element={<BankPage />} />
            <Route path="wallet" element={<WalletPage />} />
            <Route path="addresses" element={<AddressPage />} />
            <Route path="password" element={<ChangePasswordPage />} />
            <Route path="vouchers" element={<VoucherPage />} />
            <Route path="coins" element={<CoinsPage />} />
            <Route path="delete" element={<DeleteAccountPage />} />
            <Route path="register-shop" element={<RegisterShopPage />} />
          </Route>
        </Route>
      </Route>

      {/* SELLER */}
      <Route element={<ProtectedRoute roles={['SELLER']} />}>
        <Route path="/seller" element={<SellerLayout />}>
          <Route index element={<SellerDashboard />} />
          <Route path="orders" element={<SellerOrdersPage />} />
          <Route path="products" element={<SellerProductsPage />} />
          <Route path="products/create" element={<CreateProductPage />} />
          <Route path="products/:id/edit" element={<CreateProductPage />} />
          <Route path="profile" element={<SellerProfilePage />} />
          <Route path="finance" element={<SellerFinancePage />} />
          <Route path="marketing" element={<SellerMarketingPage />} />
          <Route path="disputes" element={<SellerDisputesPage />} />
          <Route path="settings" element={<SellerSettingsPage />} />
        </Route>
      </Route>

      {/* ADMIN */}
      <Route element={<ProtectedRoute roles={['ADMIN']} />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="shops" element={<AdminShopsPage />} />
          <Route path="approved-shops" element={<AdminApprovedShopsPage />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="vouchers" element={<AdminVouchersPage />} />
          <Route path="commissions" element={<AdminCommissionsPage />} />
          <Route path="accounts" element={<AdminAccountsPage />} />
          <Route path="disputes" element={<AdminDisputesPage />} />
          <Route path="payouts" element={<AdminPayoutsPage />} />
          <Route path="sub-orders" element={<AdminSubOrdersPage />} />
        </Route>
      </Route>

      <Route
        path="*"
        element={
          <div className="text-center py-20 text-gray-500">
            404 - Trang không tồn tại
          </div>
        }
      />
    </Routes>
  );
}