import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bell,
  CreditCard,
  Globe,
  HelpCircle,
  History,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  Moon,
  Plug,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import { EASE_OUT_EXPO } from './MotionPrimitives';
import type { NotificationItem } from '../types';

interface DashboardLayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { label: 'Overview', path: '/dashboard', icon: LayoutDashboard },
  { label: 'My Website', path: '/dashboard/website', icon: Globe },
  { label: 'Website Audit', path: '/dashboard/audit', icon: Search },
  { label: 'Traffic Analysis', path: '/dashboard/traffic', icon: TrendingUp },
  { label: 'SEO Analysis', path: '/dashboard/seo', icon: BarChart3 },
  { label: 'Competitors', path: '/dashboard/competitors', icon: Users },
  { label: 'AI Recommendations', path: '/dashboard/recommendations', icon: Lightbulb },
  { label: 'Audit History', path: '/dashboard/history', icon: History },
  { label: 'Integrations', path: '/dashboard/integrations', icon: Plug },
  { label: 'Settings', path: '/dashboard/settings', icon: Settings },
  { label: 'Billing', path: '/dashboard/billing', icon: CreditCard },
  { label: 'Help & Support', path: '/dashboard/support', icon: HelpCircle },
];

export function DashboardLayout({ currentPath, onNavigate, children }: DashboardLayoutProps) {
  const { user, quota, logout, welcomeMessage, clearWelcomeMessage } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/notifications'
      );
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore if DB unavailable
    }
  };

  useEffect(() => {
    void loadNotifications();
  }, [currentPath]);

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/mark-read', { method: 'POST' });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // ignore
    }
  };

  const activeNav =
    NAV_ITEMS.find((n) => n.path === currentPath) ||
    (currentPath === '/admin' ? { label: 'Admin Console', path: '/admin' } : NAV_ITEMS[0]);

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          aria-label="Traffic Pilot home"
          className="inline-flex items-center whitespace-nowrap"
        >
          <BrandLogo size="md" tone="dark" />
        </a>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const active = currentPath === item.path;
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate(item.path);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <item.icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        {user?.role === 'admin' && (
          <div className="pt-3 mt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onNavigate('/admin');
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                currentPath === '/admin'
                  ? 'bg-blue-600 text-white'
                  : 'text-amber-300 hover:bg-slate-900 hover:text-amber-200'
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Admin Panel</span>
            </button>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="text-xs">
          <div className="font-semibold text-white truncate">{user?.name}</div>
          <div className="text-slate-400 truncate">{user?.email}</div>
          <div className="mt-1 text-blue-400 uppercase font-mono text-[11px] flex items-center justify-between gap-2">
            <span>{user?.subscriptionPlan || 'free'} plan</span>
            {quota && (
              <span className={quota.limitReached ? 'text-amber-400' : 'text-slate-400'}>
                {quota.auditsUsed}/{quota.monthlyAuditLimit} used
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            onNavigate('/login');
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-700 hover:bg-slate-900 text-xs font-medium text-slate-200 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Log Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-slate-950 text-white border-r border-slate-800/80 shrink-0 sticky top-0 h-screen">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-950/60"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="relative w-64 bg-slate-950 text-white border-r border-slate-800 h-full z-10"
            >
              {renderSidebarNav()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 dark:text-slate-500">Workspace</span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-950 dark:text-white truncate">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                if (!notifOpen && unreadCount > 0) void markAllRead();
              }}
              aria-label="Notifications"
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/dashboard/audit')}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Website Audit
            </button>

            <AnimatePresence>
              {notifOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="absolute right-0 top-12 w-80 sm:w-96 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-lg z-50 overflow-hidden"
                >
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-950 dark:text-white">
                      Notifications &amp; Activity
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                        No notifications recorded yet.
                      </div>
                    ) : (
                      notifications.slice(0, 10).map((n) => (
                        <div key={n._id} className="p-3.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</span>
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                              {new Date(n.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          {n.details && <p className="mt-1 text-slate-600 dark:text-slate-300">{n.details}</p>}
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </header>

        {welcomeMessage && (
          <div className="mx-6 mt-5 p-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/80 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-sm text-blue-950 dark:text-blue-100 font-medium">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{welcomeMessage}</span>
            </div>
            <button
              type="button"
              onClick={clearWelcomeMessage}
              className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentPath}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
