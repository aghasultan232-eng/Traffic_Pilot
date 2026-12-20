import React, { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { PublicLayout } from './components/PublicLayout';
import { DashboardLayout } from './components/DashboardLayout';
import { PublicHome } from './pages/PublicHome';
import {
  AboutPage,
  ContactPage,
  FeaturesPage,
  HowItWorksPage,
  LegalPage,
  PricingPage,
} from './pages/PublicPages';
import {
  ForgotPasswordPage,
  LoginPage,
  ResetPasswordPage,
  SignupPage,
} from './pages/AuthPages';
import { DashboardOverview, MyWebsitePage } from './pages/dashboard/OverviewAndWebsite';
import { SeoAnalysisPage, WebsiteAuditPage } from './pages/dashboard/AuditAndSeo';
import { CompetitorsPage, TrafficAnalysisPage } from './pages/dashboard/TrafficAndCompetitors';
import { RecommendationsPage } from './pages/dashboard/RecommendationsAndOptimize';
import {
  AdminDashboardPage,
  AuditHistoryPage,
  IntegrationsPage,
  MembershipPage,
  SettingsPage,
  SupportPage,
} from './pages/dashboard/HistoryIntegrationsBillingAdmin';

function normalizeAppPath(rawPath: string): string {
  const trimmed = (rawPath || '/').trim();
  if (!trimmed || trimmed === '/' || trimmed === '/home' || trimmed === '/index.html') {
    return '/';
  }
  if (trimmed.length > 1 && trimmed.endsWith('/') && !trimmed.startsWith('/dashboard')) {
    return trimmed.slice(0, -1);
  }
  return trimmed;
}

function RouterContent() {
  const { user, loading } = useAuth();
  const [path, setPath] = useState<string>(() => normalizeAppPath(window.location.pathname));

  const navigate = useCallback((nextPath: string) => {
    const clean = normalizeAppPath(nextPath.startsWith('/') ? nextPath : `/${nextPath}`);
    if (window.location.pathname !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPath(clean);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPath(normalizeAppPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Protected Admin Dashboard (server-side verified via ADMIN_EMAIL)
  if (path === '/admin' || path === '/owner') {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">
          Checking administrator session...
        </div>
      );
    }

    if (!user) {
      return (
        <PublicLayout currentPath="/login" onNavigate={navigate}>
          <LoginPage onNavigate={navigate} />
        </PublicLayout>
      );
    }

    if (user.role !== 'admin') {
      return (
        <DashboardLayout currentPath="/dashboard" onNavigate={navigate}>
          <div className="max-w-lg mx-auto my-12 p-8 rounded-2xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6 text-rose-600 dark:text-rose-400" />
            </div>
            <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
              Administrator Access Required
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This page is strictly restricted to the configured Traffic Pilot administrator account.
            </p>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Return to Dashboard
            </button>
          </div>
        </DashboardLayout>
      );
    }

    return (
      <DashboardLayout currentPath="/admin" onNavigate={navigate}>
        <AdminDashboardPage />
      </DashboardLayout>
    );
  }

  // Protected Dashboard Routes
  const isDashboardRoute = path.startsWith('/dashboard');
  if (isDashboardRoute) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">
          Loading Traffic Pilot workspace...
        </div>
      );
    }

    if (!user) {
      return (
        <PublicLayout currentPath="/login" onNavigate={navigate}>
          <LoginPage onNavigate={navigate} />
        </PublicLayout>
      );
    }

    let content: React.ReactNode;
    if (path === '/dashboard' || path === '/dashboard/') {
      content = <DashboardOverview onNavigate={navigate} />;
    } else if (path === '/dashboard/website') {
      content = <MyWebsitePage onNavigate={navigate} />;
    } else if (path === '/dashboard/audit') {
      content = <WebsiteAuditPage onNavigate={navigate} />;
    } else if (path === '/dashboard/traffic') {
      content = <TrafficAnalysisPage onNavigate={navigate} />;
    } else if (path === '/dashboard/seo') {
      content = <SeoAnalysisPage onNavigate={navigate} />;
    } else if (path === '/dashboard/competitors') {
      content = <CompetitorsPage onNavigate={navigate} />;
    } else if (path === '/dashboard/recommendations' || path === '/dashboard/optimize') {
      content = <RecommendationsPage onNavigate={navigate} />;
    } else if (path === '/dashboard/history') {
      content = <AuditHistoryPage onNavigate={navigate} />;
    } else if (path === '/dashboard/integrations') {
      content = <IntegrationsPage />;
    } else if (path === '/dashboard/settings') {
      content = <SettingsPage />;
    } else if (path === '/dashboard/billing' || path === '/dashboard/membership') {
      content = <MembershipPage />;
    } else if (path === '/dashboard/support') {
      content = <SupportPage />;
    } else {
      content = <DashboardOverview onNavigate={navigate} />;
    }

    return (
      <DashboardLayout currentPath={path} onNavigate={navigate}>
        {content}
      </DashboardLayout>
    );
  }

  // Public Pages (Home '/' is the default first page)
  let resolvedPublicPath = path;
  let publicContent: React.ReactNode;
  if (path === '/' || path === '') {
    resolvedPublicPath = '/';
    publicContent = <PublicHome onNavigate={navigate} />;
  } else if (path === '/login') {
    publicContent = <LoginPage onNavigate={navigate} />;
  } else if (path === '/signup') {
    publicContent = <SignupPage onNavigate={navigate} />;
  } else if (path === '/forgot-password') {
    publicContent = <ForgotPasswordPage onNavigate={navigate} />;
  } else if (path === '/reset-password') {
    publicContent = <ResetPasswordPage onNavigate={navigate} />;
  } else if (path === '/features') {
    publicContent = <FeaturesPage onNavigate={navigate} />;
  } else if (path === '/how-it-works') {
    publicContent = <HowItWorksPage onNavigate={navigate} />;
  } else if (path === '/pricing') {
    publicContent = <PricingPage onNavigate={navigate} />;
  } else if (path === '/about') {
    publicContent = <AboutPage onNavigate={navigate} />;
  } else if (path === '/contact') {
    publicContent = <ContactPage />;
  } else if (path === '/privacy') {
    publicContent = <LegalPage type="privacy" />;
  } else if (path === '/terms') {
    publicContent = <LegalPage type="terms" />;
  } else {
    resolvedPublicPath = '/';
    publicContent = <PublicHome onNavigate={navigate} />;
  }

  return (
    <PublicLayout currentPath={resolvedPublicPath} onNavigate={navigate}>
      {publicContent}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <RouterContent />
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
