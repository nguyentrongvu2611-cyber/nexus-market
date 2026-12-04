import { useEffect, useState } from 'react';
import { Coins } from 'lucide-react';
import { authApi } from '../../api/auth';
import Spinner from '../../components/Spinner';

export default function CoinsPage() {
  const [xu, setXu] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authApi
      .getProfile()
      .then((res) => setXu(res.data?.nexus_xu ?? 0))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner />;

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm border border-gray-100 space-y-6">
      <div className="border-b border-gray-100 pb-4">
        <h1 className="text-xl font-bold text-gray-900">Nexus Xu</h1>
        <p className="text-sm text-gray-500 mt-1">
          Tích lũy điểm thưởng khi mua sắm và đánh giá đơn hàng hoàn tất.
        </p>
      </div>

      <div className="bg-gradient-to-r from-amber-500 to-orange-500 rounded-2xl p-6 text-white flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center">
          <Coins className="w-8 h-8" />
        </div>
        <div>
          <div className="text-sm opacity-90">Số dư Nexus Xu hiện tại</div>
          <div className="text-3xl font-extrabold mt-0.5">
            {xu.toLocaleString('vi-VN')} Xu
          </div>
        </div>
      </div>
    </div>
  );
}