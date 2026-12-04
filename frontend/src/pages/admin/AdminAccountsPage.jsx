import { useEffect, useState } from 'react';
import { Crown, Store, User } from 'lucide-react';
import { adminApi } from '../../api/admin';
import { useToast } from '../../context/ToastContext';
import { Skeleton } from '../../components/Skeleton';

export default function AdminAccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const toast = useToast();

  const loadData = () => {
    setLoading(true);
    adminApi
      .getAccounts()
      .then((res) => setAccounts(res.data || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleRole = async (userId, roleCode, hasRole) => {
    if (
      !window.confirm(
        `Bạn có chắc muốn ${hasRole ? 'thu hồi' : 'cấp'} quyền ${roleCode} cho tài khoản này?`
      )
    )
      return;
    try {
      await adminApi.updateRole(userId, roleCode, hasRole ? 'revoke' : 'grant');
      toast.success(`${hasRole ? 'Đã thu hồi' : 'Đã cấp'} quyền ${roleCode}`);
      loadData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const RoleBadge = ({ code, isActive, onClick }) => {
    const configs = {
      ADMIN: { icon: Crown, color: 'bg-red-100 text-red-700 border-red-200' },
      SELLER: {
        icon: Store,
        color: 'bg-amber-100 text-amber-700 border-amber-200',
      },
      CUSTOMER: {
        icon: User,
        color: 'bg-blue-100 text-blue-700 border-blue-200',
      },
    };
    const Icon = configs[code]?.icon || User;

    return (
      <button
        onClick={onClick}
        className={`flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all ${
          isActive
            ? configs[code]?.color
            : 'bg-gray-50 text-gray-400 border-gray-200 opacity-50 hover:opacity-100'
        }`}
      >
        <Icon className="w-3 h-3" />
        {code}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          Quản lý Tài khoản & Phân quyền
        </h1>
        <p className="text-slate-500 mt-1 text-sm">
          Phân cấp quyền: <b>ADMIN &gt; SELLER &gt; CUSTOMER</b> (Bấm vào huy
          hiệu để cấp/thu hồi).
        </p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase font-semibold">
            <tr>
              <th className="px-4 py-3.5 w-16 text-center">ID</th>
              <th className="px-4 py-3.5">Tài khoản</th>
              <th className="px-4 py-3.5">Liên hệ</th>
              <th className="px-4 py-3.5">Trạng thái</th>
              <th className="px-4 py-3.5">Phân quyền</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan="5" className="p-4">
                  <Skeleton className="h-20" />
                </td>
              </tr>
            ) : (
              accounts.map((acc) => {
                const userRoles = acc?.roles || [];
                return (
                  <tr key={acc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3.5 text-center font-mono text-slate-400">
                      #{acc.id}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900">
                        {acc.username || '—'}
                      </div>
                      <div className="text-slate-500 text-xs">
                        {acc.full_name}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="text-slate-800">{acc.email}</div>
                      <div className="text-slate-500 text-xs">
                        {acc.phone || 'Chưa có SĐT'}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      {acc.is_active ? (
                        <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-semibold">
                          Hoạt động
                        </span>
                      ) : (
                        <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-semibold">
                          Đã khóa
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex gap-2">
                        {['ADMIN', 'SELLER', 'CUSTOMER'].map((role) => {
                          const hasRole = userRoles.includes(role);
                          return (
                            <RoleBadge
                              key={role}
                              code={role}
                              isActive={hasRole}
                              onClick={() =>
                                handleToggleRole(acc.id, role, hasRole)
                              }
                            />
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}