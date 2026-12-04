import { useState } from 'react';
import { authApi } from '../../api/auth';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';

export default function ChangePasswordPage() {
  const toast = useToast();
  const [form, setForm] = useState({
    old_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.new_password.length < 6) {
      toast.error('Mật khẩu mới phải có ít nhất 6 ký tự.');
      return;
    }
    if (form.new_password !== form.confirm_password) {
      toast.error('Mật khẩu xác nhận không khớp.');
      return;
    }

    setLoading(true);
    try {
      await authApi.changePassword({
        old_password: form.old_password,
        new_password: form.new_password,
      });
      toast.success('Đổi mật khẩu thành công!');
      setForm({ old_password: '', new_password: '', confirm_password: '' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
      <div className="border-b border-gray-100 pb-4 mb-6">
        <h1 className="text-xl font-bold text-gray-900">Đổi mật khẩu</h1>
        <p className="text-sm text-gray-500 mt-1">
          Để bảo mật tài khoản, vui lòng không chia sẻ mật khẩu cho người khác.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="max-w-md space-y-4">
        <div>
          <label className="label">Mật khẩu hiện tại</label>
          <input
            type="password"
            required
            className="input"
            value={form.old_password}
            onChange={(e) =>
              setForm({ ...form, old_password: e.target.value })
            }
          />
        </div>
        <div>
          <label className="label">Mật khẩu mới</label>
          <input
            type="password"
            required
            className="input"
            value={form.new_password}
            onChange={(e) =>
              setForm({ ...form, new_password: e.target.value })
            }
          />
        </div>
        <div>
          <label className="label">Xác nhận mật khẩu mới</label>
          <input
            type="password"
            required
            className="input"
            value={form.confirm_password}
            onChange={(e) =>
              setForm({ ...form, confirm_password: e.target.value })
            }
          />
        </div>
        <Button type="submit" isLoading={loading}>
          Cập nhật mật khẩu
        </Button>
      </form>
    </div>
  );
}