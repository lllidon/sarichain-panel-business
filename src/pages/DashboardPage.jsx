import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Boxes, CircleDollarSign, FileText, Users, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { formatDate, formatMoney, statusLabel } from '../lib/format';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import DataTable from '../components/DataTable';
import { ErrorBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';

export default function DashboardPage() {
  const { can } = useAuth();
  const [data, setData] = useState({ invoices: [], customers: 0, balances: [], products: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const results = await Promise.allSettled([
        can('invoices.read') ? api.get('/invoices?limit=100') : Promise.resolve(null),
        can('customers.read') ? api.get('/customers?limit=1') : Promise.resolve(null),
        can('inventory.read') ? api.get('/inventory/balances') : Promise.resolve(null),
        can('catalog.read') ? api.get('/catalog/products?limit=1') : Promise.resolve(null),
      ]);
      if (!active) return;
      const [invoices, customers, balances, products] = results;
      setData({
        invoices: invoices.status === 'fulfilled' ? (invoices.value?.items || []) : [],
        customers: customers.status === 'fulfilled' ? Number(customers.value?.total || 0) : 0,
        balances: balances.status === 'fulfilled' ? (balances.value || []) : [],
        products: products.status === 'fulfilled' ? Number(products.value?.total || 0) : 0,
      });
      const failures = results.filter((item) => item.status === 'rejected');
      if (failures.length === results.length) setError('دریافت اطلاعات داشبورد ناموفق بود. اتصال API و مجوزهای کاربر را بررسی کنید.');
      setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [can]);

  const summary = useMemo(() => {
    const activeInvoices = data.invoices.filter((invoice) => ['issued', 'partially_paid', 'paid'].includes(invoice.status));
    return {
      sales: activeInvoices.reduce((sum, item) => sum + Number(item.totalMinor || 0), 0),
      received: activeInvoices.reduce((sum, item) => sum + Number(item.paidMinor || 0), 0),
      due: activeInvoices.reduce((sum, item) => sum + Number(item.dueMinor || 0), 0),
      stockLines: data.balances.filter((item) => Number(item.quantityBase || 0) > 0).length,
    };
  }, [data]);

  const currency = data.invoices[0]?.currencyCode || 'IRR';
  const columns = [
    { key: 'number', label: 'شماره فاکتور', render: (row) => <strong className="table-primary">{row.number}</strong> },
    { key: 'customer', label: 'مشتری', render: (row) => row.customerSnapshot?.displayName || '—' },
    { key: 'date', label: 'تاریخ', render: (row) => formatDate(row.createdAt) },
    { key: 'total', label: 'مبلغ کل', render: (row) => formatMoney(row.totalMinor, row.currencyCode) },
    { key: 'status', label: 'وضعیت', render: (row) => <span className={`status-pill status-${row.status}`}>{statusLabel(row.status)}</span> },
  ];

  return <>
    <PageHeader eyebrow="نمای کلی" title="خلاصه کسب‌وکار" description="نمایی از وضعیت فروش، دریافتی‌ها و عملیات روزانه شما." actions={<span className="date-chip">{new Intl.DateTimeFormat('fa-IR', { dateStyle: 'full' }).format(new Date())}</span>} />
    <ErrorBanner>{error}</ErrorBanner>
    <div className="stats-grid">
      {can('invoices.read')&&<>
        <StatCard label="فروش ثبت‌شده" value={loading ? '...' : formatMoney(summary.sales, currency)} note="مجموع فاکتورهای صادرشده" icon={CircleDollarSign} tone="green" />
        <StatCard label="وجه دریافت‌شده" value={loading ? '...' : formatMoney(summary.received, currency)} note="مبالغ ثبت‌شده در پرداخت‌ها" icon={Wallet} tone="blue" />
        <StatCard label="مانده مطالبات" value={loading ? '...' : formatMoney(summary.due, currency)} note="مانده فاکتورهای تسویه‌نشده" icon={FileText} tone="orange" />
      </>}
      {can('customers.read')&&<StatCard label="مشتریان" value={loading ? '...' : new Intl.NumberFormat('fa-IR').format(data.customers)} note="تعداد مشتریان ثبت‌شده" icon={Users} tone="purple" />}
    </div>
    <div className="dashboard-grid">
      {can('invoices.read')&&<section className="panel-card recent-panel">
        <div className="panel-heading"><div><h2>آخرین فاکتورها</h2><p>آخرین اسناد فروش ثبت‌شده در کسب‌وکار</p></div><Link to="/invoices" className="text-link">مشاهده همه <ArrowLeft size={15} /></Link></div>
        <DataTable columns={columns} rows={[...data.invoices].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 6)} loading={loading} empty="هنوز فاکتوری ثبت نشده است." />
      </section>}
      <aside className="dashboard-aside">
        {can('inventory.read')&&<section className="panel-card stock-card">
          <div className="panel-heading"><div><h2>وضعیت انبار</h2><p>بر اساس مانده‌های ثبت‌شده</p></div><Boxes size={20} className="heading-icon" /></div>
          <div className="stock-number">{loading ? '...' : new Intl.NumberFormat('fa-IR').format(summary.stockLines)} <span>ردیف دارای موجودی</span></div>
          <div className="stock-caption">{new Intl.NumberFormat('fa-IR').format(data.products)} کالای فعال در کاتالوگ</div>
          <Link to="/inventory" className="wide-link">مشاهده موجودی انبار <ArrowUpRight size={16} /></Link>
        </section>}
        <section className="panel-card quick-panel">
          <div className="panel-heading"><div><h2>دسترسی سریع</h2><p>کارهای پرتکرار</p></div></div>
          {can('customers.write')&&<Link to="/customers" className="quick-link"><span className="quick-icon"><Users size={18} /></span><span><b>ثبت مشتری جدید</b><small>افزودن اطلاعات مشتری</small></span><ArrowLeft size={15} /></Link>}
          {can('catalog.write')&&<Link to="/products" className="quick-link"><span className="quick-icon"><Boxes size={18} /></span><span><b>تعریف کالا</b><small>مدیریت کالا و قیمت</small></span><ArrowLeft size={15} /></Link>}
          {can('invoices.create')&&can('warehouses.read')&&<Link to="/invoices" className="quick-link"><span className="quick-icon"><FileText size={18} /></span><span><b>صدور فاکتور</b><small>ثبت فروش جدید</small></span><ArrowLeft size={15} /></Link>}
        </section>
      </aside>
    </div>
  </>;
}