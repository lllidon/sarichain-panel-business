export function formatNumber(value, maximumFractionDigits = 2) {
  return new Intl.NumberFormat('fa-IR', { maximumFractionDigits }).format(Number(value || 0));
}

export function formatMoney(value, currencyCode = 'IRR') {
  const amount = formatNumber(value, 0);
  const unit = currencyCode === 'IRR' ? 'ریال' : currencyCode;
  return `${amount} ${unit}`;
}

export function formatDate(value, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
  }).format(date);
}

export function statusLabel(status) {
  const labels = {
    draft: 'پیش‌نویس',
    issuing: 'در حال صدور',
    issued: 'صادرشده',
    partially_paid: 'پرداخت جزئی',
    paid: 'تسویه‌شده',
    void: 'باطل‌شده',
    open: 'باز',
    converted: 'تبدیل‌شده',
    applied: 'ثبت‌شده',
    pending: 'در انتظار',
    receipt: 'رسید انبار',
    adjustment: 'اصلاح موجودی',
    sale: 'فروش',
    transfer_in: 'انتقال ورودی',
    transfer_out: 'انتقال خروجی',
  };
  return labels[status] || status || '—';
}

export function roleLabel(role) {
  const labels = {
    owner: 'مالک',
    management: 'مدیریت',
    sales: 'فروش',
    inventory: 'انبارداری',
    finance: 'مالی',
    procurement: 'تدارکات',
    cashier: 'صندوق‌دار',
  };
  return labels[role] || role || '—';
}

export function makeIdempotencyKey(prefix = 'panel') {
  const uuid = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}:${uuid}`;
}

export function slugify(value = '') {
  return value.trim().toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^\p{L}\p{M}\p{N}-]/gu, '')
    .replace(/-+/g, '-');
}

export function getId(item) {
  return item?.id || item?._id || '';
}