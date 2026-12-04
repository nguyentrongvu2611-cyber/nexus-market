import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Building2,
  Clock,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { sellerApi } from '../../api/seller';
import client from '../../api/client';
import { authApi } from '../../api/auth';
import { useToast } from '../../context/ToastContext';
import { Button } from '../../components/ui/Button';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { formatDate, formatVND } from '../../utils/format';

const ENTRY_TYPE_LABELS = {
  DELIVERED_TO_PENDING: {
    label: 'Giao hàng → Ghi Sổ tạm (7 ngày)',
    badge: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  SUB_ORDER_COMPLETED: {
    label: 'Hoàn tất đơn hàng',
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  SETTLEMENT_RELEASED: {
    label: 'Đối soát → Kết chuyển Sổ chính',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  COMPLETED_REFUND: {
    label: 'Hoàn tiền trả hàng / khiếu nại',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  ORDER_CANCELLED_REFUND: {
    label: 'Hoàn tiền hủy đơn',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  DISPUTE_SHARE: {
    label: 'Chia sẻ rủi ro tranh chấp 50/50',
    badge: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  PAYOUT_REQUESTED: {
    label: 'Tạo lệnh rút tiền',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  PAYOUT_PAID: {
    label: 'Giải ngân rút tiền về ngân hàng',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  PAYOUT_REJECTED: {
    label: 'Hoàn lại tiền rút bị từ chối',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

// Hàm tính lũy kế số dư sau từng biến động từ mới nhất -> cũ nhất
function attachRunningBalance(rows, currentBalance) {
  let running = Number(currentBalance || 0);
  return rows.map((row) => {
    const balAfter =
      row.balance_after !== undefined && row.balance_after !== null
        ? Number(row.balance_after)
        : running;
    running = balAfter - Number(row.amount || 0);
    return { ...row, computed_balance_after: balAfter };
  });
}

export default function SellerFinancePage() {
  const [balance, setBalance] = useState({});
  const [payouts, setPayouts] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ledgerTab, setLedgerTab] = useState('SHOP_AVAILABLE');

  const [amount, setAmount] = useState('');
  const [selectedBankIdx, setSelectedBankIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [settling, setSettling] = useState(false);

  // Modal cấu hình nhanh tài khoản ngân hàng nhận tiền của Shop
  const [bankModal, setBankModal] = useState(false);
  const [savingBank, setSavingBank] = useState(false);
  const [bankForm, setBankForm] = useState({
    bank_name: 'Vietcombank',
    account_number: '',
    account_holder: '',
    branch: '',
  });

  const toast = useToast();

  const loadData = () => {
    setLoading(true);
    Promise.all([
      sellerApi.getFinance(),
      sellerApi.getLedgers({ limit: 100 }),
      authApi.getProfile(),
    ])
      .then(([finRes, ledRes, profRes]) => {
        setBalance(finRes.data?.balance || {});
        setPayouts(finRes.data?.payouts || []);
        setLedgers(ledRes.data || []);
        setBanks(profRes.data?.bank_accounts || []);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSettleNow = async () => {
    setSettling(true);
    try {
      const res = await client.post('/seller/finance/settle-now');
      toast.success(
        res.data?.message || 'Đã kết chuyển Sổ tạm sang Sổ chính thành công!'
      );
      loadData();
    } catch (err) {
      toast.error(err.message || 'Không thể đối soát lúc này.');
    } finally {
      setSettling(false);
    }
  };

  const handleAddBank = async (e) => {
    e.preventDefault();
    const cleanNumber = bankForm.account_number.replace(/\s+/g, '');
    if (!/^\d{6,20}$/.test(cleanNumber)) {
      toast.error('Số tài khoản phải gồm từ 6 đến 20 chữ số.');
      return;
    }
    if (!bankForm.account_holder.trim()) {
      toast.error('Vui lòng nhập tên chủ tài khoản.');
      return;
    }

    setSavingBank(true);
    try {
      const nextBanks = [
        ...banks,
        {
          id: Date.now(),
          bank_name: bankForm.bank_name.trim(),
          account_number: cleanNumber,
          account_holder: bankForm.account_holder.trim().toUpperCase(),
          branch: bankForm.branch.trim(),
          is_default: banks.length === 0,
        },
      ];
      await authApi.updateProfile({ bank_accounts: nextBanks });
      toast.success('Đã lưu cấu hình tài khoản ngân hàng nhận tiền!');
      setBankModal(false);
      setBankForm({
        bank_name: 'Vietcombank',
        account_number: '',
        account_holder: '',
        branch: '',
      });
      setSelectedBankIdx(nextBanks.length - 1);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Không thể lưu tài khoản ngân hàng.');
    } finally {
      setSavingBank(false);
    }
  };

  const handlePayout = async (e) => {
    e.preventDefault();
    const numAmount = Number(amount);
    const available = Number(balance.available_amount || 0);

    if (!numAmount || numAmount < 10000) {
      toast.error('Số tiền rút tối thiểu là 10.000 đ.');
      return;
    }
    if (numAmount > available) {
      toast.error('Số tiền rút vượt quá Số dư khả dụng ở Sổ chính.');
      return;
    }
    if (banks.length === 0) {
      toast.error('Vui lòng cấu hình tài khoản ngân hàng nhận tiền trước.');
      setBankModal(true);
      return;
    }

    setSubmitting(true);
    try {
      await sellerApi.requestPayout({
        amount: numAmount,
        bank_account: banks[selectedBankIdx],
      });
      toast.success('Đã gửi lệnh rút tiền! Vui lòng chờ Admin giải ngân.');
      setAmount('');
      loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const mainLedgers = useMemo(() => {
    const filtered = ledgers.filter((l) => l.account_type === 'SHOP_AVAILABLE');
    return attachRunningBalance(filtered, balance.available_amount);
  }, [ledgers, balance.available_amount]);

  const pendingLedgers = useMemo(() => {
    const filtered = ledgers.filter((l) => l.account_type === 'SHOP_PENDING');
    return attachRunningBalance(filtered, balance.pending_amount);
  }, [ledgers, balance.pending_amount]);

  const activeLedgers =
    ledgerTab === 'SHOP_AVAILABLE' ? mainLedgers : pendingLedgers;

  if (loading) return <Spinner label="Đang tải dữ liệu tài chính & sổ cái..." />;

  return (
    <div className="space-y-6">
      {/* Header + Nút đối soát nhanh & Cấu hình ngân hàng */}
      <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Tài chính Gian hàng & Sổ cái
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Doanh thu sau khi giao thành công được giữ ở <b>Sổ tạm 7 ngày</b> để bảo vệ quyền khiếu nại, sau đó tự động cộng vào <b>Sổ chính</b> để rút.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setBankModal(true)}
          >
            <Building2 className="w-4 h-4 mr-1.5" /> Cấu hình TK Ngân hàng ({banks.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            isLoading={settling}
            onClick={handleSettleNow}
          >
            <RefreshCw className="w-4 h-4 mr-1.5" /> Đối soát & Kết chuyển Sổ chính ngay
          </Button>
        </div>
      </div>

      {/* 3 thẻ số dư */}
      <div className="grid md:grid-cols-3 gap-6">
        <div className="bg-gradient-to-br from-emerald-500 to-teal-600 rounded-2xl p-6 text-white shadow-lg">
          <div className="text-emerald-100 text-sm flex items-center gap-2">
            <Wallet className="w-4 h-4" /> Sổ chính — Số dư khả dụng (Có thể rút)
          </div>
          <div className="text-3xl font-extrabold mt-2">
            {formatVND(balance.available_amount || 0)}
          </div>
          <div className="text-xs text-emerald-100/90 mt-1.5 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" /> Đã hết hạn khiếu nại 7 ngày
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-amber-200/70 shadow-sm">
          <div className="text-amber-700 font-medium text-sm flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-500" /> Sổ tạm — Tiền chờ đối soát (7 ngày)
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2">
            {formatVND(balance.pending_amount || 0)}
          </div>
          <div className="text-xs text-slate-400 mt-1.5 flex items-center gap-1">
            <Info className="w-3.5 h-3.5 shrink-0" /> Tự động chuyển sang Sổ chính sau 7 ngày giao hàng
          </div>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="text-slate-500 text-sm flex items-center gap-2">
            <ArrowUpRight className="w-4 h-4 text-indigo-500" /> Tổng doanh thu
            tích lũy
          </div>
          <div className="text-2xl font-bold text-indigo-600 mt-2">
            {formatVND(balance.lifetime_earned_amount || 0)}
          </div>
          <div className="text-xs text-slate-400 mt-1.5">
            Đã rút thành công: {formatVND(balance.lifetime_paid_out_amount || 0)}
          </div>
        </div>
      </div>

      {/* Form tạo lệnh rút tiền */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="font-bold text-slate-900">Tạo yêu cầu Rút tiền từ Sổ chính</h2>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setBankModal(true)}
              className="text-xs font-semibold text-indigo-600 hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm tài khoản ngân hàng
            </button>
            {Number(balance.available_amount || 0) > 0 && (
              <button
                type="button"
                onClick={() => setAmount(String(balance.available_amount))}
                className="text-xs font-semibold text-emerald-600 hover:underline"
              >
                Rút tối đa ({formatVND(balance.available_amount)})
              </button>
            )}
          </div>
        </div>

        <form onSubmit={handlePayout} className="grid sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="label">Số tiền muốn rút (VNĐ)</label>
            <input
              type="number"
              required
              min={10000}
              max={balance.available_amount || 0}
              placeholder="VD: 500000"
              className="input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Tài khoản ngân hàng nhận</label>
            <select
              className="input"
              value={selectedBankIdx}
              onChange={(e) => setSelectedBankIdx(Number(e.target.value))}
            >
              {banks.length === 0 ? (
                <option value={0}>Chưa có tài khoản ngân hàng (Bấm + Thêm bên trên)</option>
              ) : (
                banks.map((b, i) => (
                  <option key={i} value={i}>
                    {b.bank_name} - {b.account_number} ({b.account_holder})
                  </option>
                ))
              )}
            </select>
          </div>
          <Button
            type="submit"
            isLoading={submitting}
            disabled={!balance.available_amount || banks.length === 0}
          >
            Gửi lệnh rút tiền
          </Button>
        </form>
      </div>

      {/* Lịch sử rút tiền */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b font-bold text-slate-900">
          Lịch sử Rút tiền (Payouts)
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3">Mã</th>
              <th className="px-4 py-3">Số tiền</th>
              <th className="px-4 py-3">Ngân hàng</th>
              <th className="px-4 py-3">Ngày yêu cầu</th>
              <th className="px-4 py-3">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {payouts.length === 0 ? (
              <tr>
                <td colSpan="5" className="text-center py-8 text-slate-400">
                  Chưa có giao dịch rút tiền nào.
                </td>
              </tr>
            ) : (
              payouts.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono">#{p.id}</td>
                  <td className="px-4 py-3 font-bold text-emerald-600">
                    {formatVND(p.amount)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {p.bank_account_snapshot?.bank_name} —{' '}
                    {p.bank_account_snapshot?.account_number}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDate(p.requested_at)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={p.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Sổ cái kế toán kép tách riêng Sổ chính & Sổ tạm */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <BookOpen className="w-4 h-4 text-indigo-600" /> Sổ cái Biến động Số dư
          </div>

          <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setLedgerTab('SHOP_AVAILABLE')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                ledgerTab === 'SHOP_AVAILABLE'
                  ? 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              Sổ chính ({mainLedgers.length})
            </button>
            <button
              type="button"
              onClick={() => setLedgerTab('SHOP_PENDING')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                ledgerTab === 'SHOP_PENDING'
                  ? 'bg-white text-amber-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Sổ tạm ({pendingLedgers.length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3">Nghiệp vụ</th>
                <th className="px-4 py-3">Biến động</th>
                <th className="px-4 py-3">Số dư sau biến động</th>
                <th className="px-4 py-3">Diễn giải</th>
                <th className="px-4 py-3">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeLedgers.length === 0 ? (
                <tr>
                  <td colSpan="5" className="text-center py-8 text-slate-400">
                    Chưa phát sinh bút toán nào trong{' '}
                    {ledgerTab === 'SHOP_AVAILABLE' ? 'Sổ chính' : 'Sổ tạm'}.
                  </td>
                </tr>
              ) : (
                activeLedgers.map((l) => {
                  const meta = ENTRY_TYPE_LABELS[l.entry_type];
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        {meta ? (
                          <span
                            className={`inline-block px-2 py-0.5 rounded border font-medium ${meta.badge}`}
                          >
                            {meta.label}
                          </span>
                        ) : (
                          <span className="font-mono text-slate-600">
                            {l.entry_type}
                          </span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 font-bold whitespace-nowrap ${
                          l.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {l.amount >= 0
                          ? `+${formatVND(l.amount)}`
                          : formatVND(l.amount)}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                        {formatVND(l.computed_balance_after)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {l.description}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
                        {formatDate(l.created_at)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL CẤU HÌNH TÀI KHOẢN NGÂN HÀNG NHẬN TIỀN */}
      {bankModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAddBank}
            className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600" /> Cấu hình TK Ngân hàng nhận tiền
              </h3>
              <button
                type="button"
                onClick={() => setBankModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {banks.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-500">
                  Tài khoản đã liên kết ({banks.length}):
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {banks.map((b, idx) => (
                    <div
                      key={idx}
                      className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex justify-between"
                    >
                      <span className="font-semibold text-slate-800">
                        {b.bank_name} — {b.account_number}
                      </span>
                      <span className="text-slate-500">{b.account_holder}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="label">Ngân hàng *</label>
              <select
                className="input"
                value={bankForm.bank_name}
                onChange={(e) =>
                  setBankForm((prev) => ({ ...prev, bank_name: e.target.value }))
                }
              >
                <option value="Vietcombank">Vietcombank (VCB)</option>
                <option value="Techcombank">Techcombank (TCB)</option>
                <option value="MB Bank">MB Bank (Quân Đội)</option>
                <option value="ACB">ACB (Á Châu)</option>
                <option value="BIDV">BIDV</option>
                <option value="VietinBank">VietinBank</option>
                <option value="TPBank">TPBank</option>
                <option value="VPBank">VPBank</option>
              </select>
            </div>

            <div>
              <label className="label">Số tài khoản *</label>
              <input
                type="text"
                required
                className="input font-mono"
                placeholder="VD: 1029384756"
                value={bankForm.account_number}
                onChange={(e) =>
                  setBankForm((prev) => ({
                    ...prev,
                    account_number: e.target.value,
                  }))
                }
              />
            </div>

            <div>
              <label className="label">Tên chủ tài khoản (Không dấu) *</label>
              <input
                type="text"
                required
                className="input uppercase"
                placeholder="VD: NGUYEN TRONG VU"
                value={bankForm.account_holder}
                onChange={(e) =>
                  setBankForm((prev) => ({
                    ...prev,
                    account_holder: e.target.value,
                  }))
                }
              />
            </div>

            <div>
              <label className="label">Chi nhánh (Tùy chọn)</label>
              <input
                type="text"
                className="input"
                placeholder="VD: CN TP. Hồ Chí Minh"
                value={bankForm.branch}
                onChange={(e) =>
                  setBankForm((prev) => ({ ...prev, branch: e.target.value }))
                }
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBankModal(false)}
              >
                Đóng
              </Button>
              <Button type="submit" isLoading={savingBank}>
                Lưu tài khoản
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}