import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { authApi } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';

export default function DeleteAccountPage() {
  const { logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  const handleDeactivate = async () => {
    if (
      !window.confirm(
        'Bạn chắc chắn muốn vô hiệu hóa tài khoản này? Bạn sẽ bị đăng xuất ngay lập tức.'
      )
    )
      return;
    setLoading(true);
    try {
      await authApi.deleteAccount();
      toast.success('Tài khoản đã được vô hiệu hóa.');
      logout();
      navigate('/');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 space-y-6">
      <div className="border-b border-gray-100 pb-4">
        <h1 className="text-xl font-bold text-red-600">Yêu cầu Xóa tài khoản</h1>
      </div>

      <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-800">
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold">Lưu ý quan trọng trước khi thực hiện:</div>
          <ul className="list-disc pl-5 text-xs space-y-1">
            <li>
              Tài khoản sẽ bị vô hiệu hóa (`is_active = false`) và không thể
              đăng nhập lại.
            </li>
            <li>
              Các đơn hàng đang giao dịch và lịch sử kế toán vẫn được lưu trữ
              theo quy định đối soát.
            </li>
          </ul>
        </div>
      </div>

      <Button variant="danger" isLoading={loading} onClick={handleDeactivate}>
        Xác nhận vô hiệu hóa tài khoản
      </Button>
    </div>
  );
}