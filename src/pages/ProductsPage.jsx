import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Boxes, Pencil, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { formatMoney, getId, slugify } from '../lib/format';
import PageHeader from '../components/PageHeader';
import DataTable from '../components/DataTable';
import Modal from '../components/Modal';
import FormField from '../components/FormField';
import { ErrorBanner, SuccessBanner } from '../components/Feedback';
import { useAuth } from '../context/AuthContext';

const tabs = [
  { id: 'products', label: 'کالاها' },
  { id: 'categories', label: 'دسته‌بندی‌ها' },
  { id: 'brands', label: 'برندها' },
  { id: 'units', label: 'واحدها' },
  { id: 'attributes', label: 'ویژگی‌ها' },
  { id: 'core', label: 'کاتالوگ دهات' },
];
const blankProduct = { name:'', categoryId:'', brandId:'', baseUnitCode:'kg', secondaryUnitCode:'', secondaryToBaseNumerator:'1', secondaryToBaseDenominator:'1', purchasePriceMinor:'0', retailPriceMinor:'', wholesalePriceMinor:'', contractPriceMinor:'', description:'', imageUrl:'', attributes:{} };
const attributeTypeLabels = { text:'متن', number:'عدد', select:'انتخابی', boolean:'بله / خیر' };
const coreReferenceId = (value) => {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  const candidate = value._id ?? value.id ?? value.$oid;
  if (typeof candidate === 'string') return candidate.trim();
  return '';
};
const isMongoId = (value) => /^[a-f\\d]{24}$/i.test(String(value || ''));

const packageConvertibleDimensions = ['count', 'mass', 'volume', 'length', 'area'];
const areUnitDimensionsCompatible = (baseDimension, secondaryDimension) =>
  baseDimension === secondaryDimension ||
  (baseDimension === 'package' && packageConvertibleDimensions.includes(secondaryDimension)) ||
  (secondaryDimension === 'package' && packageConvertibleDimensions.includes(baseDimension));

export default function ProductsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [units, setUnits] = useState([]);
  const [attributes, setAttributes] = useState([]);
  const [marketplaceSyncStates, setMarketplaceSyncStates] = useState([]);
  const [editingAttribute, setEditingAttribute] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState('');
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(blankProduct);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [coreType, setCoreType] = useState('products');
  const [coreItems, setCoreItems] = useState([]);
  const [coreSearch, setCoreSearch] = useState('');
  const [coreLoading, setCoreLoading] = useState(false);
  const [coreProductForCategory, setCoreProductForCategory] = useState(null);
  const [coreCategoryOverride, setCoreCategoryOverride] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p,c,b,u,a,s] = await Promise.all([
        api.get('/catalog/products?limit=100'),
        api.get('/catalog/categories?limit=100'),
        api.get('/catalog/brands?limit=100'),
        api.get('/units'),
        api.get('/catalog/attributes'),
        api.get('/inventory/marketplace-sync/status').catch(() => ({ items: [] })),
      ]);
      setProducts(p.items || []); setCategories(c.items || []); setBrands(b.items || []); setUnits(u || []); setAttributes(a || []); setMarketplaceSyncStates(s.items || []);
      setError('');
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);


  const loadCore = useCallback(async () => {
    if (tab !== 'core') return;
    setCoreLoading(true);
    try {
      const result = await api.get(`/catalog/core/${coreType}?limit=100&search=${encodeURIComponent(coreSearch)}`);
      setCoreItems(Array.isArray(result) ? result : (result.items || []));
      setError('');
    } catch (err) { setCoreItems([]); setError(err.message); }
    finally { setCoreLoading(false); }
  }, [tab, coreType, coreSearch]);
  useEffect(() => { loadCore(); }, [loadCore]);

  const unitOptions = useMemo(() => {
    const options = units.map((u) => ({ value:u.code, label:u.name + ' (' + u.code + ')' }));
    if (!options.some((unit) => unit.value === 'kg')) options.unshift({ value:'kg', label:'کیلوگرم (kg)' });
    return options;
  }, [units]);
  const secondaryUnitOptions = useMemo(() => {
    const baseDimension = units.find((unit) => unit.code === form.baseUnitCode)?.dimension || (form.baseUnitCode === 'kg' ? 'mass' : undefined);
    return units
      .filter((unit) => unit.code !== form.baseUnitCode && areUnitDimensionsCompatible(baseDimension, unit.dimension))
      .map((unit) => ({ value:unit.code, label:unit.name + ' (' + unit.code + ')' }));
  }, [units, form.baseUnitCode]);
  const categoryOptions = useMemo(() => categories.filter((c) => c.isActive !== false).map((c) => ({ value:getId(c), label:`${c.code || '--'} · ${'— '.repeat(Math.max(0,Number(c.level || 1)-1))}${c.name}` })), [categories]);
  const brandOptions = useMemo(() => brands.filter((b) => b.isActive !== false).map((b) => ({ value:getId(b), label:b.name })), [brands]);
  const marketplaceSyncMap = useMemo(() => new Map(marketplaceSyncStates.map(item => [String(item.productId || item._id), item])), [marketplaceSyncStates]);

  function update(name, value) { setForm((current) => ({ ...current, [name]: value })); }
  function updateBaseUnit(value) {
    const nextBaseDimension = units.find((unit) => unit.code === value)?.dimension || (value === 'kg' ? 'mass' : undefined);
    setForm((current) => {
      const selectedSecondary = units.find((unit) => unit.code === current.secondaryUnitCode);
      return {
        ...current,
        baseUnitCode: value,
        secondaryUnitCode: selectedSecondary && areUnitDimensionsCompatible(nextBaseDimension, selectedSecondary.dimension)
          ? current.secondaryUnitCode
          : '',
      };
    });
  }
  function openProduct(row) {
    setEditingProduct(row || null);
    if (!row) setForm({ ...blankProduct, attributes:{} });
    else setForm({
      ...blankProduct,
      name:row.name||'',categoryId:getId(row.categoryId),brandId:getId(row.brandId),
      attributes:(row.attributes||[]).reduce((values,item)=>({...values,[item.code]:item.value}),{}),
      baseUnitCode:row.baseUnitCode||'kg',secondaryUnitCode:row.secondaryUnitCode||'',
      secondaryToBaseNumerator:String(row.secondaryToBaseNumerator||1),secondaryToBaseDenominator:String(row.secondaryToBaseDenominator||1),
      purchasePriceMinor:String(row.purchasePriceMinor||0),
      retailPriceMinor:String(row.prices?.find(price=>price.tierCode==='retail')?.amountMinor??''),
      wholesalePriceMinor:String(row.prices?.find(price=>price.tierCode==='wholesale')?.amountMinor??''),
      contractPriceMinor:String(row.prices?.find(price=>price.tierCode==='contract')?.amountMinor??''),
      description:row.description||'',imageUrl:row.imageUrl||'',
    });
    setModal('product');setError('');
  }
  function openSimple(type) { setForm({ name:'', slug:'', parentId:'', description:'', code:'', dimension:'count', symbol:'' }); setModal(type); setError(''); }
  function openAttribute(row) {
    setEditingAttribute(row || null);
    setForm({
      name:row?.name||'',
      type:row?.type||'text',
      options:(row?.options||[]).join(', '),
      unit:row?.unit||'',
      isRequired:Boolean(row?.isRequired),
    });
    setModal('attribute');
    setError('');
  }

  async function save(event) {
    event.preventDefault(); setSaving(true); setError('');
    try {
      if (modal === 'core-category') {
        const productId = getId(coreProductForCategory);
        if (!productId) throw new Error('شناسه محصول مرکزی معتبر نیست.');
        if (!coreCategoryOverride) throw new Error('برای ورود محصول، دسته‌بندی کسب‌وکار را انتخاب کنید.');
        await api.post(`/catalog/products/import-core/${productId}`, { categoryId:coreCategoryOverride });
        setModal('');
        setCoreProductForCategory(null);
        setCoreCategoryOverride('');
        setSuccess('محصول از دهات با دسته‌بندی انتخاب‌شده وارد شد.');
        await load();
        await loadCore();
        return;
      }
      if (modal === 'product') {
        const productAttributes = attributes.filter((definition)=>definition.isActive!==false).map((definition)=>{
          const value=form.attributes?.[definition.code];
          if(definition.type==='boolean')return {code:definition.code,value:Boolean(value)};
          if(value===undefined||value===null||value==='')return null;
          return {code:definition.code,value:definition.type==='number'?Number(value):value};
        }).filter(Boolean);
        const payload = {
          name: form.name, categoryId: form.categoryId, attributes:productAttributes,
          baseUnitCode: form.baseUnitCode || 'kg', purchasePriceMinor: Number(form.purchasePriceMinor || 0),
          prices: [
            ['retail',form.retailPriceMinor],
            ['wholesale',form.wholesalePriceMinor],
            ['contract',form.contractPriceMinor],
          ].filter(([,amount])=>amount!==''&&amount!==undefined).map(([tierCode,amountMinor])=>({tierCode,amountMinor:Number(amountMinor)})),
        };
        if (!payload.prices.length) throw new Error('حداقل یک سطح قیمت برای کالا تعریف کنید.');
        if (form.brandId) payload.brandId = form.brandId;
        else if (editingProduct) payload.brandId = null;
        if (form.secondaryUnitCode) {
          payload.secondaryUnitCode = form.secondaryUnitCode;
          payload.secondaryToBaseNumerator = Number(form.secondaryToBaseNumerator);
          payload.secondaryToBaseDenominator = Number(form.secondaryToBaseDenominator);
        } else if (editingProduct) payload.secondaryUnitCode = null;
        if (form.description) payload.description = form.description;
        else if (editingProduct) payload.description = null;
        if (form.imageUrl) payload.imageUrl = form.imageUrl;
        else if (editingProduct) payload.imageUrl = null;
        if (editingProduct) await api.patch(`/catalog/products/${getId(editingProduct)}`, payload);
        else await api.post('/catalog/products', payload);
      } else if (modal === 'category') {
        await api.post('/catalog/categories', { name:form.name, slug:form.slug || slugify(form.name), ...(form.parentId ? {parentId:form.parentId} : {}), ...(form.description ? {description:form.description} : {}) });
      } else if (modal === 'brand') {
        await api.post('/catalog/brands', { name:form.name, slug:form.slug || slugify(form.name), ...(form.description ? {description:form.description} : {}) });
      } else if (modal === 'unit') {
        await api.post('/units', { code:form.code, name:form.name, dimension:form.dimension, ...(form.symbol ? {symbol:form.symbol} : {}) });
      } else if (modal === 'attribute') {
        const options=form.type==='select'?String(form.options||'').split(',').map(value=>value.trim()).filter(Boolean):[];
        if(form.type==='select'&&!options.length)throw new Error('برای ویژگی انتخابی حداقل یک گزینه وارد کنید.');
        const payload={name:form.name,type:form.type,options,unit:form.type==='number'?(form.unit||null):null,isRequired:Boolean(form.isRequired)};
        if(editingAttribute)await api.patch('/catalog/attributes/'+getId(editingAttribute),payload);
        else await api.post('/catalog/attributes',payload);
      }
      setModal(''); setEditingProduct(null); setEditingAttribute(null); setSuccess('اطلاعات با موفقیت ثبت شد.'); await load();
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }

  async function archive(type, row) {
    const name = row.name || row.code;
    if (!window.confirm(`«${name}» غیرفعال شود؟`)) return;
    try {
      const id = getId(row);
      if (type === 'product') await api.delete(`/catalog/products/${id}`);
      if (type === 'category') await api.delete(`/catalog/categories/${id}`);
      if (type === 'brand') await api.delete(`/catalog/brands/${id}`);
      if (type === 'unit') await api.delete(`/units/${row.code}`);
      if (type === 'attribute') await api.delete(`/catalog/attributes/${id}`);
      setSuccess('رکورد غیرفعال شد.'); await load();
    } catch (err) { setError(err.message); }
  }

  const filteredProducts = products.filter((p) => [p.name,p.sku,p.barcode].some((v) => String(v || '').toLowerCase().includes(search.toLowerCase())));
  const columns = {
    products: [
      {key:'name',label:'نام کالا',render:(r)=><div className="person-cell"><span className="product-thumb"><Boxes size={17}/></span><div><strong>{r.name}</strong><small>{r.sku}</small></div></div>},
      {key:'category',label:'دسته‌بندی',render:(r)=>r.categoryId?.name || '—'},
      {key:'brand',label:'برند',render:(r)=>r.brandId?.name || '—'},
      {key:'attributes',label:'مشخصات',render:(r)=><div className="price-stack">{(r.attributes||[]).slice(0,3).map(item=><span key={item.code}>{item.name}: {String(item.value)}{item.unit?' '+item.unit:''}</span>)}{!r.attributes?.length&&<span className="muted-text">ثبت نشده</span>}</div>},
      {key:'unit',label:'واحد اصلی',render:(r)=>r.baseUnitCode || 'kg'},
      {key:'price',label:'سطوح قیمت',render:(r)=><div className="price-stack">{[['retail','خرده‌فروشی'],['wholesale','عمده‌فروشی'],['contract','قراردادی']].map(([code,label])=>{const price=r.prices?.find(item=>item.tierCode===code);return price?<span key={code}>{label}: {formatMoney(price.amountMinor,r.currencyCode)}</span>:null})}{!r.prices?.length&&<span className="muted-text">تعریف نشده</span>}</div>},
      {key:'marketplace',label:'وضعیت سایت دهات',render:(r)=>{if(!r.coreProductId)return <span className="muted-text">محصول محلی</span>;const sync=marketplaceSyncMap.get(getId(r));if(!sync)return <span className="muted-text">در انتظار همگام‌سازی</span>;const labels={pending:'در حال انتشار',published:'منتشر شده',disabled:'غیرفعال',skipped:'نیازمند بررسی',failed:'خطای انتشار'};return <div className="price-stack"><span className="source-pill">{labels[sync.status]||sync.status}</span>{sync.reason&&<small title={sync.reason}>{sync.reason}</small>}</div>}},
      {key:'actions',label:'عملیات',render:(r)=>can('catalog.write')?<div className="row-actions"><button className="icon-button" onClick={()=>openProduct(r)} title="ویرایش"><Pencil size={15}/></button><button className="icon-button danger-hover" onClick={()=>archive('product',r)} title="غیرفعال‌سازی"><Archive size={16}/></button></div>:'—'},
    ],
    categories: [
      {key:'name',label:'دسته‌بندی',render:(r)=><strong>{'— '.repeat(Math.max(0,Number(r.level||1)-1))}{r.name}</strong>},
      {key:'code',label:'کد دسته‌بندی',render:(r)=><strong dir="ltr">{r.code||'—'}</strong>},
      {key:'slug',label:'شناسه متنی'},
      {key:'source',label:'منبع',render:(r)=><span className="source-pill">{r.source==='core'?'دهات':'محلی'}</span>},
      {key:'actions',label:'عملیات',render:(r)=>can('catalog.write')?<button className="icon-button danger-hover" onClick={()=>archive('category',r)} title="غیرفعال‌سازی"><Archive size={16}/></button>:'—'},
    ],
    brands: [
      {key:'name',label:'نام برند',render:(r)=><strong>{r.name}</strong>},
      {key:'slug',label:'شناسه متنی'},
      {key:'source',label:'منبع',render:(r)=><span className="source-pill">{r.source==='core'?'دهات':'محلی'}</span>},
      {key:'actions',label:'عملیات',render:(r)=>can('catalog.write')?<button className="icon-button danger-hover" onClick={()=>archive('brand',r)} title="غیرفعال‌سازی"><Archive size={16}/></button>:'—'},
    ],
    units: [
      {key:'name',label:'واحد',render:(r)=><strong>{r.name}</strong>},
      {key:'code',label:'کد واحد'},
      {key:'dimension',label:'نوع اندازه‌گیری'},
      {key:'symbol',label:'نماد'},
      {key:'actions',label:'عملیات',render:(r)=>r.isSystem||!can('catalog.write')?<span className="muted-text">{r.isSystem?'استاندارد':'—'}</span>:<button className="icon-button danger-hover" onClick={()=>archive('unit',r)} title="غیرفعال‌سازی"><Archive size={16}/></button>},
    ],
    attributes: [
      {key:'name',label:'ویژگی',render:(r)=><strong>{r.name}</strong>},
      {key:'type',label:'نوع ورودی',render:(r)=>attributeTypeLabels[r.type]||r.type},
      {key:'options',label:'گزینه‌ها',render:(r)=>(r.options||[]).join('، ')||'—'},
      {key:'unit',label:'واحد',render:(r)=>r.unit||'—'},
      {key:'required',label:'الزامی',render:(r)=>r.isRequired?'بله':'خیر'},
      {key:'source',label:'نوع',render:(r)=><span className="source-pill">{r.isSystem?'استاندارد':'اختصاصی'}</span>},
      {key:'actions',label:'عملیات',render:(r)=>can('catalog.write')?<div className="row-actions"><button className="icon-button" onClick={()=>openAttribute(r)} title="ویرایش"><Pencil size={15}/></button>{!r.isSystem&&<button className="icon-button danger-hover" onClick={()=>archive('attribute',r)} title="غیرفعال‌سازی"><Archive size={16}/></button>}</div>:'—'},
    ],
  };

  async function importCoreItem(row) {
    const id=getId(row);
    if(!id)return;
    if(coreType==='products'){
      const categoryId=coreReferenceId(row.categoryId)||coreReferenceId(row.category)||coreReferenceId(row.category_id);
      if(!isMongoId(categoryId)){
        setCoreProductForCategory(row);
        setCoreCategoryOverride('');
        setModal('core-category');
        setError('');
        return;
      }
    }
    setSaving(true);setError('');
    try{
      if(coreType==='products')await api.post(`/catalog/products/import-core/${id}`,{});
      if(coreType==='categories')await api.post(`/catalog/categories/import-core/${id}`,{});
      if(coreType==='brands')await api.post(`/catalog/brands/import-core/${id}`,{});
      setSuccess(coreType==='products'?'محصول همراه با دسته‌بندی و در صورت وجود، برند مرتبط وارد شد؛ قیمت‌های کسب‌وکار را در بخش کالاها تعیین کنید.':'رکورد از کاتالوگ دهات وارد شد.');
      await load();await loadCore();
    }catch(err){
      if(coreType==='products'&&String(err.message||'').includes('دسته')){
        setCoreProductForCategory(row);
        setCoreCategoryOverride('');
        setModal('core-category');
        setError('');
      }else setError(err.message);
    }
    finally{setSaving(false);}
  }

  const coreColumns=[
    {key:'name',label:coreType==='products'?'نام محصول':coreType==='categories'?'نام دسته‌بندی':'نام برند',render:r=><strong>{r.name||'—'}</strong>},
    {key:'code',label:coreType==='products'?'کد کالا':'شناسه',render:r=>r.sku||r.slug||'—'},
    ...(coreType==='products'?[{key:'category',label:'دسته‌بندی',render:r=>r.categoryId?.name||r.category?.name||(isMongoId(coreReferenceId(r.categoryId)||coreReferenceId(r.category))?'شناسه دسته ثبت شده':'فاقد دسته‌بندی')},{key:'brand',label:'برند',render:r=>r.brandId?.name||r.brand?.name||'—'}]:[]),
    {key:'action',label:'عملیات',render:r=>{
      const id=getId(r);
      const imported=coreType==='products'?products.some(item=>String(item.coreProductId)===String(id)):coreType==='categories'?categories.some(item=>String(item.coreId)===String(id)):brands.some(item=>String(item.coreId)===String(id));
      return imported?<span className="status-pill status-paid">وارد شده</span>:can('catalog.write')?<button className="button button-small button-soft" disabled={saving} onClick={()=>importCoreItem(r)}>{coreType==='products'&&!isMongoId(coreReferenceId(r.categoryId)||coreReferenceId(r.category))?'تعیین دسته و ورود':'واردکردن'}</button>:'—';
    }},
  ];

  const action = tab==='core'?null:!can('catalog.write') ? null : tab === 'products'
    ? <button className="button button-primary" onClick={()=>openProduct()}><Plus size={16}/> کالای جدید</button>
    : tab==='attributes'
      ? <button className="button button-primary" onClick={()=>openAttribute()}><Plus size={16}/> ویژگی جدید</button>
      : <button className="button button-primary" onClick={()=>openSimple(({categories:'category',brands:'brand',units:'unit'})[tab])}><Plus size={16}/> {tab==='categories'?'دسته‌بندی جدید':tab==='brands'?'برند جدید':'واحد جدید'}</button>;

  return <>
    <PageHeader eyebrow="کاتالوگ کسب‌وکار" title="کالا و خدمات" description="کالاها، دسته‌بندی‌ها، برندها، واحدها و ویژگی‌های قابل تنظیم محصولات را مدیریت کنید." actions={action}/>
    <SuccessBanner>{success}</SuccessBanner><ErrorBanner>{error}</ErrorBanner>
    <div className="tabs-bar">{tabs.map((item)=><button key={item.id} className={tab===item.id?'tab-active':''} onClick={()=>{setTab(item.id);setSearch('');}}>{item.label}<span>{item.id==='products'?products.length:item.id==='categories'?categories.length:item.id==='brands'?brands.length:item.id==='units'?units.length:item.id==='attributes'?attributes.length:''}</span></button>)}</div>
    {tab==='core'?<>
      <div className="core-toolbar"><div className="tabs-bar core-tabs">{[{id:'products',label:'محصولات'},{id:'categories',label:'دسته‌بندی‌ها'},{id:'brands',label:'برندها'}].map(item=><button key={item.id} className={coreType===item.id?'tab-active':''} onClick={()=>setCoreType(item.id)}>{item.label}</button>)}</div><span className="muted-text">داده‌های مرجع از هسته دهات</span></div>
      <DataTable columns={coreColumns} rows={coreItems} loading={coreLoading} search={coreSearch} onSearch={setCoreSearch} empty="رکوردی در کاتالوگ مرکزی پیدا نشد."/>
    </>:<DataTable columns={columns[tab]} rows={tab==='products'?filteredProducts:tab==='categories'?categories:tab==='brands'?brands:tab==='attributes'?attributes:units} loading={loading} search={tab==='products'?search:undefined} onSearch={setSearch} empty="هنوز اطلاعاتی در این بخش ثبت نشده است."/>}
    <Modal open={Boolean(modal)} onClose={()=>{setModal('');setCoreProductForCategory(null);}} title={modal==='core-category'?'تعیین دسته‌بندی برای ورود محصول':modal==='product'?(editingProduct?'ویرایش کالا':'تعریف کالای جدید'):modal==='category'?'تعریف دسته‌بندی':modal==='brand'?'تعریف برند':modal==='attribute'?(editingAttribute?'ویرایش ویژگی':'تعریف ویژگی جدید'):'تعریف واحد کالا'} description={modal==='core-category'?'محصول مرکزی دسته‌بندی معتبر ندارد؛ دسته‌بندی متناظر در کسب‌وکار را انتخاب کنید.':'اطلاعات را مطابق ساختار کاتالوگ کسب‌وکار وارد کنید.'} size="large">
      <form className="form-layout" onSubmit={save}>
        {modal==='core-category'?<>
          <div className="form-full muted-text">
            محصول «{coreProductForCategory?.name||'بدون نام'}» در کاتالوگ دهات دسته‌بندی قابل استفاده‌ای ندارد.
            دسته‌بندی کسب‌وکار را انتخاب کنید تا محصول در این حسابداری ثبت شود؛ این انتخاب دسته‌بندی مرکزی دهات را تغییر نمی‌دهد.
          </div>
          <FormField label="دسته‌بندی کسب‌وکار" name="coreCategoryOverride" value={coreCategoryOverride} onChange={setCoreCategoryOverride} options={categoryOptions} required/>
        </>:modal==='product'?<>
          <FormField label="نام کالا" name="name" value={form.name} onChange={(v)=>update('name',v)} required/>
          <div className="form-full product-code-field"><label className="form-field" htmlFor="productSku"><span>شناسه محصول (خودکار و غیرقابل تغییر)</span><input id="productSku" value={editingProduct?.sku||'پس از ثبت محصول تولید می‌شود'} disabled readOnly/><small>کد دو رقمی دسته‌بندی + شمارنده چهار رقمی؛ نمونه: 050001</small></label></div>
          <FormField label="دسته‌بندی" name="categoryId" value={form.categoryId} onChange={(v)=>update('categoryId',v)} options={categoryOptions} required/>
          <FormField label="برند" name="brandId" value={form.brandId} onChange={(v)=>update('brandId',v)} options={brandOptions}/>
          <FormField label="واحد اصلی" name="baseUnitCode" value={form.baseUnitCode || 'kg'} onChange={updateBaseUnit} options={unitOptions}/>
          <FormField label="واحد دوم" name="secondaryUnitCode" value={form.secondaryUnitCode} onChange={(v)=>update('secondaryUnitCode',v)} options={secondaryUnitOptions}/>
          {form.secondaryUnitCode && <><FormField label="صورت نسبت تبدیل" name="secondaryToBaseNumerator" type="number" min="1" value={form.secondaryToBaseNumerator} onChange={(v)=>update('secondaryToBaseNumerator',v)}/><FormField label="مخرج نسبت تبدیل" name="secondaryToBaseDenominator" type="number" min="1" value={form.secondaryToBaseDenominator} onChange={(v)=>update('secondaryToBaseDenominator',v)}/></>}
          <FormField label="قیمت خرید (ریال)" name="purchasePriceMinor" type="number" min="0" value={form.purchasePriceMinor} onChange={(v)=>update('purchasePriceMinor',v)}/>
          <FormField label="قیمت خرده‌فروشی (ریال)" name="retailPriceMinor" type="number" min="0" value={form.retailPriceMinor} onChange={(v)=>update('retailPriceMinor',v)}/>
          <FormField label="قیمت عمده‌فروشی (ریال)" name="wholesalePriceMinor" type="number" min="0" value={form.wholesalePriceMinor} onChange={(v)=>update('wholesalePriceMinor',v)}/>
          <FormField label="قیمت قراردادی (ریال)" name="contractPriceMinor" type="number" min="0" value={form.contractPriceMinor} onChange={(v)=>update('contractPriceMinor',v)}/>
          <section className="form-full product-attributes-editor">
            <div className="product-attributes-heading"><strong>مشخصات و ویژگی‌های محصول</strong><small>ویژگی‌ها از بخش مدیریت ویژگی‌ها قابل تنظیم و توسعه هستند.</small></div>
            <div className="product-attributes-grid">
              {attributes.filter(definition=>definition.isActive!==false).map(definition=>{
                const value=form.attributes?.[definition.code]??(definition.type==='boolean'?false:'');
                if(definition.type==='boolean')return <label className="form-field product-attribute-toggle" key={definition.code}><span>{definition.name}{definition.isRequired?' *':''}</span><input type="checkbox" checked={Boolean(value)} onChange={event=>update('attributes',{...(form.attributes||{}),[definition.code]:event.target.checked})}/>{definition.unit&&<small>{definition.unit}</small>}</label>;
                return <FormField key={definition.code} label={definition.name+(definition.isRequired?' *':'')} name={'productAttribute_'+definition.code} type={definition.type==='number'?'number':'text'} value={value} onChange={next=>update('attributes',{...(form.attributes||{}),[definition.code]:definition.type==='number'?(next===''?'':Number(next)):next})} options={definition.type==='select'?(definition.options||[]).map(option=>({value:option,label:option})):undefined} hint={definition.unit||undefined}/>;
              })}
              {!attributes.length&&<div className="form-full muted-text">ویژگی‌ای تعریف نشده است. ابتدا از زبانه «ویژگی‌ها» مشخصات موردنیاز را اضافه کنید.</div>}
            </div>
          </section>
          <div className="form-full"><FormField label="آدرس تصویر" name="imageUrl" value={form.imageUrl} onChange={(v)=>update('imageUrl',v)}/></div>
          <div className="form-full"><FormField label="توضیحات" name="description" type="textarea" value={form.description} onChange={(v)=>update('description',v)}/></div>
        </>:modal==='category'?<>
          <FormField label="نام دسته‌بندی" name="name" value={form.name} onChange={(v)=>{update('name',v);if(!form.slug)update('slug',slugify(v));}} required/>
          <FormField label="شناسه متنی (Slug)" name="slug" value={form.slug} onChange={(v)=>update('slug',v)} required/>
          <FormField label="دسته‌بندی والد" name="parentId" value={form.parentId} onChange={(v)=>update('parentId',v)} options={categoryOptions.filter((option)=>categories.find((c)=>getId(c)===option.value)?.level<3)}/>
          <div className="form-full"><FormField label="توضیحات" name="description" type="textarea" value={form.description} onChange={(v)=>update('description',v)}/></div>
        </>:modal==='brand'?<>
          <FormField label="نام برند" name="name" value={form.name} onChange={(v)=>{update('name',v);if(!form.slug)update('slug',slugify(v));}} required/>
          <FormField label="شناسه متنی (Slug)" name="slug" value={form.slug} onChange={(v)=>update('slug',v)} required/>
          <div className="form-full"><FormField label="توضیحات" name="description" type="textarea" value={form.description} onChange={(v)=>update('description',v)}/></div>
        </>:modal==='attribute'?<>
          <FormField label="نام ویژگی" name="name" value={form.name} onChange={(v)=>update('name',v)} required/>
          <FormField label="نوع ورودی" name="type" value={form.type} onChange={(v)=>update('type',v)} options={[{value:'text',label:'متن'},{value:'number',label:'عدد'},{value:'select',label:'انتخاب از فهرست'},{value:'boolean',label:'بله / خیر'}]} required/>
          {form.type==='select'&&<div className="form-full"><FormField label="گزینه‌ها (با ویرگول جدا کنید)" name="options" value={form.options} onChange={(v)=>update('options',v)} placeholder="مثلاً ممتاز، درجه یک، درجه دو" required/></div>}
          {form.type==='number'&&<FormField label="واحد اندازه‌گیری (اختیاری)" name="unit" value={form.unit} onChange={(v)=>update('unit',v)} placeholder="مثلاً کیلوگرم، سانتی‌متر"/>}
          <label className="form-field product-attribute-toggle"><span>تکمیل این ویژگی برای محصول اجباری باشد</span><input type="checkbox" checked={Boolean(form.isRequired)} onChange={event=>update('isRequired',event.target.checked)}/></label>
        </>:<>
          <FormField label="کد واحد" name="code" value={form.code} onChange={(v)=>update('code',v)} required/>
          <FormField label="نام واحد" name="name" value={form.name} onChange={(v)=>update('name',v)} required/>
          <FormField label="بُعد اندازه‌گیری" name="dimension" value={form.dimension} onChange={(v)=>update('dimension',v)} options={[{value:'count',label:'تعداد'},{value:'mass',label:'جرم'},{value:'volume',label:'حجم'},{value:'length',label:'طول'},{value:'area',label:'مساحت'},{value:'time',label:'زمان'},{value:'package',label:'بسته‌بندی'},{value:'other',label:'سایر'}]} required/>
          <FormField label="نماد" name="symbol" value={form.symbol} onChange={(v)=>update('symbol',v)}/>
        </>}
        <div className="form-full"><ErrorBanner>{error}</ErrorBanner></div>
        <div className="form-actions form-full"><button type="button" className="button button-ghost" onClick={()=>{setModal('');setEditingAttribute(null);}}>انصراف</button><button className="button button-primary" disabled={saving}>{saving?'در حال ذخیره...':'ذخیره اطلاعات'}</button></div>
      </form>
    </Modal>
  </>;
}