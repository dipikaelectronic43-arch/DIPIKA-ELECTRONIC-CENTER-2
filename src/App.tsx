import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  CloudOff,
  FileText,
  HardDriveDownload,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  Settings,
  Sun,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { AuthScreen, PWAInstallButton } from './components/ui/AuthScreen';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { GlobalSearch } from './components/ui/GlobalSearch';
import { InvoicePreviewModal } from './components/ui/InvoicePreviewModal';
import { Modal } from './components/ui/Modal';
import { PinLockScreen } from './components/ui/PinLockScreen';
import { BackupView, SettingsView } from './components/views/BackupSettingsView';
import { BillsView, CalendarView } from './components/views/BillsCalendarView';
import { DashboardView } from './components/views/DashboardView';
import { CashBankView, IncomeExpenseView } from './components/views/FinanceView';
import { ImportsView } from './components/views/ImportsView';
import { InventoryView } from './components/views/InventoryView';
import { PartiesView } from './components/views/PartiesView';
import { ReportsView } from './components/views/ReportsView';
import { SalesView } from './components/views/SalesView';
import { WhatsAppView } from './components/views/WhatsAppView';
import { useBusinessData } from './hooks/useBusinessData';
import { useNepalClock } from './hooks/useNepalClock';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { setActiveWhatsAppConfig } from './lib/contacts';
import { saveSettings } from './lib/dataService';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import { formatBsDate } from './lib/nepaliCalendar';
import { AppRoute, SalesInvoice, ThemeMode } from './types/business';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'customers', label: 'Customers', icon: UserCheck },
      { id: 'suppliers', label: 'Suppliers', icon: Truck },
    ],
  },
  {
    title: 'Operations',
    items: [
      { id: 'imports', label: 'Imports', icon: ArrowDownLeft },
      { id: 'sales', label: 'Sales & Bills', icon: Receipt },
      { id: 'parties', label: 'All Parties', icon: Users },
      { id: 'inventory', label: 'Inventory', icon: Package },
    ],
  },
  {
    title: 'Finance',
    items: [
      { id: 'income', label: 'Income', icon: ArrowUpRight },
      { id: 'expenses', label: 'Expenses', icon: Wallet },
      { id: 'cash_bank', label: 'Cash & Bank', icon: Landmark },
      { id: 'bills', label: 'Bills Vault', icon: FileText },
    ],
  },
  {
    title: 'Tools',
    items: [
      { id: 'calendar', label: 'AD/BS Calendar', icon: Calendar },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
      { id: 'backup', label: 'Backup & Restore', icon: HardDriveDownload },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Dashboard',
  customers: 'Customer Dashboard',
  suppliers: 'Supplier Dashboard',
  imports: 'Imports & Purchases',
  sales: 'Sales & Billing',
  parties: 'Parties',
  inventory: 'Product Inventory',
  income: 'Income',
  expenses: 'Expenses',
  cash_bank: 'Cash & Bank',
  bills: 'Bills & Document Vault',
  calendar: 'AD / BS Calendar',
  reports: 'Financial Reports',
  whatsapp: 'WhatsApp Connect',
  backup: 'Backup & Restore',
  settings: 'Settings',
};

const MOBILE_TABS: NavItem[] = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'imports', label: 'Imports', icon: ArrowDownLeft },
  { id: 'sales', label: 'Sales', icon: Receipt },
  { id: 'parties', label: 'Parties', icon: Users },
];

const QUICK_ACTIONS: { id: string; label: string; desc: string; icon: React.ComponentType<{ className?: string }>; route: AppRoute; autoOpen?: boolean }[] = [
  { id: 'sales', label: 'New Sales Bill', desc: 'Create PAN/VAT invoice & PDF', icon: Receipt, route: 'sales', autoOpen: true },
  { id: 'imports', label: 'New Import Bill', desc: 'Purchase stock & allocate cost', icon: ArrowDownLeft, route: 'imports', autoOpen: true },
  { id: 'expenses', label: 'Add Expense', desc: 'Record operating expense', icon: Wallet, route: 'expenses', autoOpen: true },
  { id: 'income', label: 'Add Income', desc: 'Record other business income', icon: ArrowUpRight, route: 'income', autoOpen: true },
  { id: 'customers', label: 'Customers', desc: 'Customer ledger & receipts', icon: UserCheck, route: 'customers' },
  { id: 'suppliers', label: 'Suppliers', desc: 'Supplier payables & payments', icon: Truck, route: 'suppliers' },
  { id: 'inventory', label: 'Inventory', desc: 'Products & stock adjustments', icon: Package, route: 'inventory' },
  { id: 'cash_bank', label: 'Cash & Bank', desc: 'Accounts & internal transfers', icon: Landmark, route: 'cash_bank' },
];

function getInitialTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem('dipika_theme');
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function BusinessApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [autoOpenTarget, setAutoOpenTarget] = useState<AppRoute | null>(null);
  const [searchSeed, setSearchSeed] = useState<{ route: AppRoute; query: string; nonce: number } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<SalesInvoice | null>(null);

  const handleNavigateWithSearch = useCallback((target: AppRoute, query: string) => {
    setRoute(target);
    setSearchSeed((prev) => ({ route: target, query, nonce: (prev?.nonce || 0) + 1 }));
    setMoreOpen(false);
  }, []);

  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [manualThemeSet, setManualThemeSet] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(false);

  const now = useNepalClock();
  const isOnline = useOnlineStatus();
  const { data, loading, syncing } = useBusinessData(user);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthChecking(false);
      if (!u) {
        setPinUnlocked(false);
        setRoute('dashboard');
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('dipika_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!manualThemeSet && data.settings?.theme && (data.settings.theme === 'dark' || data.settings.theme === 'light')) {
      setTheme(data.settings.theme);
    }
  }, [data.settings?.theme, manualThemeSet]);

  useEffect(() => {
    setActiveWhatsAppConfig(data.settings?.whatsappConfig);
  }, [data.settings?.whatsappConfig]);

  const handleToggleTheme = useCallback(
    (next: ThemeMode) => {
      setManualThemeSet(true);
      setTheme(next);
      if (user?.uid) {
        void saveSettings(user.uid, { theme: next }).catch(() => {
          // theme already persisted locally
        });
      }
    },
    [user?.uid]
  );

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in was cancelled. Please try again when ready.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in right now.');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setMoreOpen(false);
    setPinUnlocked(false);
    await signOutUser();
  };

  const navigate = useCallback((target: AppRoute) => {
    setRoute(target);
    setMoreOpen(false);
    setQuickAddOpen(false);
  }, []);

  const handleOpenQuickAdd = useCallback((action: string) => {
    const match = QUICK_ACTIONS.find((a) => a.id === action || a.route === action);
    if (match) {
      setRoute(match.route);
      if (match.autoOpen) setAutoOpenTarget(match.route);
    } else {
      setQuickAddOpen(true);
    }
  }, []);

  const clearAutoOpen = useCallback(() => {
    setAutoOpenTarget(null);
  }, []);

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <div className="text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-xl bg-blue-700 text-white flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Loading Dipika Electronic Center…
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onSignIn={handleSignIn} isSigningIn={isSigningIn} error={authError} />;
  }

  if (loading && !data.settings) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0B1120]">
        <div className="text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-blue-700 dark:text-blue-400 animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Syncing your business data…
          </p>
        </div>
      </div>
    );
  }

  if (data.settings?.pinHash && !pinUnlocked) {
    return (
      <PinLockScreen
        expectedHash={data.settings.pinHash}
        businessName={data.settings.businessName || 'Dipika Electronic Center'}
        onUnlock={() => setPinUnlocked(true)}
      />
    );
  }

  const businessName = data.settings?.businessName || 'Dipika Electronic Center';
  const userLabel = user.displayName || user.email || 'Owner';
  const userInitial = userLabel.charAt(0).toUpperCase();

  const renderView = () => {
    switch (route) {
      case 'dashboard':
        return (
          <DashboardView
            uid={user.uid}
            data={data}
            now={now}
            onNavigate={navigate}
            onOpenQuickAdd={handleOpenQuickAdd}
            onPreviewInvoice={setPreviewInvoice}
          />
        );
      case 'customers':
        return (
          <PartiesView
            key="customers"
            uid={user.uid}
            data={data}
            now={now}
            initialMode="customer"
            initialSearch={searchSeed?.route === 'customers' ? searchSeed.query : undefined}
            searchNonce={searchSeed?.route === 'customers' ? searchSeed.nonce : undefined}
            onOpenWhatsApp={() => navigate('whatsapp')}
            onPreviewInvoice={setPreviewInvoice}
          />
        );
      case 'suppliers':
        return (
          <PartiesView
            key="suppliers"
            uid={user.uid}
            data={data}
            now={now}
            initialMode="supplier"
            initialSearch={searchSeed?.route === 'suppliers' ? searchSeed.query : undefined}
            searchNonce={searchSeed?.route === 'suppliers' ? searchSeed.nonce : undefined}
            onOpenWhatsApp={() => navigate('whatsapp')}
            onPreviewInvoice={setPreviewInvoice}
          />
        );
      case 'parties':
        return (
          <PartiesView
            key="parties"
            uid={user.uid}
            data={data}
            now={now}
            initialMode="all"
            initialSearch={searchSeed?.route === 'parties' ? searchSeed.query : undefined}
            searchNonce={searchSeed?.route === 'parties' ? searchSeed.nonce : undefined}
            onOpenWhatsApp={() => navigate('whatsapp')}
            onPreviewInvoice={setPreviewInvoice}
          />
        );
      case 'imports':
        return (
          <ImportsView
            uid={user.uid}
            data={data}
            now={now}
            autoOpenNew={autoOpenTarget === 'imports'}
            onAutoOpenHandled={clearAutoOpen}
            initialSearch={searchSeed?.route === 'imports' ? searchSeed.query : undefined}
            searchNonce={searchSeed?.route === 'imports' ? searchSeed.nonce : undefined}
            onOpenWhatsApp={() => navigate('whatsapp')}
          />
        );
      case 'sales':
        return (
          <SalesView
            uid={user.uid}
            data={data}
            now={now}
            autoOpenNew={autoOpenTarget === 'sales'}
            onAutoOpenHandled={clearAutoOpen}
            initialSearch={searchSeed?.route === 'sales' ? searchSeed.query : undefined}
            searchNonce={searchSeed?.route === 'sales' ? searchSeed.nonce : undefined}
            onPreviewInvoice={setPreviewInvoice}
            onOpenWhatsApp={() => navigate('whatsapp')}
          />
        );
      case 'inventory':
        return (
          <InventoryView
            uid={user.uid}
            data={data}
            now={now}
            initialSearch={searchSeed?.route === 'inventory' ? searchSeed.query : undefined}
            searchNonce={searchSeed?.route === 'inventory' ? searchSeed.nonce : undefined}
          />
        );
      case 'income':
        return (
          <IncomeExpenseView
            key="income"
            uid={user.uid}
            data={data}
            now={now}
            mode="income"
            autoOpenNew={autoOpenTarget === 'income'}
            onAutoOpenHandled={clearAutoOpen}
          />
        );
      case 'expenses':
        return (
          <IncomeExpenseView
            key="expenses"
            uid={user.uid}
            data={data}
            now={now}
            mode="expenses"
            autoOpenNew={autoOpenTarget === 'expenses'}
            onAutoOpenHandled={clearAutoOpen}
          />
        );
      case 'cash_bank':
        return <CashBankView uid={user.uid} data={data} now={now} />;
      case 'bills':
        return <BillsView uid={user.uid} data={data} now={now} />;
      case 'calendar':
        return <CalendarView data={data} now={now} />;
      case 'reports':
        return <ReportsView data={data} now={now} />;
      case 'whatsapp':
        return <WhatsAppView uid={user.uid} data={data} now={now} />;
      case 'backup':
        return <BackupView uid={user.uid} data={data} now={now} />;
      case 'settings':
        return (
          <SettingsView
            uid={user.uid}
            data={data}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onNavigate={navigate}
          />
        );
      default:
        return null;
    }
  };

  const isMoreRouteActive = !MOBILE_TABS.some((t) => t.id === route);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 no-print">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 shrink-0">
          {data.settings?.logoDataUrl ? (
            <img
              src={data.settings.logoDataUrl}
              alt={businessName}
              className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{businessName}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">My Business Manager</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-bold shrink-0">
              {userInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{userLabel}</p>
              {user.email && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-3 pt-safe no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden flex items-center gap-2 min-w-0">
              {data.settings?.logoDataUrl ? (
                <img
                  src={data.settings.logoDataUrl}
                  alt={businessName}
                  className="w-7 h-7 rounded-lg object-cover shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5" />
                </div>
              )}
              <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-[160px]">
                {businessName}
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-4 min-w-0">
              <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {ROUTE_TITLES[route]}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                {formatBsDate(now.bs)} BS · {now.adIso} AD
              </span>
            </div>
          </div>

          <GlobalSearch
            data={data}
            onNavigateWithSearch={handleNavigateWithSearch}
            onPreviewInvoice={setPreviewInvoice}
          />

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                <CloudOff className="w-3.5 h-3.5" />
                Offline
              </span>
            ) : syncing ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Syncing
              </span>
            ) : (
              <span className="hidden sm:inline text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">
                {now.bsIso} BS
              </span>
            )}

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() => handleToggleTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label="Toggle light or dark mode"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 lg:px-6 py-5 pb-24 lg:pb-8">
          {renderView()}
        </main>
      </div>

      {/* Prominent Floating Quick-Add Button */}
      <button
        type="button"
        onClick={() => setQuickAddOpen(true)}
        aria-label="Quick add transaction"
        className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-30 w-13 h-13 rounded-2xl bg-blue-700 hover:bg-blue-800 active:scale-95 text-white shadow-lg flex items-center justify-center transition-all no-print"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 pb-safe no-print">
        <div className="grid grid-cols-5 h-16">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = route === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigate(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-blue-700 dark:text-blue-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
              isMoreRouteActive
                ? 'text-blue-700 dark:text-blue-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Quick Add Sheet */}
      <Modal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        title="Quick Add"
        subtitle="Create a transaction or jump straight to a ledger"
        maxWidthClass="max-w-md"
      >
        <div className="grid grid-cols-2 gap-2.5">
          {QUICK_ACTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuickAddOpen(false);
                  setRoute(item.route);
                  if (item.autoOpen) setAutoOpenTarget(item.route);
                }}
                className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 hover:border-blue-400 dark:hover:border-blue-700 text-left transition-colors"
              >
                <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-2">
                  <Icon className="w-4 h-4" />
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">{item.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {item.desc}
                </p>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Mobile More Menu Sheet */}
      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More Modules"
        subtitle={`${formatBsDate(now.bs)} BS · ${now.adIso} AD`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                {group.title}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = route === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-400 font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      </Modal>

      {/* Sales Invoice Preview & PDF Share Modal */}
      <InvoicePreviewModal
        invoice={previewInvoice}
        parties={data.parties}
        whatsappConfig={data.settings?.whatsappConfig}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BusinessApp />
    </ErrorBoundary>
  );
}
