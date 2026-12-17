import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  HiOutlineHome,
  HiOutlineOfficeBuilding,
  HiOutlineDocumentText,
  HiOutlineUserGroup,
  HiOutlineShieldCheck,
  HiOutlineClipboardList,
  HiOutlineKey,
  HiOutlineTag,
  HiOutlineCog,
  HiOutlineChevronDown,
  HiOutlineInbox,
  HiOutlineCloudUpload,
  HiOutlineCurrencyRupee,
  HiOutlineCash,
  HiOutlineCreditCard,
  HiOutlineDocumentReport,
  HiOutlineLibrary,
  HiOutlineCalculator,
  HiOutlineReceiptTax,
  HiOutlineCollection,
  HiOutlineDatabase,
  HiOutlineClipboardCheck,
  HiOutlineDocumentDuplicate,
} from 'react-icons/hi';

// Sub-nav items grouped under "Billing & Accounts".
const billingItems = [
  { to: '/invoices',         label: 'Invoices',        icon: HiOutlineCurrencyRupee,  module: 'invoices' },
  { to: '/expenses',         label: 'Expenses',        icon: HiOutlineReceiptTax,     module: 'expenses' },
  { to: '/cash-bank',        label: 'Cash / Bank',     icon: HiOutlineCash,           module: 'cash_bank' },
  { to: '/bank-accounts',    label: 'Bank Accounts',   icon: HiOutlineCreditCard,     module: 'cash_bank' },
  { to: '/account-entries',  label: 'Account Entries', icon: HiOutlineLibrary,        module: 'account_entries' },
  { to: '/chart-of-accounts', label: 'Chart of Accounts', icon: HiOutlineCollection,  module: 'chart_of_accounts' },
  { to: '/loans',            label: 'Loans',           icon: HiOutlineCalculator,     module: 'loans' },
];

// Sub-nav items grouped under "Masters" (entities the operator manages day to day).
const masterItems = [
  { to: '/parties',    label: 'Parties',    icon: HiOutlineUserGroup,      module: 'parties' },
  { to: '/hospitals',  label: 'Hospitals',  icon: HiOutlineOfficeBuilding, module: 'hospitals' },
  { to: '/proposals',  label: 'Proposals',  icon: HiOutlineDocumentDuplicate, module: 'hospitals' },
  { to: '/insurance',  label: 'Insurance',  icon: HiOutlineShieldCheck,    module: 'insurance' },
  { to: '/tpa',        label: 'TPA',        icon: HiOutlineClipboardList,  module: 'tpa' },
  { to: '/references', label: 'References', icon: HiOutlineTag,            module: 'references' },
];

// Sub-nav items grouped under "Access".
const accessItems = [
  { to: '/users', label: 'Users', icon: HiOutlineUserGroup, module: 'users' },
  { to: '/roles', label: 'Roles', icon: HiOutlineKey,       module: 'roles' },
];

// Sub-nav items grouped under "Configuration" — small reference tables.
const configItems = [
  { to: '/claim-statuses',              label: 'Claim Status',           icon: HiOutlineTag,            module: 'claim_statuses' },
  { to: '/claim-document-types',        label: 'Document Types',         icon: HiOutlineDocumentText,   module: 'claim_document_types' },
  { to: '/billing-service-names',       label: 'Hospital Services',      icon: HiOutlineCollection,     module: 'billing_service_names' },
  { to: '/settings/direct-patient-billing', label: 'Direct Patient Services', icon: HiOutlineCurrencyRupee, module: 'invoices' },
  { to: '/tds-rates',                   label: 'TDS Rates',              icon: HiOutlineCalculator,     module: 'tds_rates' },
  { to: '/expense-categories',          label: 'Expense Buckets',        icon: HiOutlineCollection,     module: 'expense_categories' },
  { to: '/backup',                      label: 'Backup',                 icon: HiOutlineDatabase,       module: 'backup' },
];

const linkClass = ({ isActive }) =>
  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
    isActive
      ? 'bg-primary-600 text-white shadow-sm shadow-primary-200'
      : 'text-gray-600 hover:bg-primary-50 hover:text-primary-700'
  }`;

const subLinkClass = ({ isActive }) =>
  `flex items-center gap-3 pl-4 pr-3 py-2 rounded-lg text-sm transition-colors ${
    isActive
      ? 'bg-primary-50 text-primary-700 font-semibold'
      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700 font-medium'
  }`;

// Generic collapsible section. Top-level component so its useState survives parent re-renders.
const CollapsibleSection = ({ label, Icon, items, viewCheck, onChildClick, collapsed, onExpand }) => {
  const location = useLocation();
  const visible = items.filter((it) => viewCheck(it.module));
  // The Claims Report opened from the Invoice listing (…/reports/claims?select=1)
  // is part of the invoicing flow, so highlight "Invoices" instead of "Reports".
  const invoiceSelectFlow =
    location.pathname === '/reports/claims' &&
    new URLSearchParams(location.search).get('select') === '1';
  const itemActive = (it, routerActive) => {
    if (invoiceSelectFlow && it.to === '/invoices') return true;
    if (invoiceSelectFlow && it.to === '/reports') return false;
    return routerActive;
  };
  const isActive = items.some((it) => location.pathname === it.to || location.pathname.startsWith(it.to + '/'));
  const [open, setOpen] = useState(isActive);

  // Auto-open when the route changes to one of the children (deep-link or NavLink follow).
  useEffect(() => {
    if (isActive) setOpen(true);
  }, [isActive]);

  if (!visible.length) return null;

  return (
    <div className="pt-1">
      <button
        type="button"
        onClick={() => (collapsed ? onExpand?.() : setOpen((o) => !o))}
        data-tip={collapsed ? label : undefined}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${collapsed ? 'lg:justify-center lg:px-0' : ''} ${
          isActive ? 'bg-primary-50 text-primary-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-800'
        }`}
      >
        <Icon className="w-5 h-5 flex-shrink-0" />
        <span className={`flex-1 text-left ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
        <HiOutlineChevronDown className={`w-4 h-4 transition-transform duration-200 ${open ? 'rotate-180' : ''} ${collapsed ? 'lg:hidden' : ''}`} />
      </button>
      {open && (
        <div className={`mt-0.5 ml-3 pl-3 border-l-2 border-gray-100 space-y-0.5 ${collapsed ? 'lg:hidden' : ''}`}>
          {visible.map((it) => (
            <NavLink key={it.to} to={it.to}
              className={({ isActive: routerActive }) => subLinkClass({ isActive: itemActive(it, routerActive) })}
              onClick={onChildClick}>
              <it.icon className="w-4 h-4 flex-shrink-0" />
              {it.label}
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
};

// Small uppercase section heading between groups.
const SectionLabel = ({ children, collapsed }) => (
  <p className={`px-3 pt-4 pb-1 text-[10px] font-semibold tracking-widest uppercase text-gray-400 ${collapsed ? 'lg:hidden' : ''}`}>
    {children}
  </p>
);

const Sidebar = ({ isOpen, onClose, collapsed, onCollapse }) => {
  const { canViewModule, canManageModule, user, roleSlug } = useAuth();
  const location = useLocation();
  const isSuperAdmin = roleSlug === 'super_admin';

  // Only show a section heading when at least one item under it is visible —
  // otherwise a permission-limited user (e.g. a hospital admin/staff) sees an
  // orphaned "WORKSPACE" / "SYSTEM" label with nothing beneath it. Each check
  // mirrors the viewCheck the section's CollapsibleSection uses.
  const hasWorkspace =
    billingItems.some((it) => canViewModule(it.module)) || canViewModule('staff') || canViewModule('reports');

  // Reports is a top-level item (below Staff), not part of the Billing group.
  // The Claims Report opened from the Invoice listing (…/reports/claims?select=1)
  // belongs to the invoicing flow, so don't highlight Reports there.
  const invoiceSelectFlow =
    location.pathname === '/reports/claims' &&
    new URLSearchParams(location.search).get('select') === '1';
  const hasSystem =
    masterItems.some((it) => canManageModule(it.module)) ||
    accessItems.some((it) => canManageModule(it.module)) ||
    configItems.some((it) => canManageModule(it.module));

  // Collapsed-rail hover tooltip. Delegated on the nav (via [data-tip]) so we
  // don't wrap every item; rendered in a body portal so the nav's overflow
  // doesn't clip it.
  const [tip, setTip] = useState(null);
  useEffect(() => { if (!collapsed) setTip(null); }, [collapsed]);
  const onNavHover = (e) => {
    if (!collapsed) return;
    const el = e.target.closest?.('[data-tip]');
    const label = el?.getAttribute('data-tip');
    if (!label) { setTip(null); return; }
    const r = el.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 10 });
  };

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/30 z-20 lg:hidden" onClick={onClose} />
      )}
      <aside
        className={`fixed top-0 left-0 z-30 h-full w-64 bg-white border-r border-gray-100 flex flex-col transform transition-all duration-200 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'lg:w-16' : ''}`}
      >
        {/* Logo */}
        <div className={`flex items-center gap-3 px-5 h-16 border-b border-gray-100 flex-shrink-0 ${collapsed ? 'lg:px-2 lg:justify-center lg:gap-0' : ''}`}>
          <div className="relative flex-shrink-0">
            <div className="w-9 h-9 bg-primary-600 rounded-xl flex items-center justify-center shadow-sm shadow-primary-200">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                <rect x="5" y="2" width="14" height="18" rx="2" fill="white" fillOpacity="0.95" />
                <rect x="8" y="7"  width="8" height="1.5" rx="0.75" fill="#2563eb" />
                <rect x="8" y="11" width="6" height="1.5" rx="0.75" fill="#2563eb" />
                <rect x="8" y="15" width="4" height="1.5" rx="0.75" fill="#2563eb" />
              </svg>
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full border-2 border-white" />
          </div>
          <div className={`min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
            <h1 className="text-[15px] font-bold text-gray-900 leading-tight tracking-tight">ClaimOPTIQ</h1>
            <p className="text-[10px] text-gray-400 font-semibold tracking-widest uppercase mt-0.5">FCC ERP Suite</p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto mt-2 px-3 pb-6 space-y-0.5" onMouseOver={onNavHover} onMouseLeave={() => setTip(null)}>

          {canViewModule('dashboard') && (
            <NavLink to="/dashboard" onClick={onClose} data-tip={collapsed ? 'Dashboard' : undefined}
              className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineHome className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Dashboard</span>
            </NavLink>
          )}

          {canViewModule('claims') && (
            <NavLink to="/claims" onClick={onClose} data-tip={collapsed ? 'Claims' : undefined}
              className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineDocumentText className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Claims</span>
            </NavLink>
          )}

          {canViewModule('hospital_final_bills') && (
            <NavLink to="/hospital-final-bills" onClick={onClose} data-tip={collapsed ? 'Hospital Final Bills' : undefined}
              className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineClipboardCheck className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Hospital Final Bills</span>
            </NavLink>
          )}

          {canViewModule('document_submissions') && user?.hospital && (
            <NavLink to="/documents/upload" onClick={onClose} data-tip={collapsed ? 'Upload Document' : undefined}
              className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineCloudUpload className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Upload Document</span>
            </NavLink>
          )}
          {canViewModule('document_submissions') && !user?.hospital && (
            <NavLink to="/documents/inbox" onClick={onClose} data-tip={collapsed ? 'Document Inbox' : undefined}
              className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineInbox className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Document Inbox</span>
            </NavLink>
          )}

          {hasWorkspace && <SectionLabel collapsed={collapsed}>Workspace</SectionLabel>}

          <CollapsibleSection
            label="Billing & Accounts"
            Icon={HiOutlineCreditCard}
            items={billingItems}
            viewCheck={canViewModule}
            onChildClick={onClose}
            collapsed={collapsed}
            onExpand={onCollapse}
          />

          {canViewModule('staff') && (
            <NavLink to="/staff" onClick={onClose} data-tip={collapsed ? 'Staff' : undefined}
              className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineUserGroup className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Staff</span>
            </NavLink>
          )}

          {canViewModule('reports') && (
            <NavLink to="/reports" onClick={onClose} data-tip={collapsed ? 'Reports' : undefined}
              className={({ isActive }) => `${linkClass({ isActive: isActive && !invoiceSelectFlow })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
              <HiOutlineDocumentReport className="w-5 h-5 flex-shrink-0" />
              <span className={collapsed ? 'lg:hidden' : ''}>Reports</span>
            </NavLink>
          )}

          {hasSystem && <SectionLabel collapsed={collapsed}>System</SectionLabel>}

          <CollapsibleSection
            label="Masters"
            Icon={HiOutlineOfficeBuilding}
            items={masterItems}
            viewCheck={canManageModule}
            onChildClick={onClose}
            collapsed={collapsed}
            onExpand={onCollapse}
          />

          <CollapsibleSection
            label="Access"
            Icon={HiOutlineKey}
            items={accessItems}
            viewCheck={canManageModule}
            onChildClick={onClose}
            collapsed={collapsed}
            onExpand={onCollapse}
          />

          <CollapsibleSection
            label="Configuration"
            Icon={HiOutlineCog}
            items={configItems}
            viewCheck={canManageModule}
            onChildClick={onClose}
            collapsed={collapsed}
            onExpand={onCollapse}
          />

          {isSuperAdmin && (
            <>
              <SectionLabel collapsed={collapsed}>Admin</SectionLabel>
              {/* `end` prevents /settings from matching /settings/direct-patient-billing
                  so only one item highlights at a time. */}
              <NavLink to="/settings" end onClick={onClose} data-tip={collapsed ? 'Settings' : undefined}
                className={({ isActive }) => `${linkClass({ isActive })} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
                <HiOutlineCog className="w-5 h-5 flex-shrink-0" />
                <span className={collapsed ? 'lg:hidden' : ''}>Settings</span>
              </NavLink>
            </>
          )}
        </nav>
      </aside>
      {collapsed && tip && createPortal(
        <div
          style={{ position: 'fixed', top: tip.top, left: tip.left, transform: 'translateY(-50%)', zIndex: 60 }}
          className="hidden lg:block pointer-events-none whitespace-nowrap rounded-md bg-gray-900 text-white text-xs font-medium px-2.5 py-1.5 shadow-lg"
        >
          {tip.label}
        </div>,
        document.body,
      )}
    </>
  );
};

export default Sidebar;
