import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { apiFetch, type NotificationPrefs, type UserProfile } from './lib/api.ts';
import { auth, signOutFirebase } from './lib/firebase.ts';
import { Layout, type AppRoute } from './components/Layout.tsx';
import { HomeView } from './components/HomeView.tsx';
import { RecallsView } from './components/RecallsView.tsx';
import { RecallDetailView } from './components/RecallDetailView.tsx';
import { CategoriesView } from './components/CategoriesView.tsx';
import { ProductCheckerView } from './components/ProductCheckerView.tsx';
import { IntelligenceView } from './components/IntelligenceView.tsx';
import { AboutView } from './components/AboutView.tsx';
import {
  AuthView,
  FamilySafetyView,
  MyProductsView,
  NotificationsView,
  ProfileView,
} from './components/AccountWorkspace.tsx';
import { BusinessPortalView } from './components/BusinessPortalView.tsx';
import { AdminConsoleView } from './components/AdminConsoleView.tsx';

interface MeResponse {
  user: UserProfile | null;
  unreadNotifications: number;
  preferences?: NotificationPrefs | null;
  canClaimInitialAdmin: boolean;
  adminCodeConfigured: boolean;
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [selectedRecallId, setSelectedRecallId] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>(undefined);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [preferences, setPreferences] = useState<NotificationPrefs | null>(null);
  const [canClaimInitialAdmin, setCanClaimInitialAdmin] = useState(false);
  const [adminCodeConfigured, setAdminCodeConfigured] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const me = await apiFetch<MeResponse>('/api/auth/me');
      setUser(me.user);
      setUnreadNotifications(me.unreadNotifications ?? 0);
      setPreferences(me.preferences ?? null);
      setCanClaimInitialAdmin(Boolean(me.canClaimInitialAdmin));
      setAdminCodeConfigured(Boolean(me.adminCodeConfigured));
    } catch {
      setUser(null);
      setUnreadNotifications(0);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, () => {
      void refreshSession();
    });
    return () => unsubscribe();
  }, [refreshSession]);

  const handleNavigate = useCallback(
    (
      nextRoute: AppRoute,
      params?: {
        recallId?: number;
        category?: string;
        query?: string;
        authMode?: 'login' | 'register';
      },
    ) => {
      if (params?.recallId !== undefined) setSelectedRecallId(params.recallId);
      if (params?.category !== undefined) setSelectedCategory(params.category);
      else if (nextRoute === 'categories') setSelectedCategory(undefined);
      if (params?.query !== undefined) setSearchQuery(params.query);
      else if (nextRoute === 'recalls' && !params?.query) setSearchQuery('');
      if (params?.authMode) setAuthMode(params.authMode);

      setRoute(nextRoute);
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [],
  );

  const handleSignOut = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // continue sign out
    }
    try {
      if (auth.currentUser) await signOutFirebase();
    } catch {
      // continue
    }
    setUser(null);
    setUnreadNotifications(0);
    setRoute('home');
  };

  const renderAuthRequiredGate = (targetLabel: string) => (
    <div className="max-w-lg mx-auto px-4 py-16">
      <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-[#0B1F3A]">Sign In Required for {targetLabel}</h1>
        <p className="text-sm text-slate-600">
          Create a free account or sign in to access private product monitoring, family safety sharing, and business compliance workspaces.
        </p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => handleNavigate('auth', { authMode: 'login' })}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-md cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('auth', { authMode: 'register' })}
            className="px-4 py-2 text-sm font-semibold text-[#0B1F3A] border border-slate-300 rounded-md cursor-pointer"
          >
            Create Account
          </button>
        </div>
      </div>
    </div>
  );

  const renderView = () => {
    switch (route) {
      case 'home':
        return <HomeView user={user} onNavigate={handleNavigate} />;
      case 'recalls':
        return (
          <RecallsView
            initialQuery={searchQuery}
            initialCategory={selectedCategory}
            onNavigate={handleNavigate}
          />
        );
      case 'recall-detail':
        return selectedRecallId ? (
          <RecallDetailView recallId={selectedRecallId} onNavigate={handleNavigate} />
        ) : (
          <RecallsView onNavigate={handleNavigate} />
        );
      case 'categories':
        return (
          <CategoriesView
            selectedSlug={selectedCategory}
            onSelectCategory={(slug) => setSelectedCategory(slug)}
            onNavigate={handleNavigate}
          />
        );
      case 'checker':
        return <ProductCheckerView user={user} onNavigate={handleNavigate} />;
      case 'intelligence':
        return <IntelligenceView onNavigate={handleNavigate} />;
      case 'about':
        return <AboutView onNavigate={handleNavigate} />;
      case 'auth':
        return (
          <AuthView
            initialMode={authMode}
            onAuthSuccess={async () => {
              await refreshSession();
              setRoute('my-products');
            }}
          />
        );
      case 'my-products':
        if (!authReady) return null;
        return user ? (
          <MyProductsView onRefreshHeader={refreshSession} onNavigate={handleNavigate} />
        ) : (
          renderAuthRequiredGate('My Products')
        );
      case 'family':
        if (!authReady) return null;
        return user ? <FamilySafetyView /> : renderAuthRequiredGate('Family Safety');
      case 'notifications':
        if (!authReady) return null;
        return user ? (
          <NotificationsView onRefreshHeader={refreshSession} onNavigate={handleNavigate} />
        ) : (
          renderAuthRequiredGate('Notification Center')
        );
      case 'profile':
        if (!authReady) return null;
        return user ? (
          <ProfileView
            user={user}
            preferences={preferences}
            canClaimInitialAdmin={canClaimInitialAdmin}
            adminCodeConfigured={adminCodeConfigured}
            onRefreshHeader={refreshSession}
            onAccountDeleted={async () => {
              await handleSignOut();
            }}
          />
        ) : (
          renderAuthRequiredGate('Profile & Preferences')
        );
      case 'business':
        if (!authReady) return null;
        return user ? (
          <BusinessPortalView user={user} onNavigate={handleNavigate} />
        ) : (
          renderAuthRequiredGate('Business Portal')
        );
      case 'admin':
        if (!authReady) return null;
        if (!user) return renderAuthRequiredGate('Administration');
        if (user.role !== 'admin') {
          return (
            <div className="max-w-lg mx-auto px-4 py-16">
              <div className="bg-white border border-red-200 rounded-md p-8 text-center space-y-3">
                <h1 className="text-xl font-bold text-[#B91C1C]">Administrator Access Required</h1>
                <p className="text-sm text-slate-600">
                  Your current account role ({user.role}) is not authorized to access administration tools.
                </p>
              </div>
            </div>
          );
        }
        return <AdminConsoleView />;
      default:
        return <HomeView user={user} onNavigate={handleNavigate} />;
    }
  };

  return (
    <Layout
      currentRoute={route}
      onNavigate={handleNavigate}
      user={user}
      unreadNotifications={unreadNotifications}
      onSignOut={handleSignOut}
    >
      {renderView()}
    </Layout>
  );
}
