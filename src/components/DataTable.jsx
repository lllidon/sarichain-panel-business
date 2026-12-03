import { Search } from 'lucide-react';

export default function DataTable({ columns, rows = [], rowKey = '_id', loading = false, empty = 'موردی برای نمایش وجود ندارد.', search, onSearch, actions }) {
  return (
    <div className="table-card">
      {(search !== undefined || actions) && <div className="table-toolbar">
        {search !== undefined && <label className="table-search"><Search size={16} /><input value={search} onChange={(event) => onSearch?.(event.target.value)} placeholder="جستجو..." /></label>}
        {actions}
      </div>}
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={columns.length} className="table-message"><span className="spinner" />در حال دریافت اطلاعات...</td></tr>
              : rows.length === 0 ? <tr><td colSpan={columns.length} className="table-message">{empty}</td></tr>
                : rows.map((row, index) => <tr key={row[rowKey] || row.id || index}>
                  {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : (row[column.key] ?? '—')}</td>)}
                </tr>)}
          </tbody>
        </table>
      </div>
      <div className="table-foot"><span>{new Intl.NumberFormat('fa-IR').format(rows.length)} مورد نمایش داده شده</span><span>اطلاعات از سرور کسب‌وکار</span></div>
    </div>
  );
}