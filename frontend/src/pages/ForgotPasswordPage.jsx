import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Eye, EyeOff, Store, X } from 'lucide-react';
import { authApi } from '../api/auth';
import { useToast } from '../context/ToastContext';
import { Button } from '../components/ui/Button';

const EMAIL_DOMAINS = ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com'];

export default function ForgotPasswordPage() {
  const toast = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [touched, setTouched] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showEmailDropdown, setShowEmailDropdown] = useState(false);

  const [countdown, setCountdown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const markTouched = (field) =>
    setTouched((prev) => ({ ...prev, [field]: true }));

  // Gợi ý đuôi Email (@gmail.com...)
  const emailSuggestions = useMemo(() => {
    const raw = email.trim().toLowerCase();
    if (!raw) return [];
    const [prefix, typedDomain] = raw.split('@');
    if (!prefix || prefix.length < 2) return [];
    if (typedDomain === undefined) {
      return EMAIL_DOMAINS.map((d) => `${prefix}@${d}`);
    }
    return EMAIL_DOMAINS.filter(
      (d) => d.startsWith(typedDomain) && d !== typedDomain
    ).map((d) => `${prefix}@${d}`);
  }, [email]);

  // Đánh giá độ mạnh mật khẩu mới
  const passwordChecks = useMemo(() => {
    return {
      minLen: newPassword.length >= 8,
      hasUpper: /[A-Z]/.test(newPassword),
      hasLower: /[a-z]/.test(newPassword),
      hasNumber: /\d/.test(newPassword),
    };
  }, [newPassword]);

  const passwordScore = Object.values(passwordChecks).filter(Boolean).length;

  const strengthMeta = useMemo(() => {
    if (!newPassword) {
      return { label: '', color: 'bg-gray-200', text: 'text-gray-400', width: 'w-0' };
    }
    if (passwordScore <= 1) {
      return { label: 'Rất yếu', color: 'bg-red-500', text: 'text-red-600', width: 'w-1/4' };
    }
    if (passwordScore === 2) {
      return { label: 'Yếu', color: 'bg-orange-500', text: 'text-orange-600', width: 'w-2/4' };
    }
    if (passwordScore === 3) {
      return { label: 'Trung bình', color: 'bg-amber-500', text: 'text-amber-600', width: 'w-3/4' };
    }
    return { label: 'Mạnh (Đạt chuẩn)', color: 'bg-emerald-500', text: 'text-emerald-600', width: 'w-full' };
  }, [newPassword, passwordScore]);

  // Kiểm tra lỗi thời gian thực bằng tiếng Việt
  const errors = useMemo(() => {
    const errs = {};
    const emailVal = email.trim().toLowerCase();
    if (!emailVal) {
      errs.email = 'Vui lòng nhập địa chỉ email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      errs.email = 'Địa chỉ email không đúng định dạng.';
    } else if (emailVal.split('@')[0].length < 4) {
      errs.email = 'Phần tên trước dấu @ phải có ít nhất 4 ký tự.';
    }

    if (!otp.trim()) {
      errs.otp = 'Vui lòng nhập mã OTP 6 số.';
    } else if (!/^\d{6}$/.test(otp.trim())) {
      errs.otp = 'Mã OTP phải gồm đúng 6 chữ số.';
    }

    if (!newPassword) {
      errs.newPassword = 'Vui lòng nhập mật khẩu mới.';
    } else if (
      !passwordChecks.minLen ||
      !passwordChecks.hasUpper ||
      !passwordChecks.hasLower ||
      !passwordChecks.hasNumber
    ) {
      errs.newPassword =
        'Mật khẩu mới cần tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số.';
    }

    if (!confirmPassword) {
      errs.confirmPassword = 'Vui lòng nhập lại mật khẩu mới.';
    } else if (newPassword !== confirmPassword) {
      errs.confirmPassword = 'Mật khẩu xác nhận không trùng khớp.';
    }

    return errs;
  }, [email, otp, newPassword, confirmPassword, passwordChecks]);

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    markTouched('email');
    if (errors.email) {
      toast.error(errors.email);
      return;
    }

    const targetEmail = email.trim().toLowerCase();
    setSendingOtp(true);
    try {
      await authApi.sendForgotPasswordOtp(targetEmail);
      toast.success(
        `Đã gửi mã khôi phục 6 số tới hộp thư ${targetEmail}. Vui lòng kiểm tra Gmail!`
      );
      setStep(2);
      setCountdown(60);
    } catch (err) {
      toast.error(err.message || 'Không thể gửi mã xác thực.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setTouched({
      email: true,
      otp: true,
      newPassword: true,
      confirmPassword: true,
    });

    if (errors.otp || errors.newPassword || errors.confirmPassword) {
      toast.error('Vui lòng kiểm tra lại các trường báo đỏ bên dưới.');
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword({
        email: email.trim().toLowerCase(),
        otp: otp.trim(),
        new_password: newPassword,
      });
      toast.success('Đặt lại mật khẩu thành công! Vui lòng đăng nhập.');
      navigate('/login');
    } catch (err) {
      toast.error(err.message || 'Không thể đặt lại mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  const renderFieldError = (field) =>
    touched[field] && errors[field] ? (
      <p className="text-xs text-red-600 mt-1 flex items-center gap-1">
        <X className="w-3.5 h-3.5 shrink-0" /> {errors[field]}
      </p>
    ) : null;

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
          Khôi phục mật khẩu
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {step === 1
            ? 'Nhập email đã đăng ký để nhận mã xác thực 6 số'
            : 'Nhập mã OTP từ Gmail và thiết lập mật khẩu mới'}
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 shadow-sm border border-gray-200 rounded-2xl sm:px-8">
          {step === 1 ? (
            <form noValidate onSubmit={handleSendOtp} className="space-y-4">
              <div className="relative">
                <label className="label">Email tài khoản *</label>
                <input
                  type="email"
                  autoComplete="email"
                  className={`input ${
                    touched.email && errors.email
                      ? 'border-red-500 focus:ring-red-500'
                      : ''
                  }`}
                  placeholder="nguyentrongvu@gmail.com"
                  value={email}
                  onFocus={() => setShowEmailDropdown(true)}
                  onBlur={() => {
                    markTouched('email');
                    setTimeout(() => setShowEmailDropdown(false), 150);
                  }}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setShowEmailDropdown(true);
                  }}
                />

                {showEmailDropdown && emailSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-20 overflow-hidden">
                    {emailSuggestions.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onMouseDown={() => {
                          setEmail(item);
                          setShowEmailDropdown(false);
                          markTouched('email');
                        }}
                        className="w-full text-left px-3.5 py-2 text-sm text-gray-700 hover:bg-brand-50 hover:text-brand-700 transition"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                )}
                {renderFieldError('email')}
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={sendingOtp}
              >
                Gửi mã xác thực
              </Button>
            </form>
          ) : (
            <form noValidate onSubmit={handleReset} className="space-y-4">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="label mb-0">Email xác thực</label>
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setOtp('');
                    }}
                    className="text-xs font-medium text-brand-600 hover:underline"
                  >
                    Đổi email khác
                  </button>
                </div>
                <div className="flex gap-2">
                  <input disabled value={email} className="input flex-1" />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={sendingOtp || countdown > 0}
                    onClick={handleSendOtp}
                    className="shrink-0"
                  >
                    {sendingOtp
                      ? 'Đang gửi...'
                      : countdown > 0
                      ? `Gửi lại (${countdown}s)`
                      : 'Gửi lại mã'}
                  </Button>
                </div>
              </div>

              <div>
                <label className="label">Mã OTP (6 chữ số) *</label>
                <input
                  type="text"
                  autoComplete="one-time-code"
                  maxLength={6}
                  className={`input font-mono tracking-widest font-semibold ${
                    touched.otp && errors.otp
                      ? 'border-red-500 focus:ring-red-500'
                      : ''
                  }`}
                  placeholder="Nhập mã 6 số nhận từ Gmail"
                  value={otp}
                  onBlur={() => markTouched('otp')}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                />
                {renderFieldError('otp')}
              </div>

              <div>
                <label className="label">Mật khẩu mới *</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className={`input pr-10 ${
                      touched.newPassword && errors.newPassword
                        ? 'border-red-500 focus:ring-red-500'
                        : ''
                    }`}
                    placeholder="Nhập mật khẩu mới"
                    value={newPassword}
                    onBlur={() => markTouched('newPassword')}
                    onChange={(e) => setNewPassword(e.target.value)}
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

                {newPassword && (
                  <div className="mt-2 bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-gray-500">Độ mạnh mật khẩu:</span>
                      <span className={`font-bold ${strengthMeta.text}`}>
                        {strengthMeta.label}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${strengthMeta.color} ${strengthMeta.width}`}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] pt-1">
                      <span
                        className={
                          passwordChecks.minLen
                            ? 'text-emerald-600 flex items-center gap-1'
                            : 'text-gray-400 flex items-center gap-1'
                        }
                      >
                        <Check className="w-3 h-3" /> Ít nhất 8 ký tự
                      </span>
                      <span
                        className={
                          passwordChecks.hasUpper
                            ? 'text-emerald-600 flex items-center gap-1'
                            : 'text-gray-400 flex items-center gap-1'
                        }
                      >
                        <Check className="w-3 h-3" /> Có chữ in hoa (A-Z)
                      </span>
                      <span
                        className={
                          passwordChecks.hasLower
                            ? 'text-emerald-600 flex items-center gap-1'
                            : 'text-gray-400 flex items-center gap-1'
                        }
                      >
                        <Check className="w-3 h-3" /> Có chữ thường (a-z)
                      </span>
                      <span
                        className={
                          passwordChecks.hasNumber
                            ? 'text-emerald-600 flex items-center gap-1'
                            : 'text-gray-400 flex items-center gap-1'
                        }
                      >
                        <Check className="w-3 h-3" /> Có chữ số (0-9)
                      </span>
                    </div>
                  </div>
                )}
                {renderFieldError('newPassword')}
              </div>

              <div>
                <label className="label">Nhập lại mật khẩu mới *</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  className={`input ${
                    touched.confirmPassword && errors.confirmPassword
                      ? 'border-red-500 focus:ring-red-500'
                      : ''
                  }`}
                  placeholder="Xác nhận mật khẩu mới"
                  value={confirmPassword}
                  onBlur={() => markTouched('confirmPassword')}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
                {renderFieldError('confirmPassword')}
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                isLoading={loading}
                disabled={
                  !!errors.otp ||
                  !!errors.newPassword ||
                  !!errors.confirmPassword
                }
              >
                Đặt lại mật khẩu
              </Button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-gray-100 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-brand-600"
            >
              <ArrowLeft className="w-4 h-4" /> Quay lại đăng nhập
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}