import { LogOut, UserCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { roleLabel } from '../lib/format';

export default function Topbar() {
  const { user, logout, business } = useAuth();
  return (
    <header className="topbar">
      <div className="topbar-context">
        <span className="context-dot" />
        <span>{business?.name || business?.businessName || 'پنل مدیریت کسب‌وکار'}</span>
      </div>
      <div className="topbar-actions">
        <div className="user-chip">
          <div className="user-avatar"><UserCircle2 size={20} /></div>
          <div><strong>{user?.name || user?.username || 'کاربر'}</strong><span>{roleLabel(user?.role)}</span></div>
        </div>
        <button className="icon-button logout-button" onClick={logout} title="خروج از حساب" aria-label="خروج"><LogOut size={18} /></button>
      </div>
    </header>
  );
}