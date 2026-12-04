import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Spinner from './Spinner';

export default function ProtectedRoute({ roles = [] }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner label="Đang kiểm tra phiên đăng nhập…" />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;

  if (roles.length > 0 && !roles.some((r) => user.roles?.includes(r))) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-8 card text-center">
        <div className="text-4xl mb-3">🚫</div>
        <h1 className="text-lg font-semibold text-gray-800">
          Không có quyền truy cập
        </h1>
        <p className="text-sm text-gray-600 mt-2">
          Trang này yêu cầu quyền: {roles.join(', ')}.
        </p>
      </div>
    );
  }
  return <Outlet />;
}