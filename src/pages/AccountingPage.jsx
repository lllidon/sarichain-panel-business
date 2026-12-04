import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Scale, Wallet, Landmark, Clock3, Receipt } from 'lucide-react';
import { api } from '../lib/api';
import { formatDate, formatMoney, getId } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import { ErrorBanner } from '../components/Feedback';

const tabs=[{id:'accounts',label:'سرفصل حساب‌ها'},{id:'journals',label:'اسناد روزنامه'},{id:'trial',label:'تراز آزمایشی'},{id:'customers',label:'مانده مشتریان'},{id:'wallet',label:'کیف پول دهات'}];

export default function AccountingPage(){
  const [tab,setTab]=useState('accounts');
  const [accounts,setAccounts]=useState([]);
  const [journals,setJournals]=useState([]);
  const [trial,setTrial]=useState({items:[],totalDebitMinor:0,totalCreditMinor:0,isBalanced:true});
  const [balances,setBalances]=useState([]);
  const [customers,setCustomers]=useState([]);
  const [financialSummary,setFinancialSummary]=useState({walletBalanceMinor:0,accountBalanceMinor:0,pendingSettlementGrossMinor:0,pendingCommissionMinor:0,pendingSettlementMinor:0,pendingSettlementCount:0,settledMarketplaceTotalMinor:0,settledCommissionMinor:0,settledMarketplaceCount:0});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);
    try{
      const [a,j,t,b,c,fs]=await Promise.all([
        api.get('/accounting/accounts'),api.get('/accounting/journals?limit=100'),
        api.get('/accounting/trial-balance'),api.get('/accounting/customer-balances'),
        api.get('/customers?limit=100'),api.get('/accounting/financial-summary'),
      ]);
      setAccounts(a||[]);setJournals(j.items||[]);setTrial(t||{items:[]});setBalances(b||[]);setCustomers(c.items||[]);setFinancialSummary(fs||{});setError('');
    }catch(err){setError(err.message);}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{load();},[load]);

  const customerMap=new Map(customers.map(c=>[getId(c),c.displayName]));
  const accountColumns=[
    {key:'code',label:'کد حساب',render:r=><strong className="table-primary">{r.code}</strong>},
    {key:'name',label:'عنوان حساب'},
    {key:'type',label:'ماهیت',render:r=>({asset:'دارایی',liability:'بدهی',equity:'حقوق مالکانه',income:'درآمد',expense:'هزینه'}[r.type]||r.type)},
    {key:'system',label:'نوع',render:r=><span className="source-pill">{r.isSystem?'سیستمی':'سفارشی'}</span>},
  ];
  const journalColumns=[
    {key:'journalNumber',label:'شماره سند',render:r=><strong className="table-primary">{r.journalNumber}</strong>},
    {key:'date',label:'تاریخ',render:r=>formatDate(r.createdAt,true)},
    {key:'description',label:'شرح سند'},
    {key:'debit',label:'جمع بدهکار',render:r=>formatMoney(r.totalDebitMinor,r.currencyCode)},
    {key:'credit',label:'جمع بستانکار',render:r=>formatMoney(r.totalCreditMinor,r.currencyCode)},
    {key:'status',label:'وضعیت',render:r=><span className="status-pill status-paid">تراز</span>},
  ];
  const trialColumns=[
    {key:'code',label:'کد حساب',render:r=><strong>{r._id}</strong>},
    {key:'name',label:'عنوان حساب'},
    {key:'debit',label:'گردش بدهکار',render:r=>formatMoney(r.debitMinor)},
    {key:'credit',label:'گردش بستانکار',render:r=>formatMoney(r.creditMinor)},
    {key:'balance',label:'مانده',render:r=>formatMoney(Math.abs(Number(r.debitMinor||0)-Number(r.creditMinor||0)))},
  ];
  const customerColumns=[
    {key:'customer',label:'مشتری',render:r=><strong>{customerMap.get(String(r.customerId))||'مشتری'}</strong>},
    {key:'debit',label:'بدهکار',render:r=>formatMoney(r.debitMinor)},
    {key:'credit',label:'بستانکار',render:r=>formatMoney(r.creditMinor)},
    {key:'balance',label:'مانده',render:r=><strong className={Number(r.balanceMinor)>=0?'negative-text':'positive-text'}>{formatMoney(Math.abs(r.balanceMinor))}</strong>},
  ];

  const walletColumns=[
    {key:'journalNumber',label:'شماره سند',render:r=><strong className="table-primary">{r.journalNumber}</strong>},
    {key:'date',label:'تاریخ',render:r=>formatDate(r.createdAt,true)},
    {key:'description',label:'شرح تراکنش'},
    {key:'amount',label:'واریز به کیف پول',render:r=>formatMoney((r.lines||[]).filter(line=>line.accountCode==='1110').reduce((sum,line)=>sum+Number(line.debitMinor||0)-Number(line.creditMinor||0),0),'IRR')},
    {key:'status',label:'وضعیت',render:r=><span className="status-pill status-paid">ثبت‌شده</span>},
  ];

  return <>
    <PageHeader eyebrow="دفتر مالی" title="حسابداری" description="سرفصل‌ها و اسناد دوبل ایجادشده توسط عملیات فروش و دریافت وجه را بررسی کنید."/>
    <ErrorBanner>{error}</ErrorBanner>
    <section className="marketplace-financial-overview">
      <header><div><strong>وضعیت مالی سفارش‌های دهات</strong><small>مبالغ به ریال · واریز کیف پول فقط پس از تأیید تحویل نهایی</small></div><span className="source-pill">تسویه خودکار</span></header>
      <div className="accounting-summary financial-wallet-summary">
        <div className="summary-box"><div className="summary-icon"><Wallet size={19}/></div><div><span>کیف پول قابل استفاده</span><strong className="positive-text">{formatMoney(financialSummary.walletBalanceMinor,'IRR')}</strong></div></div>
        <div className="summary-box"><div className="summary-icon"><Landmark size={19}/></div><div><span>مانده حساب دریافتنی</span><strong>{formatMoney(financialSummary.accountBalanceMinor,'IRR')}</strong><small>مطالبات ثبت‌شده در دفتر حسابداری</small></div></div>
        <div className="summary-box"><div className="summary-icon"><Clock3 size={19}/></div><div><span>خالص در انتظار تسویه</span><strong>{formatMoney(financialSummary.pendingSettlementMinor,'IRR')}</strong><small>{new Intl.NumberFormat('fa-IR').format(financialSummary.pendingSettlementCount||0)} سفارش تأییدشده</small></div></div>
        <div className="summary-box"><div className="summary-icon"><Receipt size={19}/></div><div><span>مبلغ ناخالص در انتظار تسویه</span><strong>{formatMoney(financialSummary.pendingSettlementGrossMinor,'IRR')}</strong></div></div>
        <div className="summary-box"><div className="summary-icon"><Scale size={19}/></div><div><span>پورسانت سفارش‌های در انتظار</span><strong>{formatMoney(financialSummary.pendingCommissionMinor,'IRR')}</strong></div></div>
        <div className="summary-box"><div className="summary-icon"><CheckCircle2 size={19}/></div><div><span>خالص تسویه‌شده تا امروز</span><strong className="positive-text">{formatMoney(financialSummary.settledMarketplaceTotalMinor,'IRR')}</strong><small>{new Intl.NumberFormat('fa-IR').format(financialSummary.settledMarketplaceCount||0)} سفارش · پورسانت: {formatMoney(financialSummary.settledCommissionMinor,'IRR')}</small></div></div>
      </div>
      <div className="accounting-note">مبلغ ناخالص، پورسانت و خالص قابل دریافت جداگانه نمایش داده می‌شوند. سفارش‌های در انتظار تأیید فروشنده هنوز طلب قطعی نیستند و در مبلغ خالص در انتظار تسویه محاسبه نمی‌شوند. برداشت از کیف پول نیز مستقل از تسویه فاکتور است.</div>
    </section>
    <div className="accounting-summary">
      <div className="summary-box"><div className="summary-icon"><BookOpen size={19}/></div><div><span>تعداد اسناد روزنامه</span><strong>{new Intl.NumberFormat('fa-IR').format(journals.length)}</strong></div></div>
      <div className="summary-box"><div className="summary-icon"><Scale size={19}/></div><div><span>جمع بدهکار تراز</span><strong>{formatMoney(trial.totalDebitMinor)}</strong></div></div>
      <div className="summary-box"><div className="summary-icon"><CheckCircle2 size={19}/></div><div><span>وضعیت تراز</span><strong className={trial.isBalanced?'positive-text':'negative-text'}>{trial.isBalanced?'متوازن':'نیازمند بررسی'}</strong></div></div>
    </div>
    <div className="tabs-bar">{tabs.map(t=><button key={t.id} className={tab===t.id?'tab-active':''} onClick={()=>setTab(t.id)}>{t.label}</button>)}</div>
    {tab==='accounts'&&<DataTable columns={accountColumns} rows={accounts} loading={loading} empty="سرفصل حسابی ثبت نشده است."/>}
    {tab==='journals'&&<DataTable columns={journalColumns} rows={journals} loading={loading} empty="سند روزنامه‌ای ثبت نشده است."/>}
    {tab==='trial'&&<><div className={`balance-banner ${trial.isBalanced?'balanced':'unbalanced'}`}><span>{trial.isBalanced?'تراز آزمایشی متوازن است.':'اختلاف در جمع بدهکار و بستانکار وجود دارد.'}</span><strong>بدهکار: {formatMoney(trial.totalDebitMinor)} <i/> بستانکار: {formatMoney(trial.totalCreditMinor)}</strong></div><DataTable columns={trialColumns} rows={trial.items||[]} loading={loading} empty="گردش حسابی برای محاسبه تراز وجود ندارد."/></>}
    {tab==='customers'&&<DataTable columns={customerColumns} rows={balances} loading={loading} empty="مانده‌ای برای مشتریان ثبت نشده است."/>}
    {tab==='wallet'&&<DataTable columns={walletColumns} rows={journals.filter(journal=>journal.sourceType==='marketplace_settlement')} loading={loading} empty="هنوز واریزی از تسویه سفارش‌های دهات ثبت نشده است."/>}
    <div className="accounting-note">اسناد این نسخه به‌صورت خودکار و دوبل هنگام صدور فاکتور و ثبت دریافت وجه ساخته می‌شوند. ویرایش مستقیم اسناد صادرشده در این نسخه فعال نیست.</div>
  </>;
}