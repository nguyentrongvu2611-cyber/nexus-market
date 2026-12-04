import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Button';

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isLockedError, setIsLockedError] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLockedError(false);

    if (!identifier.trim() || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setLoading(true);
    try {
      const user = await login(identifier.trim(), password);
      toast.success('Đăng nhập thành công!');

      const redirect =
        location.state?.from?.pathname ||
        (user.roles?.includes('ADMIN')
          ? '/admin'
          : user.roles?.includes('SELLER')
          ? '/seller'
          : '/');
      navigate(redirect, { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Tên đăng nhập hoặc mật khẩu không chính xác.');
      if (err.code === 'ACCOUNT_LOCKED_TEMP' || err.status === 429) {
        setIsLockedError(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const forgotState = identifier.includes('@')
    ? { email: identifier.trim().toLowerCase() }
    : undefined;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-2xl font-bold text-brand-600"
        >
          <Store className="w-8 h-8" />
          <span>NexusMarket</span>
        </Link>
        <h2 className="mt-4 text-2xl font-bold text-gray-900">
          Đăng nhập tài khoản
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Nhập tên đăng nhập hoặc email để tiếp tục mua sắm
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 shadow-sm border border-gray-200 rounded-2xl sm:px-8">
          {errorMsg && (
            <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 space-y-1">
              <div>{errorMsg}</div>
              {isLockedError && (
                <div>
                  <Link
                    to="/forgot-password"
                    state={forgotState}
                    className="font-semibold underline text-red-800 hover:text-red-950"
                  >
                    Đặt lại mật khẩu ngay để mở khóa tài khoản →
                  </Link>
                </div>
              )}
            </div>
          )}

          <form noValidate onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="label">Tên đăng nhập hoặc Email</label>
              <input
                type="text"
                autoComplete="username"
                className="input"
                placeholder="VD: nguyentrongvu hoặc email@gmail.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="label mb-0">Mật khẩu</label>
                <Link
                  to="/forgot-password"
                  state={forgotState}
                  className="text-xs font-medium text-brand-600 hover:underline"
                >
                  Quên mật khẩu?
                </Link>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input pr-10"
                  placeholder="Nhập mật khẩu"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full mt-2"
              isLoading={loading}
            >
              Đăng nhập
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-gray-100 text-center text-sm text-gray-600">
            Bạn mới biết đến NexusMarket?{' '}
            <Link
              to="/register"
              className="font-semibold text-brand-600 hover:underline"
            >
              Đăng ký ngay
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}