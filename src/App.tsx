import React, { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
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
import { AuthPages } from './pages/AuthPages';
import { DashboardOverview, MyWebsitePage } from './pages/dashboard/OverviewAndWebsite';
import { SeoAnalysisPage, WebsiteAuditPage } from './pages/dashboard/AuditAndSeo';
import { CompetitorsPage, TrafficAnalysisPage } from './pages/dashboard/TrafficAndCompetitors';
import { RecommendationsPage } from './pages/dashboard/RecommendationsAndOptimize';
import {
  AdminPanelPage,
  AuditHistoryPage,
  BillingPage,
  IntegrationsPage,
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

  const isDashboardRoute = path.startsWith('/dashboard') || path === '/admin';

  // Protect private dashboard & admin routes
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
          <AuthPages mode="login" onNavigate={navigate} />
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
      content = <AuditHistoryPage />;
    } else if (path === '/dashboard/integrations') {
      content = <IntegrationsPage />;
    } else if (path === '/dashboard/settings') {
      content = <SettingsPage />;
    } else if (path === '/dashboard/billing') {
      content = <BillingPage />;
    } else if (path === '/dashboard/support') {
      content = <SupportPage />;
    } else if (path === '/admin') {
      content = <AdminPanelPage />;
    } else {
      content = <DashboardOverview onNavigate={navigate} />;
    }

    return (
      <DashboardLayout currentPath={path} onNavigate={navigate}>
        {content}
      </DashboardLayout>
    );
  }

  // Public Pages (no authentication required; Home '/' is the default first page)
  let resolvedPublicPath = path;
  let publicContent: React.ReactNode;
  if (path === '/' || path === '') {
    resolvedPublicPath = '/';
    publicContent = <PublicHome onNavigate={navigate} />;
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
  } else if (path === '/login') {
    publicContent = <AuthPages mode="login" onNavigate={navigate} />;
  } else if (path === '/signup') {
    publicContent = <AuthPages mode="signup" onNavigate={navigate} />;
  } else if (path === '/verify-email') {
    publicContent = <AuthPages mode="verify-email" onNavigate={navigate} />;
  } else if (path === '/reset-password') {
    publicContent = <AuthPages mode="reset-password" onNavigate={navigate} />;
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
