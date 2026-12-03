import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Leaf, LockKeyhole, Building2, ArrowLeft, ShieldCheck, CheckCircle2, Pencil, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ErrorBanner } from '../components/Feedback';

const BUSINESS_STORAGE_KEY = 'business.selectedBusinessIdentifier';

function readSavedBusinessIdentifier() {
  try {
    return window.localStorage.getItem(BUSINESS_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, lookupBusiness } = useAuth();
  const [initialBusinessIdentifier] = useState(readSavedBusinessIdentifier);
  const [mode, setMode] = useState('password');
  const [businessIdentifier, setBusinessIdentifier] = useState(initialBusinessIdentifier);
  const [businessLookup, setBusinessLookup] = useState(null);
  const [businessLookupError, setBusinessLookupError] = useState('');
  const [isEditingBusiness, setIsEditingBusiness] = useState(() => !initialBusinessIdentifier);
  const [restoringBusiness, setRestoringBusiness] = useState(Boolean(initialBusinessIdentifier));
  const [lookupLoading, setLookupLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!initialBusinessIdentifier) return undefined;
    let active = true;

    async function restoreSavedBusiness() {
      setLookupLoading(true);
      setBusinessLookupError('');
      try {
        const result = await lookupBusiness(initialBusinessIdentifier);
        if (!active) return;
        if (!result?.businessId) throw new Error('کسب‌وکار ذخیره‌شده قابل شناسایی نیست.');
        setBusinessLookup({
          identifier: initialBusinessIdentifier,
          businessId: result.businessId,
          name: result.business?.name || 'کسب‌وکار دهات',
        });
        setIsEditingBusiness(false);
      } catch (err) {
        if (!active) return;
        setBusinessLookup(null);
        setBusinessLookupError(err.message || 'بازیابی کسب‌وکار ذخیره‌شده انجام نشد. شناسه را بررسی کنید.');
        setIsEditingBusiness(true);
      } finally {
        if (active) {
          setLookupLoading(false);
          setRestoringBusiness(false);
        }
      }
    }

    restoreSavedBusiness();
    return () => { active = false; };
  }, [initialBusinessIdentifier, lookupBusiness]);

  async function resolveBusiness(identifier) {
    const value = identifier.trim();
    if (!value) throw new Error('شناسه یا نام کسب‌وکار را وارد کنید.');

    setLookupLoading(true);
    setBusinessLookupError('');
    try {
      const result = await lookupBusiness(value);
      if (!result?.businessId) throw new Error('کسب‌وکار قابل شناسایی نیست.');
      const resolved = {
        identifier: value,
        businessId: result.businessId,
        name: result.business?.name || 'کسب‌وکار دهات',
      };

      setBusinessLookup(resolved);
      setBusinessIdentifier(value);
      setIsEditingBusiness(false);
      try {
        window.localStorage.setItem(BUSINESS_STORAGE_KEY, value);
      } catch {
        // Login remains available when browser storage is disabled.
      }
      return resolved;
    } catch (err) {
      setBusinessLookupError(err.message || 'کسب‌وکار پیدا نشد.');
      throw err;
    } finally {
      setLookupLoading(false);
      setRestoringBusiness(false);
    }
  }

  async function handleLookupBusiness() {
    const value = businessIdentifier.trim();
    if (!value) {
      setBusinessLookupError('شناسه یا نام کسب‌وکار را وارد کنید.');
      return;
    }
    if (businessLookup?.identifier === value) {
      setIsEditingBusiness(false);
      setBusinessLookupError('');
      return;
    }
    try {
      await resolveBusiness(value);
    } catch {
      // The inline validation message is shown below the input.
    }
  }

  function cancelBusinessEdit() {
    if (businessLookup) {
      setBusinessIdentifier(businessLookup.identifier);
      setBusinessLookupError('');
      setIsEditingBusiness(false);
    } else {
      setBusinessIdentifier('');
      setBusinessLookupError('');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      let selectedBusinessId;
      if (mode === 'password') {
        const value = businessIdentifier.trim();
        const resolved = businessLookup?.identifier === value
          ? businessLookup
          : await resolveBusiness(value);
        if (!resolved?.businessId) throw new Error('ابتدا شناسه یا نام کسب‌وکار را بررسی کنید.');
        selectedBusinessId = resolved.businessId;
        setIsEditingBusiness(false);
      }

      await login({
        mode,
        businessId: selectedBusinessId,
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
            <div className="form-field business-selector-field">
              <span>شناسه یا نام کسب‌وکار</span>
              {!isEditingBusiness && businessLookup ? (
                <div className="business-selected-card">
                  <div className="business-selected-icon"><Building2 size={20} /></div>
                  <div className="business-selected-content">
                    <small>کسب‌وکار پیش‌فرض شما</small>
                    <strong>{businessLookup.name}</strong>
                    <span className="business-selected-identifier">شناسه: <bdi>{businessLookup.identifier}</bdi></span>
                    <span className="business-selected-status"><CheckCircle2 size={13} /> شناسایی و ذخیره شده در این مرورگر</span>
                  </div>
                  <button
                    type="button"
                    className="business-edit-button"
                    onClick={() => {
                      setBusinessIdentifier(businessLookup.identifier);
                      setBusinessLookupError('');
                      setIsEditingBusiness(true);
                    }}
                    aria-label="ویرایش کسب‌وکار"
                    title="تغییر کسب‌وکار"
                  >
                    <Pencil size={16} />
                    <span>تغییر</span>
                  </button>
                </div>
              ) : !isEditingBusiness && (restoringBusiness || lookupLoading) ? (
                <div className="business-selected-card business-selected-loading">
                  <span className="spinner" />
                  <span>در حال بازیابی کسب‌وکار ذخیره‌شده...</span>
                </div>
              ) : (
                <>
                  <div className="input-with-icon">
                    <Building2 size={17} />
                    <input
                      value={businessIdentifier}
                      onChange={(event) => {
                        setBusinessIdentifier(event.target.value);
                        setBusinessLookupError('');
                      }}
                      placeholder="کد کسب‌وکار یا نام آن را وارد کنید"
                      autoComplete="organization"
                      required
                      minLength={2}
                      maxLength={160}
                    />
                  </div>
                  <div className="business-selector-actions">
                    <button
                      type="button"
                      className="button button-soft button-small"
                      onClick={handleLookupBusiness}
                      disabled={submitting || lookupLoading || !businessIdentifier.trim()}
                    >
                      <CheckCircle2 size={14} />
                      {lookupLoading ? 'در حال بررسی...' : 'بررسی و ذخیره کسب‌وکار'}
                    </button>
                    {businessLookup && (
                      <button type="button" className="button button-ghost button-small" onClick={cancelBusinessEdit} disabled={lookupLoading}>
                        <X size={14} /> انصراف
                      </button>
                    )}
                  </div>
                  {lookupLoading && <small className="business-lookup-pending">در حال شناسایی کسب‌وکار...</small>}
                  {businessLookupError && !lookupLoading && <small className="business-lookup-error">{businessLookupError}</small>}
                  {businessLookup && businessLookup.identifier !== businessIdentifier.trim() && (
                    <small className="business-current-selection">کسب‌وکار فعلی: {businessLookup.name} · برای جایگزینی، شناسه جدید را بررسی کنید.</small>
                  )}
                </>
              )}
            </div>
          )}
          {mode === 'core' && (
            <div className="login-hint"><ShieldCheck size={17} /><span>با اطلاعات حساب دهات وارد شوید. توکن دسترسی به‌صورت خودکار و امن از سرور دریافت می‌شود.</span></div>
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
          <button className="button button-primary login-submit" type="submit" disabled={submitting || lookupLoading || (mode === 'password' && !isEditingBusiness && !businessLookup)}>
            {submitting ? 'در حال ورود...' : 'ورود به پنل'} <ArrowLeft size={17} />
          </button>
        </form>
        <div className="login-footer"><span>اتصال امن به سامانه دهات</span><span>نسخه آزمایشی پنل کسب‌وکار</span></div>
      </div>
    </div>
  );
}
