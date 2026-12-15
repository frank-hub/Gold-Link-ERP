import React from 'react';
import {
  LayoutDashboard,
  Users,
  Package,
  ShoppingCart,
  FileText,
  Handshake,
  Megaphone,
  ShieldCheck,
  UserCircle,
  LogOut,
  X,
} from 'lucide-react';
import type { AuthUser, ModuleId, UserRole } from '../types/erp';
import { canAccessModule } from '../utils/erpLogic';

interface SidebarProps {
  currentUser: AuthUser;
  activeModule: ModuleId;
  activeRole: UserRole;
  onSelectModule: (mod: ModuleId) => void;
  onSignOut: () => void;
  lowStockCount: number;
  pendingLeavesCount: number;
  overdueInvoicesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Management Overview', icon: LayoutDashboard },
  { id: 'pos', label: 'Point of Sale', icon: ShoppingCart },
  { id: 'invoicing', label: 'Invoicing & Payments', icon: FileText },
  { id: 'inventory', label: 'Inventory Control', icon: Package },
  { id: 'hr', label: 'HR & Attendance', icon: Users },
  { id: 'crm', label: 'CRM & Sales Leads', icon: Handshake },
  { id: 'marketing', label: 'Marketing Campaigns', icon: Megaphone },
  { id: 'admin', label: 'Roles & Integrations', icon: ShieldCheck },
  { id: 'profile', label: 'My Profile & Leave', icon: UserCircle },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  activeModule,
  activeRole,
  onSelectModule,
  onSignOut,
  lowStockCount,
  pendingLeavesCount,
  overdueInvoicesCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const getCountHint = (id: ModuleId): number | null => {
    if (id === 'inventory' && lowStockCount > 0) return lowStockCount;
    if (id === 'hr' && pendingLeavesCount > 0) return pendingLeavesCount;
    if (id === 'invoicing' && overdueInvoicesCount > 0) return overdueInvoicesCount;
    return null;
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
        <a
          href="#overview"
          onClick={(e) => {
            e.preventDefault();
            onSelectModule('dashboard');
            onCloseMobile();
          }}
          className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273] rounded"
          aria-label="Goldlink Fiber Solutions ERP Home"
        >
          <img
            src="/assets/aistudio/image_7b5bb30e.png"
            alt="Goldlink Fiber Solutions"
            referrerPolicy="no-referrer"
            className="h-12 w-auto object-contain"
          />
        </a>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="ERP Modules" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {/* "My Profile & Leave" is only listed for roles that cannot open the HR tab (it is a tab there) */}
        {NAV_ITEMS.filter((item) => item.id !== 'profile' || canAccessModule(activeRole, 'profile')).map((item) => {
          const Icon = item.icon;
          const allowed = canAccessModule(activeRole, item.id);
          const isActive = activeModule === item.id;
          const countHint = getCountHint(item.id);

          return (
            <button
              key={item.id}
              type="button"
              disabled={!allowed}
              onClick={() => {
                if (allowed) {
                  onSelectModule(item.id);
                  onCloseMobile();
                }
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124273] ${
                isActive
                  ? 'bg-[#124273] text-white'
                  : allowed
                  ? 'text-slate-700 hover:bg-slate-100 hover:text-[#0F233A]'
                  : 'text-slate-400 cursor-not-allowed opacity-60'
              }`}
              title={!allowed ? `Restricted for ${activeRole}` : item.label}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? 'text-[#E5AE2C]'
                      : allowed
                      ? 'text-[#1594B3]'
                      : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {countHint !== null && allowed && (
                <span
                  className={`font-mono-num text-xs font-semibold shrink-0 ${
                    isActive ? 'text-[#F5C756]' : 'text-[#9E6E08]'
                  }`}
                >
                  {countHint}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 bg-[#F8FAFC] space-y-3">
        <div>
          <div className="block text-xs font-medium text-slate-600 mb-1.5">Signed in as</div>
          <span
            data-testid="active-role"
            className="inline-flex items-center rounded-full bg-[#124273]/10 px-2.5 py-1 text-xs font-semibold text-[#124273]"
          >
            {activeRole}
          </span>
        </div>

        <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0 text-xs leading-tight">
            <div className="font-semibold text-[#0F233A] truncate">{currentUser.name}</div>
            <div className="text-slate-500 truncate">{currentUser.email}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onSignOut();
            }}
            aria-label="Sign out of Goldlink ERP"
            title="Sign Out"
            className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-[#B91C1C] transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-[264px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
