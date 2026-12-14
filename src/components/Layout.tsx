import React, { useState } from 'react';
import {
  Bell,
  Building2,
  LogOut,
  Menu,
  Package,
  Shield,
  ShieldCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import type { UserProfile } from '../lib/api.ts';

export type AppRoute =
  | 'home'
  | 'recalls'
  | 'recall-detail'
  | 'categories'
  | 'checker'
  | 'intelligence'
  | 'about'
  | 'auth'
  | 'my-products'
  | 'family'
  | 'notifications'
  | 'profile'
  | 'business'
  | 'admin';

interface LayoutProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute, params?: { recallId?: number; category?: string; query?: string; authMode?: 'login' | 'register' }) => void;
  user: UserProfile | null;
  unreadNotifications: number;
  onSignOut: () => void;
  children: React.ReactNode;
}

export function Layout({
  currentRoute,
  onNavigate,
  user,
  unreadNotifications,
  onSignOut,
  children,
}: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navClick = (route: AppRoute, params?: { authMode?: 'login' | 'register' }) => {
    setMobileMenuOpen(false);
    onNavigate(route, params);
  };

  const isWorkspaceRoute = [
    'my-products',
    'family',
    'notifications',
    'profile',
    'business',
    'admin',
  ].includes(currentRoute);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0B1F3A]">
      {/* Primary Top Navigation Bar — clean 3-zone institutional contract */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navClick('home')}
            className="flex items-center gap-2.5 text-[#0B1F3A] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
          >
            <span className="w-8 h-8 rounded-md bg-[#0B1F3A] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-[17px] font-bold tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
              Recall Intelligence
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {[
              { id: 'home' as const, label: 'Home' },
              { id: 'recalls' as const, label: 'Recalls' },
              { id: 'categories' as const, label: 'Categories' },
              { id: 'checker' as const, label: 'Product Checker' },
              { id: 'intelligence' as const, label: 'Intelligence' },
              { id: 'about' as const, label: 'About' },
            ].map((item) => {
              const active =
                currentRoute === item.id ||
                (item.id === 'recalls' && currentRoute === 'recall-detail');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navClick(item.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0B1F3A] text-[#0B1F3A] font-semibold'
                      : 'border-transparent hover:text-[#0B1F3A]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Auth / Account Actions */}
          <div className="hidden lg:flex items-center gap-4 shrink-0">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => navClick('notifications')}
                  aria-label={`Notifications (${unreadNotifications} unread)`}
                  className="relative p-2 text-slate-600 hover:text-[#0B1F3A] transition-colors rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B91C1C] text-white text-[10px] font-mono font-semibold flex items-center justify-center tabular-nums">
                      {unreadNotifications > 99 ? '99+' : unreadNotifications}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => navClick('my-products')}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    isWorkspaceRoute ? 'text-[#0B1F3A] font-semibold' : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {user.fullName}
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navClick('auth', { authMode: 'login' })}
                  className="text-sm font-medium text-slate-700 hover:text-[#0B1F3A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navClick('auth', { authMode: 'register' })}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-md hover:bg-[#16335A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create Account
                </button>
              </>
            )}
          </div>

          {/* Mobile Hamburger Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="lg:hidden p-2.5 text-[#0B1F3A] rounded-md hover:bg-slate-100"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Authenticated Secondary Workspace Bar (Consumer / Business / Admin navigation) */}
        {user && (
          <div className="hidden lg:block bg-[#F8FAFC] border-t border-slate-200">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-11 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-6">
                <button
                  type="button"
                  onClick={() => navClick('my-products')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    currentRoute === 'my-products'
                      ? 'text-[#0B1F3A] font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" aria-hidden="true" />
                  My Products
                </button>
                <button
                  type="button"
                  onClick={() => navClick('family')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    currentRoute === 'family'
                      ? 'text-[#0B1F3A] font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  Family Safety
                </button>
                <button
                  type="button"
                  onClick={() => navClick('notifications')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    currentRoute === 'notifications'
                      ? 'text-[#0B1F3A] font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                  Notifications
                  {unreadNotifications > 0 && (
                    <span className="font-mono text-[#B91C1C] font-semibold tabular-nums">
                      ({unreadNotifications})
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => navClick('profile')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    currentRoute === 'profile'
                      ? 'text-[#0B1F3A] font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  Profile
                </button>
              </div>

              <div className="flex items-center gap-5 border-l border-slate-200 pl-5">
                <button
                  type="button"
                  onClick={() => navClick('business')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    currentRoute === 'business'
                      ? 'text-[#0B1F3A] font-semibold'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Business Portal
                </button>
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => navClick('admin')}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      currentRoute === 'admin'
                        ? 'text-[#0B1F3A] font-semibold'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                    Administration
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'home' as const, label: 'Home' },
                { id: 'recalls' as const, label: 'Recalls' },
                { id: 'categories' as const, label: 'Categories' },
                { id: 'checker' as const, label: 'Product Checker' },
                { id: 'intelligence' as const, label: 'Intelligence' },
                { id: 'about' as const, label: 'About' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navClick(item.id)}
                  className={`text-left px-3 py-2.5 rounded-md text-sm font-medium ${
                    currentRoute === item.id
                      ? 'bg-[#0B1F3A] text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {user ? (
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <p className="text-xs text-slate-500 px-1">Account · {user.email}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => navClick('my-products')}
                    className="text-left px-3 py-2.5 rounded-md text-sm text-slate-700 hover:bg-slate-100"
                  >
                    My Products
                  </button>
                  <button
                    type="button"
                    onClick={() => navClick('family')}
                    className="text-left px-3 py-2.5 rounded-md text-sm text-slate-700 hover:bg-slate-100"
                  >
                    Family Safety
                  </button>
                  <button
                    type="button"
                    onClick={() => navClick('notifications')}
                    className="text-left px-3 py-2.5 rounded-md text-sm text-slate-700 hover:bg-slate-100"
                  >
                    Notifications ({unreadNotifications})
                  </button>
                  <button
                    type="button"
                    onClick={() => navClick('profile')}
                    className="text-left px-3 py-2.5 rounded-md text-sm text-slate-700 hover:bg-slate-100"
                  >
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => navClick('business')}
                    className="text-left px-3 py-2.5 rounded-md text-sm text-slate-700 hover:bg-slate-100"
                  >
                    Business Portal
                  </button>
                  {user.role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => navClick('admin')}
                      className="text-left px-3 py-2.5 rounded-md text-sm text-slate-700 hover:bg-slate-100"
                    >
                      Administration
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full mt-2 px-3 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="border-t border-slate-200 pt-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navClick('auth', { authMode: 'login' })}
                  className="flex-1 py-2.5 text-sm font-medium text-[#0B1F3A] border border-slate-300 rounded-md"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navClick('auth', { authMode: 'register' })}
                  className="flex-1 py-2.5 text-sm font-medium text-white bg-[#0B1F3A] rounded-md"
                >
                  Create Account
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1">{children}</main>

      {/* Quiet Institutional Footer */}
      <footer className="bg-white border-t border-slate-200 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 pb-8 border-b border-slate-200">
            <div className="md:col-span-2 space-y-3">
              <div className="flex items-center gap-2 text-[#0B1F3A]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span className="font-bold text-base" style={{ fontFamily: 'var(--font-display)' }}>
                  Recall Intelligence
                </span>
              </div>
              <p className="text-sm text-slate-600 max-w-md leading-relaxed">
                Collect the information. Understand the information. Match it to the people affected. Get it to them in time.
              </p>
              <p className="text-xs text-slate-500 max-w-lg leading-relaxed">
                Public safety records are aggregated from official U.S. federal agency feeds. Always consult the linked originating government notice for authoritative consumer instructions.
              </p>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#0B1F3A]">Platform</h3>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <button type="button" onClick={() => navClick('recalls')} className="hover:text-[#0B1F3A] cursor-pointer">
                    Recall Database
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('checker')} className="hover:text-[#0B1F3A] cursor-pointer">
                    Product Checker
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick('intelligence')} className="hover:text-[#0B1F3A] cursor-pointer">
                    Intelligence Center
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => navClick(user ? 'business' : 'auth')} className="hover:text-[#0B1F3A] cursor-pointer">
                    Business Portal
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-[#0B1F3A]">Official U.S. Sources</h3>
              <ul className="space-y-2 text-sm text-slate-600">
                <li>
                  <a href="https://www.cpsc.gov/Recalls" target="_blank" rel="noreferrer" className="hover:text-[#0B1F3A]">
                    CPSC Recalls
                  </a>
                </li>
                <li>
                  <a href="https://www.fda.gov/safety/recalls-market-withdrawals-safety-alerts" target="_blank" rel="noreferrer" className="hover:text-[#0B1F3A]">
                    FDA Safety Alerts
                  </a>
                </li>
                <li>
                  <a href="https://www.nhtsa.gov/recalls" target="_blank" rel="noreferrer" className="hover:text-[#0B1F3A]">
                    NHTSA Vehicle Recalls
                  </a>
                </li>
                <li>
                  <a href="https://www.fsis.usda.gov/recalls" target="_blank" rel="noreferrer" className="hover:text-[#0B1F3A]">
                    USDA FSIS Recalls
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} Recall Intelligence. Independent public safety information platform.</p>
            <p>Not affiliated with CPSC, FDA, NHTSA, or USDA. Official provenance links preserved on every record.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
