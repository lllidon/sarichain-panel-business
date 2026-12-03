import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Leaf, LockKeyhole, Building2, ArrowLeft, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from '../components/Feedback';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, lookupBusiness } = useAuth();
  const [mode, setMode] = useState('password');
  const [businessIdentifier, setBusinessIdentifier] = useState('');
  const [businessCode, setBusinessCode] = useState('');
  const [businessLookup, setBusinessLookup] = useState(null);
  const [businessLookupError, setBusinessLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function resolveBusiness(identifier, silent = false) {
    const value = identifier.trim();
    if (!value) return null;
    setLookupLoading(true);
    setBusinessLookupError('');
    try {
      const result = await lookupBusiness(value);
      const resolved = {
        identifier: value,
        businessId: result.businessId,
        businessCode: result.businessCode,
        name: result.business?.name || 'کسب‌وکار دهات',
      };
      setBusinessLookup(resolved);
      return resolved;
    } catch (err) {
      setBusinessLookup(null);
      setBusinessLookupError(err.message || 'کسب‌وکار پیدا نشد.');
      if (!silent) throw err;
      return null;
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleBusinessBlur() {
    if (mode !== 'password' || !businessIdentifier.trim()) return;
    if (businessLookup?.identifier === businessIdentifier.trim()) return;
    await resolveBusiness(businessIdentifier, true);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      let selectedBusinessId;
      let selectedBusinessCode = businessCode.trim().toUpperCase();
      if (mode === 'password') {
        const resolved = businessLookup?.identifier === businessIdentifier.trim()
          ? businessLookup
          : await resolveBusiness(businessIdentifier);
        if (!resolved?.businessId) throw new Error('ابتدا کد یا شناسه کسب‌وکار را بررسی کنید.');
        selectedBusinessId = resolved.businessId;
        selectedBusinessCode = resolved.businessCode || '';
      }

      await login({
        mode,
        businessId: selectedBusinessId,
        businessCode: selectedBusinessCode,
        username,
        password,
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message || 'ورود انجام نشد. تنظیمات اتصال را بررسی کنید.');
    } finally {
      setSubmitting(false);
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode);
    setError('');
    setBusinessLookupError('');
  }

  return (
    <div className="login-screen">
      <div className="login-decoration"><div className="decoration-orb orb-one" /><div className="decoration-orb orb-two" /><div className="decoration-grid" /></div>
      <div className="login-panel">
        <div className="login-brand"><div className="brand-mark brand-mark-large"><Leaf size={27} /></div><div><strong>دهات</strong><span>مدیریت هوشمند کسب‌وکار</span></div></div>
        <div className="login-heading"><span className="eyebrow">BUSINESS WORKSPACE</span><h1>به پنل کسب‌وکارت خوش آمدید</h1><p>برای مدیریت فروش، مشتریان و حساب‌ها وارد شوید.</p></div>
        <div className="login-tabs">
          <button type="button" className={mode === 'password' ? 'selected' : ''} onClick={() => changeMode('password')}>حساب داخلی</button>
          <button type="button" className={mode === 'core' ? 'selected' : ''} onClick={() => changeMode('core')}>ورود با دهات</button>
        </div>
        <form className="login-form" onSubmit={handleSubmit}>
          {mode === 'password' && (
            <label className="form-field">
              <span>کد سه‌حرفی کسب‌وکار یا شناسه قدیمی</span>
              <div className="input-with-icon">
                <Building2 size={17} />
                <input
                  value={businessIdentifier}
                  onChange={(event) => {
                    setBusinessIdentifier(event.target.value);
                    setBusinessLookup(null);
                    setBusinessLookupError('');
                  }}
                  onBlur={handleBusinessBlur}
                  placeholder="مثلاً DKM"
                  autoComplete="organization"
                  required
                  minLength={2}
                  maxLength={160}
                />
              </div>
              {lookupLoading && <small className="business-lookup-pending">در حال شناسایی کسب‌وکار...</small>}
              {businessLookup?.identifier === businessIdentifier.trim() && !lookupLoading && (
                <div className="business-lookup-result"><CheckCircle2 size={15} /><span>کسب‌وکار شناسایی شد: <strong>{businessLookup.name}</strong>{businessLookup.businessCode ? ' · ' + businessLookup.businessCode : ''}</span></div>
              )}
              {businessLookupError && !lookupLoading && <small className="business-lookup-error">{businessLookupError}</small>}
            </label>
          )}
          {mode === 'core' && (
            <>
              <div className="login-hint"><ShieldCheck size={17} /><span>با اطلاعات حساب دهات وارد شوید. اگر مالک چند کسب‌وکار هستید، کد کسب‌وکار موردنظر را هم وارد کنید.</span></div>
              <label className="form-field">
                <span>کد کسب‌وکار (در صورت داشتن چند کسب‌وکار)</span>
                <input value={businessCode} onChange={(event) => setBusinessCode(event.target.value.toUpperCase())} placeholder="مثلاً DKM" maxLength={3} />
              </label>
            </>
          )}
          <label className="form-field">
            <span>نام کاربری{mode === 'core' ? ' / شماره موبایل دهات' : ''}</span>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder={mode === 'core' ? 'شماره موبایل ثبت‌شده در دهات' : 'نام کاربری'}
              autoComplete="username"
              inputMode={mode === 'core' ? 'tel' : 'text'}
              required
            />
          </label>
          <label className="form-field">
            <span>رمز عبور</span>
            <div className="input-with-icon"><LockKeyhole size={17} /><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="رمز عبور" autoComplete="current-password" required /></div>
          </label>
          <ErrorBanner>{error}</ErrorBanner>
          <button className="button button-primary login-submit" type="submit" disabled={submitting || lookupLoading}>
            {submitting ? 'در حال ورود...' : 'ورود به پنل'} <ArrowLeft size={17} />
          </button>
        </form>
        <div className="login-footer"><span>اتصال امن به سامانه دهات</span><span>نسخه آزمایشی پنل کسب‌وکار</span></div>
      </div>
    </div>
  );
}
