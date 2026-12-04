import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import client from '../../api/client';
import { authApi } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Skeleton } from '../../components/Skeleton';
import { Button } from '../../components/ui/Button';
import { formatDate, formatVND } from '../../utils/format';

const QUICK_AMOUNTS = [100000, 200000, 500000, 1000000, 2000000, 5000000];

// Tài khoản nhận nạp tiền của Sàn Nexus Market (VietQR)
const PLATFORM_BANK = {
  bankId: 'VCB',
  bankName: 'Vietcombank - Ngân hàng TMCP Ngoại thương Việt Nam',
  accountNo: '1028271612',
  accountName: 'NEXUS MARKET JSC',
};

export default function WalletPage() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState({
    available_balance: 0,
    total_refunded_amount: 0,
    total_withdrawn_amount: 0,
    transaction_count: 0,
    transactions: [],
  });
  const [banks, setBanks] = useState([]);

  // Modal Nạp tiền
  const [depositModal, setDepositModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState('200000');
  const [depositRef, setDepositRef] = useState('');
  const [depositing, setDepositing] = useState(false);

  // Modal Rút tiền
  const [withdrawModal, setWithdrawModal] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);

  const toast = useToast();

  const formatBankLabel = (b) => {
    const shortBank = (b.bank_name || '').split(' - ')[0];
    return `${shortBank} - ${b.account_number} (${b.account_holder})`;
  };

  const loadWallet = () => {
    setLoading(true);
    Promise.all([
      client.get('/orders/my-wallet'),
      authApi.getProfile().catch(() => ({ data: {} })),
    ])
      .then(([wRes, profRes]) => {
        const wData = wRes.data || {};
        const bList = Array.isArray(profRes.data?.bank_accounts)
          ? profRes.data.bank_accounts
          : [];
        setWallet(wData);
        setBanks(bList);
        if (bList.length > 0) {
          const def = bList.find((b) => b.is_default) || bList[0];
          setSelectedBankId(String(def.id));
        } else {
          setSelectedBankId('');
        }
      })
      .catch((err) => toast.error(err.message || 'Không thể tải dữ liệu ví.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadWallet();
  }, []);

  const openDeposit = () => {
    const code = `NAPVI U${user?.id || '0'} ${Math.floor(1000 + Math.random() * 9000)}`;
    setDepositAmount('200000');
    setDepositRef(code);
    setDepositModal(true);
  };

  const handleDepositSubmit = async (e) => {
    e.preventDefault();
    const amt = Number(depositAmount);
    if (!amt || amt < 10000) {
      toast.error('Số tiền nạp tối thiểu là 10.000đ.');
      return;
    }

    setDepositing(true);
    try {
      const res = await client.post('/orders/my-wallet/deposit', {
        amount: amt,
        ref_code: depositRef,
      });
      toast.success(
        res.data?.message || `Đã nạp ${formatVND(amt)} vào Ví Nexus!`
      );
      setDepositModal(false);
      loadWallet();
    } catch (err) {
      toast.error(err.message || 'Nạp tiền thất bại.');
    } finally {
      setDepositing(false);
    }
  };

  const openWithdraw = () => {
    if ((wallet.available_balance || 0) < 10000) {
      toast.error('Số dư Ví khả dụng phải từ 10.000đ trở lên để rút tiền.');
      return;
    }
    if (banks.length > 0 && !selectedBankId) {
      const def = banks.find((b) => b.is_default) || banks[0];
      setSelectedBankId(String(def.id));
    }
    setWithdrawAmount(String(wallet.available_balance));
    setWithdrawModal(true);
  };

  const handleWithdrawSubmit = async (e) => {
    e.preventDefault();
    const amt = Number(withdrawAmount);
    if (!amt || amt < 10000) {
      toast.error('Vui lòng nhập số tiền rút tối thiểu 10.000đ.');
      return;
    }
    if (amt > wallet.available_balance) {
      toast.error('Số tiền rút vượt quá số dư khả dụng trong Ví.');
      return;
    }

    const chosenBank = banks.find(
      (b) => String(b.id) === String(selectedBankId)
    );
    if (!chosenBank) {
      toast.error('Vui lòng liên kết tài khoản ngân hàng trước khi rút tiền.');
      return;
    }

    setWithdrawing(true);
    try {
      const res = await client.post('/orders/my-wallet/withdraw', {
        amount: amt,
        bank_label: formatBankLabel(chosenBank),
      });
      toast.success(res.data?.message || 'Rút tiền về ngân hàng thành công!');
      setWithdrawModal(false);
      loadWallet();
    } catch (err) {
      toast.error(err.message || 'Rút tiền thất bại.');
    } finally {
      setWithdrawing(false);
    }
  };

  const copyText = (txt, label) => {
    navigator.clipboard?.writeText(txt);
    toast.success(`Đã sao chép ${label}`);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  const validDepositAmt = Math.max(10000, Number(depositAmount) || 0);
  const vietQrUrl = `https://img.vietqr.io/image/${PLATFORM_BANK.bankId}-${PLATFORM_BANK.accountNo}-compact2.png?amount=${validDepositAmt}&addInfo=${encodeURIComponent(depositRef)}&accountName=${encodeURIComponent(PLATFORM_BANK.accountName)}`;

  return (
    <div className="space-y-5">
      {/* Thẻ Tổng quan Số dư Ví Nexus */}
      <div className="bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 rounded-2xl p-6 text-white shadow-lg shadow-emerald-900/10 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-100 text-xs font-bold uppercase tracking-wider">
              <Wallet className="w-4 h-4" /> Số dư Ví Nexus khả dụng
            </div>
            <div className="text-3xl font-extrabold tracking-tight">
              {formatVND(wallet.available_balance || 0)}
            </div>
            <p className="text-xs text-emerald-100/90">
              Dùng thanh toán đơn hàng siêu tốc hoặc rút về tài khoản ngân hàng chính chủ 24/7.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              size="sm"
              onClick={openDeposit}
              className="bg-amber-400 text-slate-950 hover:bg-amber-300 border-0 font-extrabold shadow-sm"
            >
              <Plus className="w-4 h-4 mr-1" /> Nạp tiền vào Ví
            </Button>
            <Button
              size="sm"
              onClick={openWithdraw}
              className="bg-white text-emerald-700 hover:bg-emerald-50 border-0 font-bold shadow-sm"
            >
              <ArrowUpRight className="w-4 h-4 mr-1.5" /> Rút tiền về Ngân hàng
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={loadWallet}
              className="bg-white/10 border-white/30 text-white hover:bg-white/20"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1" /> Làm mới
            </Button>
          </div>
        </div>

        {/* Thống kê phụ */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-4 border-t border-white/15 text-xs">
          <div>
            <div className="text-emerald-100/80">Tổng tiền đã được hoàn</div>
            <div className="font-bold text-base mt-0.5">
              {formatVND(wallet.total_refunded_amount || 0)}
            </div>
          </div>
          <div>
            <div className="text-emerald-100/80">Tổng tiền đã rút về TK</div>
            <div className="font-bold text-base mt-0.5">
              {formatVND(wallet.total_withdrawn_amount || 0)}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 flex items-end sm:justify-end">
            <Link
              to="/profile/bank"
              className="inline-flex items-center gap-1.5 text-white underline font-semibold hover:text-emerald-100"
            >
              <Building2 className="w-3.5 h-3.5" /> Quản lý tài khoản ngân hàng
            </Link>
          </div>
        </div>
      </div>

      {/* Ghi chú cơ chế Ví Nexus */}
      <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-4 flex items-start gap-3 text-xs text-slate-700">
        <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <div className="font-bold text-slate-900">
            Nạp & Hoàn tiền tức thì vào Ví Nexus — Chủ động rút tiền 24/7
          </div>
          <p>
            Bạn có thể nạp tiền trực tiếp vào Ví qua mã <b>VietQR</b> để thanh toán đơn hàng không cần chờ duyệt, hoặc rút toàn bộ số dư khả dụng về{' '}
            <Link to="/profile/bank" className="font-bold text-blue-700 underline">
              Tài khoản Ngân hàng
            </Link>{' '}
            đã liên kết bất cứ lúc nào.
          </p>
        </div>
      </div>

      {/* Bảng lịch sử biến động số dư */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="font-bold text-slate-900 text-base">
            Biến động số dư Ví Nexus
          </h2>
          <span className="text-xs text-slate-400">
            {wallet.transactions?.length || 0} giao dịch
          </span>
        </div>

        {!wallet.transactions || wallet.transactions.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-400">
            Bạn chưa có giao dịch biến động số dư nào.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {wallet.transactions.map((tx) => {
              const isIn = (tx.amount || 0) > 0;
              const isDeposit =
                isIn &&
                (tx.reference_type === 'WALLET_DEPOSIT' ||
                  (tx.description || '').toLowerCase().includes('nạp tiền'));

              return (
                <div
                  key={tx.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isIn
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-rose-50 text-rose-600'
                      }`}
                    >
                      {isIn ? (
                        <ArrowDownLeft className="w-5 h-5" />
                      ) : (
                        <ArrowUpRight className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">
                          {isDeposit
                            ? 'Nạp tiền vào Ví Nexus'
                            : isIn
                            ? `Hoàn tiền đơn ${tx.sub_order_number || ''}`
                            : 'Rút tiền về tài khoản ngân hàng'}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                            isIn
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />{' '}
                          {isIn ? 'Đã cộng vào Ví' : 'Đã chuyển khoản'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 line-clamp-1">
                        {tx.description}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isDeposit ? (
                          <>
                            Kênh nạp: <b>Chuyển khoản VietQR</b>
                          </>
                        ) : isIn ? (
                          <>
                            Gian hàng: <b>{tx.shop_name}</b> · Nguồn gốc:{' '}
                            <b>{tx.payment_method || 'COD'}</b>
                          </>
                        ) : (
                          <>
                            Kênh nhận: <b>Chuyển khoản Ngân hàng</b>
                          </>
                        )}
                        {tx.created_at && ` · ${formatDate(tx.created_at)}`}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 ml-auto">
                    <div className="text-right">
                      <div
                        className={`text-base font-extrabold ${
                          isIn ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {formatVND(Math.abs(tx.amount || 0))}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isIn ? 'Cộng số dư Ví' : 'Trừ số dư Ví'}
                      </div>
                    </div>

                    {tx.order_id && (
                      <Link
                        to={`/orders/${tx.order_id}`}
                        className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-blue-600 hover:border-blue-300 transition"
                        title="Xem đơn hàng gốc"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL NẠP TIỀN VÀO VÍ QUA VIETQR */}
      {depositModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleDepositSubmit}
            className="bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl border border-slate-100 space-y-5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Nạp tiền vào Ví Nexus
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Quét mã VietQR hoặc chọn nhanh mệnh giá muốn nạp
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDepositModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Chọn nhanh mệnh giá */}
            <div className="space-y-2">
              <label className="label">Chọn nhanh số tiền nạp</label>
              <div className="grid grid-cols-3 gap-2">
                {QUICK_AMOUNTS.map((amt) => {
                  const active = Number(depositAmount) === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setDepositAmount(String(amt))}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      {formatVND(amt)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nhập số tiền tùy chỉnh */}
            <div>
              <label className="label">Hoặc nhập số tiền khác (VNĐ) *</label>
              <input
                type="number"
                min={10000}
                max={100000000}
                step={1000}
                required
                className="input font-extrabold text-base text-slate-900"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
              />
            </div>

            {/* Khung mã QR chuyển khoản VietQR */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid sm:grid-cols-2 gap-4 items-center">
              <div className="bg-white p-2.5 rounded-2xl border border-slate-200/70 flex items-center justify-center">
                <img
                  src={vietQrUrl}
                  alt="Mã QR nạp tiền Ví Nexus"
                  className="w-40 h-40 object-contain"
                />
              </div>

              <div className="space-y-2 text-xs">
                <div className="font-bold text-slate-900">
                  Thông tin chuyển khoản
                </div>
                <div>
                  <span className="text-slate-400 block">Ngân hàng:</span>
                  <span className="font-semibold text-slate-800">
                    Vietcombank (VCB)
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Số tài khoản:</span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(PLATFORM_BANK.accountNo, 'số tài khoản')
                    }
                    className="font-mono font-bold text-slate-900 inline-flex items-center gap-1 hover:text-indigo-600"
                  >
                    {PLATFORM_BANK.accountNo} <Copy className="w-3 h-3" />
                  </button>
                </div>
                <div>
                  <span className="text-slate-400 block">Nội dung CK:</span>
                  <button
                    type="button"
                    onClick={() => copyText(depositRef, 'nội dung chuyển khoản')}
                    className="font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded inline-flex items-center gap-1"
                  >
                    {depositRef} <Copy className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDepositModal(false)}
              >
                Hủy
              </Button>
              <Button type="submit" isLoading={depositing}>
                <CheckCircle2 className="w-4 h-4 mr-1.5" /> Xác nhận đã chuyển khoản
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL RÚT TIỀN VỀ NGÂN HÀNG */}
      {withdrawModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleWithdrawSubmit}
            className="bg-white rounded-3xl w-full max-w-md p-6 shadow-2xl border border-slate-100 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <ArrowUpRight className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    Rút tiền về Ngân hàng
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Chuyển khoản trực tiếp từ Ví Nexus
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWithdrawModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200/80 flex justify-between items-center">
              <span className="text-xs font-semibold text-emerald-800">
                Số dư khả dụng hiện tại
              </span>
              <span className="font-extrabold text-emerald-700 text-lg">
                {formatVND(wallet.available_balance || 0)}
              </span>
            </div>

            <div>
              <label className="label">Số tiền muốn rút (VNĐ) *</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={10000}
                  max={wallet.available_balance}
                  required
                  className="input flex-1 font-extrabold text-base text-slate-900"
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setWithdrawAmount(String(wallet.available_balance))
                  }
                >
                  Rút tất cả
                </Button>
              </div>
              {Number(withdrawAmount) > 0 && (
                <div className="text-[11px] text-slate-500 mt-1">
                  Số tiền thực nhận:{' '}
                  <b className="text-emerald-700">
                    {formatVND(Number(withdrawAmount))}
                  </b>{' '}
                  (Miễn phí rút tiền)
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="label mb-0">
                  Tài khoản Ngân hàng nhận tiền *
                </label>
                <Link
                  to="/profile/bank"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm / Quản lý
                </Link>
              </div>

              {banks.length > 0 ? (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                  {banks.map((b) => {
                    const isSelected = String(b.id) === String(selectedBankId);
                    const shortBank = (b.bank_name || '').split(' - ')[0];
                    return (
                      <div
                        key={b.id}
                        onClick={() => setSelectedBankId(String(b.id))}
                        className={`p-3.5 rounded-2xl border-2 cursor-pointer transition flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/40 shadow-sm'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-indigo-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            <Building2 className="w-5 h-5" />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-slate-900 truncate">
                                {shortBank}
                              </span>
                              {b.is_default && (
                                <span className="text-[10px] font-bold bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full shrink-0">
                                  Mặc định
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-mono font-bold text-slate-700 mt-0.5">
                              {b.account_number}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {b.account_holder}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300'
                          }`}
                        >
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1.5">
                  <div className="font-bold">
                    Bạn chưa liên kết tài khoản ngân hàng chính chủ.
                  </div>
                  <div>
                    Vui lòng{' '}
                    <Link
                      to="/profile/bank"
                      className="text-indigo-700 font-bold underline"
                    >
                      thêm tài khoản ngân hàng tại đây
                    </Link>{' '}
                    trước khi thực hiện lệnh rút tiền.
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWithdrawModal(false)}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                isLoading={withdrawing}
                disabled={banks.length === 0 || withdrawing}
              >
                Xác nhận Rút tiền
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}