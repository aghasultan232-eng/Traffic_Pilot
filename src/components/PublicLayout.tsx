import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BrandLogo } from './BrandLogo';
import { EASE_OUT_EXPO } from './MotionPrimitives';

interface PublicLayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function PublicLayout({ currentPath, onNavigate, children }: PublicLayoutProps) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { label: 'Home', path: '/' },
    { label: 'Features', path: '/features' },
    { label: 'How It Works', path: '/how-it-works' },
    { label: 'Pricing', path: '/pricing' },
    { label: 'About', path: '/about' },
    { label: 'Contact', path: '/contact' },
  ];

  const isNavActive = (itemPath: string) => {
    if (itemPath === '/') {
      return currentPath === '/' || currentPath === '' || currentPath === '/home' || currentPath === '/index.html';
    }
    return currentPath === itemPath;
  };

  const handleNav = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    setMobileOpen(false);
    if (path === '/' && isNavActive('/')) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    onNavigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/90 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => handleNav(e, '/')}
            aria-label="Traffic Pilot home"
            className="inline-flex items-center whitespace-nowrap shrink-0"
          >
            <BrandLogo size="md" tone="auto" />
          </a>

          <nav className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navLinks.map((item) => {
              const active = isNavActive(item.path);
              return (
                <a
                  key={item.path}
                  href={item.path}
                  aria-current={active ? 'page' : undefined}
                  onClick={(e) => handleNav(e, item.path)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors hover:text-slate-950 dark:hover:text-white ${
                    active ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="public-nav-underline"
                      transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                      className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-blue-600 dark:bg-blue-400"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <>
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/admin')}
                    className="hidden md:inline-flex items-center justify-center px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Admin
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard')}
                  className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Dashboard
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="hidden md:inline-flex items-center justify-center px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/signup')}
                  className="hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Get Started
                </button>
              </>
            )}

            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-6 py-4 space-y-2"
            >
              {navLinks.map((item) => {
                const active = isNavActive(item.path);
                return (
                  <a
                    key={item.path}
                    href={item.path}
                    aria-current={active ? 'page' : undefined}
                    onClick={(e) => handleNav(e, item.path)}
                    className={`block py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'text-blue-600 dark:text-blue-400 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400'
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
                {user ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        onNavigate('/dashboard');
                      }}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 rounded-lg cursor-pointer"
                    >
                      Open Dashboard
                    </button>
                    {user.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileOpen(false);
                          onNavigate('/admin');
                        }}
                        className="w-full py-2.5 px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                      >
                        Admin Dashboard
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        onNavigate('/login');
                      }}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer"
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        onNavigate('/signup');
                      }}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 rounded-lg cursor-pointer"
                    >
                      Get Started Free
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="flex-1 overflow-x-clip">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={currentPath}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          >
            {children}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-1 space-y-3">
            <div>
              <BrandLogo size="md" tone="dark" />
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Find out why your website isn&apos;t ranking on Google. Start with a free trial
              account and contact our administrator via WhatsApp or Gmail for Premium Access.
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Platform</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <a href="/" onClick={(e) => handleNav(e, '/')} className="hover:text-white">
                  Home
                </a>
              </li>
              <li>
                <a href="/features" onClick={(e) => handleNav(e, '/features')} className="hover:text-white">
                  Features
                </a>
              </li>
              <li>
                <a href="/how-it-works" onClick={(e) => handleNav(e, '/how-it-works')} className="hover:text-white">
                  How It Works
                </a>
              </li>
              <li>
                <a href="/pricing" onClick={(e) => handleNav(e, '/pricing')} className="hover:text-white">
                  Pricing
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Account</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <a href="/login" onClick={(e) => handleNav(e, '/login')} className="hover:text-white">
                  Sign In
                </a>
              </li>
              <li>
                <a href="/signup" onClick={(e) => handleNav(e, '/signup')} className="hover:text-white">
                  Sign Up
                </a>
              </li>
              <li>
                <a href="/dashboard/billing" onClick={(e) => handleNav(e, '/dashboard/billing')} className="hover:text-white">
                  Upgrade Membership
                </a>
              </li>
              <li>
                <a href="/contact" onClick={(e) => handleNav(e, '/contact')} className="hover:text-white">
                  Contact Support
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Legal</h3>
            <ul className="space-y-2 text-sm text-slate-400">
              <li>
                <a href="/privacy" onClick={(e) => handleNav(e, '/privacy')} className="hover:text-white">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/terms" onClick={(e) => handleNav(e, '/terms')} className="hover:text-white">
                  Terms of Service
                </a>
              </li>
              <li>
                <a href="/about" onClick={(e) => handleNav(e, '/about')} className="hover:text-white">
                  About Us
                </a>
              </li>
              <li>
                <a href="/admin" onClick={(e) => handleNav(e, '/admin')} className="hover:text-white text-slate-500">
                  Admin Dashboard
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-800/80">
          <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <span>&copy; {new Date().getFullYear()} Traffic Pilot. All rights reserved.</span>
            <span>Website Ranking Diagnostics &amp; Growth Intelligence</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
