import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Store, Check, X, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authApi } from '../api/auth';
import { Button } from '../components/ui/Button';

const EMAIL_DOMAINS = ['gmail.com', 'outlook.com', 'yahoo.com', 'icloud.com'];

function removeVietnameseTones(str) {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

export default function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const otpInputRef = useRef(null);

  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    otp: '',
    password: '',
    confirm_password: '',
  });

  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showEmailDropdown, setShowEmailDropdown] = useState(false);

  const [otpRequested, setOtpRequested] = useState(false);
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

  const usernameSuggestions = useMemo(() => {
    const clean = removeVietnameseTones(form.full_name);
    if (!clean) return [];
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return [];

    const first = parts[0];
    const last = parts[parts.length - 1];
    const middle = parts.slice(1, -1);
    const middleJoined = middle.join('');
    const initials = parts.slice(0, -1).map((p) => p[0]).join('');

    const rawList = [
      parts.join(''),
      middleJoined ? `${middleJoined}${last}` : `${last}${first}`,
      `${last}_${first}${middle[0] ? middle[0][0] : ''}`,
      `${initials}${last}26`,
    ];

    const validList = rawList
      .map((item) => item.replace(/[^a-z0-9_]/g, ''))
      .map((item) => (item.length < 6 ? `${item}2026` : item))
      .filter((item) => item.length >= 6 && item.length <= 24 && new Set(item).size >= 3);

    return [...new Set(validList)].slice(0, 4);
  }, [form.full_name]);

  const emailSuggestions = useMemo(() => {
    const raw = form.email.trim().toLowerCase();
    const basePrefix = raw ? raw.split('@')[0] : form.username.trim().toLowerCase();
    if (!basePrefix || basePrefix.length < 4) return [];

    const typedDomain = raw.includes('@') ? raw.split('@')[1] : undefined;
    if (typedDomain === undefined) {
      return EMAIL_DOMAINS.map((d) => `${basePrefix}@${d}`);
    }
    return EMAIL_DOMAINS.filter((d) => d.startsWith(typedDomain) && d !== typedDomain).map(
      (d) => `${basePrefix}@${d}`
    );
  }, [form.email, form.username]);

  const passwordChecks = useMemo(() => {
    const pw = form.password;
    return {
      minLen: pw.length >= 8,
      hasUpper: /[A-Z]/.test(pw),
      hasLower: /[a-z]/.test(pw),
      hasNumber: /\d/.test(pw),
    };
  }, [form.password]);

  const passwordScore = Object.values(passwordChecks).filter(Boolean).length;

  const strengthMeta = useMemo(() => {
    if (!form.password) {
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
  }, [form.password, passwordScore]);

  const errors = useMemo(() => {
    const errs = {};
    const fname = form.full_name.trim().replace(/\s+/g, ' ');
    if (!fname) {
      errs.full_name = 'Vui lòng nhập họ và tên.';
    } else if (fname.split(' ').length < 2 || fname.length < 4) {
      errs.full_name = 'Họ và tên phải có ít nhất 2 từ (VD: Nguyễn Trọng Vũ).';
    }

    const uname = form.username.trim().toLowerCase();
    if (!uname) {
      errs.username = 'Vui lòng nhập tên đăng nhập.';
    } else if (!/^[a-z0-9_]{6,30}$/.test(uname)) {
      errs.username = 'Tên đăng nhập từ 6–30 ký tự, chỉ gồm chữ thường, số và dấu _.';
    } else if (new Set(uname).size < 3) {
      errs.username = 'Tên đăng nhập không được lặp lại 1–2 ký tự đơn giản.';
    }

    const emailVal = form.email.trim().toLowerCase();
    if (!emailVal) {
      errs.email = 'Vui lòng nhập địa chỉ email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
      errs.email = 'Địa chỉ email không đúng định dạng.';
    } else if (emailVal.split('@')[0].length < 4) {
      errs.email = 'Phần tên trước dấu @ phải có ít nhất 4 ký tự.';
    }

    if (!form.otp.trim()) {
      errs.otp = 'Vui lòng nhập mã OTP 6 số.';
    } else if (!/^\d{6}$/.test(form.otp.trim())) {
      errs.otp = 'Mã OTP phải gồm đúng 6 chữ số.';
    }

    if (!form.password) {
      errs.password = 'Vui lòng nhập mật khẩu.';
    } else if (
      !passwordChecks.minLen ||
      !passwordChecks.hasUpper ||
      !passwordChecks.hasLower ||
      !passwordChecks.hasNumber
    ) {
      errs.password = 'Mật khẩu cần tối thiểu 8 ký tự, gồm chữ hoa, chữ thường và số.';
    }

    if (!form.confirm_password) {
      errs.confirm_password = 'Vui lòng nhập lại mật khẩu.';
    } else if (form.password !== form.confirm_password) {
      errs.confirm_password = 'Mật khẩu xác nhận không trùng khớp.';
    }

    return errs;
  }, [form, passwordChecks]);

  const handleSendOtp = async () => {
    markTouched('email');
    setServerErrors((prev) => ({ ...prev, email: '' }));
    if (errors.email) return;

    const targetEmail = form.email.trim().toLowerCase();
    setSendingOtp(true);
    try {
      await authApi.sendOtp(targetEmail);
      toast.success(`Đã gửi mã xác thực 6 số tới hộp thư ${targetEmail}. Vui lòng kiểm tra Gmail!`);
      setOtpRequested(true);
      setCountdown(60);
      setTimeout(() => otpInputRef.current?.focus(), 100);
    } catch (err) {
      setServerErrors((prev) => ({
        ...prev,
        email: err.message || 'Không thể gửi mã OTP.',
      }));
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTouched({
      full_name: true,
      username: true,
      email: true,
      otp: true,
      password: true,
      confirm_password: true,
    });

    if (Object.keys(errors).length > 0 || serverErrors.email) {
      toast.error('Vui lòng kiểm tra lại các trường báo đỏ bên dưới.');
      return;
    }
    if (!otpRequested) {
      toast.error('Bạn cần bấm "Lấy mã OTP" để xác thực email trước.');
      return;
    }

    setLoading(true);
    try {
      await register({
        username: form.username.trim().toLowerCase(),
        full_name: form.full_name.trim().replace(/\s+/g, ' '),
        email: form.email.trim().toLowerCase(),
        otp: form.otp.trim(),
        password: form.password,
      });
      toast.success('Đăng ký tài khoản thành công!');
      navigate('/');
    } catch (err) {
      toast.error(err.message || 'Đăng ký thất bại.');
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

  const hasEmailError = (touched.email && errors.email) || serverErrors.email;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-2xl font-bold text-brand-600"
        >
          <Store className="w-8 h-8" />
          <span>NexusMarket</span>
        </Link>
        <h2 className="mt-4 text-2xl font-bold text-gray-900">
          Đăng ký tài khoản mới
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          Xác thực Email bằng mã OTP 6 số để bảo vệ tài khoản
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="bg-white py-8 px-6 shadow-sm border border-gray-200 rounded-2xl sm:px-8">
          <form noValidate onSubmit={handleSubmit} className="space-y-4">
            {/* Họ và tên */}
            <div>
              <label className="label">Họ và tên đầy đủ *</label>
              <input
                type="text"
                autoComplete="name"
                className={`input ${
                  touched.full_name && errors.full_name ? 'border-red-500 focus:ring-red-500' : ''
                }`}
                placeholder="VD: Nguyễn Trọng Vũ"
                value={form.full_name}
                onBlur={() => markTouched('full_name')}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
              {renderFieldError('full_name')}
            </div>

            {/* Tên đăng nhập + Gợi ý */}
            <div>
              <label className="label">Tên đăng nhập (6–30 ký tự) *</label>
              <input
                type="text"
                autoComplete="username"
                className={`input ${
                  touched.username && errors.username ? 'border-red-500 focus:ring-red-500' : ''
                }`}
                placeholder="VD: nguyentrongvu"
                value={form.username}
                onBlur={() => markTouched('username')}
                onChange={(e) =>
                  setForm({
                    ...form,
                    username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                  })
                }
              />
              {usernameSuggestions.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-gray-400 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-brand-500" /> Gợi ý:
                  </span>
                  {usernameSuggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => {
                        setForm({ ...form, username: sug });
                        markTouched('username');
                      }}
                      className="text-xs px-2 py-0.5 rounded-md bg-brand-50 text-brand-700 hover:bg-brand-100 font-medium transition"
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              )}
              {renderFieldError('username')}
            </div>

            {/* Địa chỉ Email + Gợi ý @gmail.com */}
            <div className="relative">
              <label className="label">Địa chỉ Email *</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type="email"
                    autoComplete="email"
                    disabled={otpRequested && countdown > 0}
                    className={`input ${
                      hasEmailError ? 'border-red-500 focus:ring-red-500' : ''
                    }`}
                    placeholder="nguyentrongvu@gmail.com"
                    value={form.email}
                    onFocus={() => setShowEmailDropdown(true)}
                    onBlur={() => {
                      markTouched('email');
                      setTimeout(() => setShowEmailDropdown(false), 150);
                    }}
                    onChange={(e) => {
                      setForm({ ...form, email: e.target.value });
                      setServerErrors((prev) => ({ ...prev, email: '' }));
                      setShowEmailDropdown(true);
                      if (otpRequested) setOtpRequested(false);
                    }}
                  />

                  {showEmailDropdown && emailSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-20 overflow-hidden">
                      {emailSuggestions.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onMouseDown={() => {
                            setForm({ ...form, email: item });
                            setServerErrors((prev) => ({ ...prev, email: '' }));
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
                </div>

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
                    : 'Lấy mã OTP'}
                </Button>
              </div>
              {hasEmailError && (
                <p className="text-xs text-red-600 mt-1 flex items-center gap-1 flex-wrap">
                  <X className="w-3.5 h-3.5 shrink-0" />
                  <span>{errors.email || serverErrors.email}</span>
                  {serverErrors.email?.includes('đã được sử dụng') && (
                    <Link
                      to="/login"
                      className="font-bold underline ml-1 text-brand-600"
                    >
                      Đăng nhập ngay
                    </Link>
                  )}
                </p>
              )}
            </div>

            {/* Mã OTP */}
            <div>
              <label className="label">Mã xác thực OTP (Bắt buộc) *</label>
              <input
                ref={otpInputRef}
                type="text"
                autoComplete="one-time-code"
                maxLength={6}
                className={`input font-mono tracking-widest font-semibold ${
                  touched.otp && errors.otp ? 'border-red-500 focus:ring-red-500' : ''
                }`}
                placeholder="Nhập mã 6 số nhận từ Email"
                value={form.otp}
                onBlur={() => markTouched('otp')}
                onChange={(e) =>
                  setForm({
                    ...form,
                    otp: e.target.value.replace(/\D/g, '').slice(0, 6),
                  })
                }
              />
              {renderFieldError('otp')}
            </div>

            {/* Mật khẩu & Thanh màu độ mạnh */}
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">Mật khẩu *</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      className={`input pr-10 ${
                        touched.password && errors.password
                          ? 'border-red-500 focus:ring-red-500'
                          : ''
                      }`}
                      placeholder="Nhập mật khẩu"
                      value={form.password}
                      onBlur={() => markTouched('password')}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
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

                <div>
                  <label className="label">Nhập lại mật khẩu *</label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className={`input ${
                      touched.confirm_password && errors.confirm_password
                        ? 'border-red-500 focus:ring-red-500'
                        : ''
                    }`}
                    placeholder="Xác nhận mật khẩu"
                    value={form.confirm_password}
                    onBlur={() => markTouched('confirm_password')}
                    onChange={(e) =>
                      setForm({ ...form, confirm_password: e.target.value })
                    }
                  />
                  {renderFieldError('confirm_password')}
                </div>
              </div>

              {form.password && (
                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2">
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
              {renderFieldError('password')}
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full mt-2"
              isLoading={loading}
              disabled={
                !otpRequested ||
                Object.keys(errors).length > 0 ||
                !!serverErrors.email
              }
            >
              Đăng ký tài khoản
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-gray-100 text-center text-sm text-gray-600">
            Đã có tài khoản?{' '}
            <Link
              to="/login"
              className="font-semibold text-brand-600 hover:underline"
            >
              Đăng nhập
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}