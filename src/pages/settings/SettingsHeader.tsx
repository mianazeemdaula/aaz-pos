import { useLocation } from 'react-router-dom';
import {
  Building2, FileText, Printer, ShieldCheck, ShoppingCart, Database, Users, KeyRound, Gift, Settings,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

/** Each settings page stands alone; the Setup menu is how you move between them. */
const PAGES = [
  { path: '/settings/company', label: 'Business Profile', icon: Building2, note: 'Your business name, address, tax numbers and logo.' },
  { path: '/settings/printing', label: 'Print Settings', icon: FileText, note: 'Invoice language, footer notes, QR codes and lucky-draw slips.' },
  { path: '/settings/thermal', label: 'Thermal Printer', icon: Printer, note: 'The receipt printer this till prints to.' },
  { path: '/settings/fbr', label: 'FBR Fiscal Gateway', icon: ShieldCheck, note: 'Reporting sales to FBR and fiscal invoice numbers.' },
  { path: '/settings/sales', label: 'Sales & Inventory Rules', icon: ShoppingCart, note: 'Discount limits, stock rules and how the till behaves.' },
  { path: '/settings/loyalty', label: 'Loyalty', icon: Gift, note: 'Points customers earn and redeem.' },
  { path: '/settings/database', label: 'Database Backup', icon: Database, note: 'Back up and restore the business data.' },
  { path: '/settings/user-permissions', label: 'User Permissions', icon: Users, note: 'What each user can see and change.' },
];

export function SettingsHeader() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const page = PAGES.find(p => p.path === pathname)
    ?? { label: 'Settings', icon: Settings, note: 'Global configuration.' };

  return (
    <div className="flex items-start justify-between gap-3 mb-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-gray-100 flex items-center gap-2">
          <page.icon size={18} className="text-gray-400" /> {page.label}
        </h1>
        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">{page.note}</p>
      </div>
      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-primary-300 border border-primary-200 dark:border-primary-800 rounded-full text-[11px] font-medium shrink-0">
        <KeyRound size={11} /> {user?.role === 'ADMIN' ? 'Admin' : user?.role || 'User'}
      </span>
    </div>
  );
}
