import { useEffect, useState } from 'react';
import { authApi } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import AvatarUpload from '../../components/AvatarUpload';
import Spinner from '../../components/Spinner';
import { Button } from '../../components/ui/Button';

export default function ProfileInfoPage() {
  const { reload } = useAuth();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState({
    username: '',
    email: '',
    full_name: '',
    phone: '',
    gender: 'MALE',
    dob: '',
    avatar_url: '',
  });

  useEffect(() => {
    setLoading(true);
    authApi
      .getProfile()
      .then((res) => {
        const d = res.data || {};
        setProfile({
          username: d.username || '',
          email: d.email || '',
          full_name: d.full_name || '',
          phone: d.phone || '',
          gender: d.gender || 'MALE',
          dob: d.dob || '',
          avatar_url: d.avatar_url || '',
        });
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await authApi.updateProfile({
        full_name: profile.full_name,
        phone: profile.phone,
        gender: profile.gender,
        dob: profile.dob,
        avatar_url: profile.avatar_url,
      });
      await reload();
      toast.success('Đã lưu thông tin hồ sơ thành công!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100">
      <div className="border-b border-gray-100 pb-4 mb-6">
        <h1 className="text-xl font-bold text-gray-900">Hồ sơ của tôi</h1>
        <p className="text-sm text-gray-500 mt-1">
          Quản lý thông tin hồ sơ để bảo mật tài khoản
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid md:grid-cols-12 gap-8">
        <div className="md:col-span-8 space-y-4">
          <div>
            <label className="label">Tên đăng nhập</label>
            <input
              disabled
              value={profile.username}
              className="input bg-gray-100 text-gray-500 cursor-not-allowed"
            />
          </div>

          <div>
            <label className="label">Email</label>
            <input
              disabled
              value={profile.email}
              className="input bg-gray-100 text-gray-500 cursor-not-allowed"
            />
          </div>

          <div>
            <label className="label">Họ và tên</label>
            <input
              required
              value={profile.full_name}
              onChange={(e) =>
                setProfile({ ...profile, full_name: e.target.value })
              }
              className="input"
            />
          </div>

          <div>
            <label className="label">Số điện thoại</label>
            <input
              value={profile.phone}
              onChange={(e) =>
                setProfile({ ...profile, phone: e.target.value })
              }
              placeholder="VD: 0901234567"
              className="input"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Giới tính</label>
              <select
                value={profile.gender}
                onChange={(e) =>
                  setProfile({ ...profile, gender: e.target.value })
                }
                className="input"
              >
                <option value="MALE">Nam</option>
                <option value="FEMALE">Nữ</option>
                <option value="OTHER">Khác</option>
              </select>
            </div>
            <div>
              <label className="label">Ngày sinh</label>
              <input
                type="date"
                value={profile.dob}
                onChange={(e) =>
                  setProfile({ ...profile, dob: e.target.value })
                }
                className="input"
              />
            </div>
          </div>

          <div className="pt-2">
            <Button type="submit" isLoading={saving}>
              Lưu thay đổi
            </Button>
          </div>
        </div>

        <div className="md:col-span-4 flex flex-col items-center justify-center border-t md:border-t-0 md:border-l border-gray-100 pt-6 md:pt-0">
          <AvatarUpload
            currentAvatar={profile.avatar_url}
            name={profile.full_name || profile.username}
            onAvatarChange={(url) =>
              setProfile((prev) => ({ ...prev, avatar_url: url }))
            }
          />
        </div>
      </form>
    </div>
  );
}