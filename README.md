# Sarichain Business Panel

پنل عملیاتی و حسابداری کسب‌وکارهای دهات، ساخته‌شده با React و Vite.

## توسعه محلی

```bash
npm install
npm run dev
```

پنل به‌صورت پیش‌فرض روی `http://localhost:3000` اجرا می‌شود تا با CORS پیش‌فرض Business Backend سازگار باشد.

## تنظیم API

فایل `.env` بسازید:

```env
VITE_API_URL=http://localhost:3101/api
```

## معماری

- React + JavaScript + Vite
- React Router برای مسیرها
- API client مستقل با تمدید چرخشی نشست
- ماژول‌های جدا برای مشتریان، کالاها، فروش، انبار و حسابداری
- رابط فارسی، راست‌چین و واکنش‌گرا

این پنل از APIهای `sarichain-back-business` استفاده می‌کند و اطلاعات عملیاتی را در سمت کلاینت شبیه‌سازی نمی‌کند.
