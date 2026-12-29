import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Home, BookOpen, BarChart3, Award, LogOut, PenLine, UserRound, Compass } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AccessibilityBar } from './AccessibilityBar';

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="w-9 h-9 shrink-0" aria-hidden="true">
      <path d="M8 3h16l5 26H3z" fill="#FFCB1F" />
      <circle cx="15" cy="14.5" r="5" fill="none" stroke="#14212B" strokeWidth="2.8" />
      <path d="m18.8 18.3 4.4 4.6" stroke="#14212B" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

export function Layout({ children, hideNav = false }: { children: React.ReactNode; hideNav?: boolean }) {
  const { teacher, logout, detectiveCode } = useApp();
  const navigate = useNavigate();

  const links = [
    { to: '/library', label: 'Kho đề', icon: BookOpen },
    { to: '/builder', label: 'Soạn đề', icon: PenLine },
    { to: '/solo', label: 'Tự luyện', icon: Compass },
    { to: detectiveCode ? `/detective/${detectiveCode}` : '/detective', label: 'Cấp bậc', icon: Award },
  ];

  if (hideNav) {
    return (
      <div className="min-h-screen flex flex-col">
        <main className="flex-1">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pb-16 md:pb-0">
      <header className="sticky top-0 z-30 bg-navy text-white">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <Logo />
            <span className="font-display font-bold text-xl sm:text-2xl leading-none">Phòng Thám Tử</span>
          </Link>

          <nav className="hidden md:flex items-stretch h-full gap-1 text-sm font-semibold" aria-label="Chính">
            {[...links, ...(teacher ? [{ to: '/reports', label: 'Báo cáo', icon: BarChart3 }] : [])].map((l) => (
              <NavLink
                key={l.label}
                to={l.to}
                className={({ isActive }) =>
                  `flex items-center px-2 lg:px-3 whitespace-nowrap border-b-4 border-t-4 border-t-transparent transition ${
                    isActive ? 'border-b-marker text-white' : 'border-b-transparent text-slate-300 hover:text-white'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <AccessibilityBar compact />
            {teacher ? (
              <>
                <Link to="/reports" className="md:hidden p-2 rounded-lg hover:bg-white/10" aria-label="Báo cáo">
                  <BarChart3 className="w-5 h-5" />
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/');
                  }}
                  title={`Đăng xuất (${teacher.name})`}
                  aria-label={`Đăng xuất (${teacher.name})`}
                  className="inline-flex items-center gap-2 p-2 rounded-lg text-sm font-semibold hover:bg-white/10"
                >
                  <span className="hidden lg:inline">{teacher.name}</span>
                  <LogOut className="w-5 h-5" />
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                aria-label="Giáo viên đăng nhập"
                className="btn-amber !px-2.5 lg:!px-3 !py-2 text-sm whitespace-nowrap"
              >
                <UserRound className="w-5 h-5 lg:hidden" />
                <span className="hidden lg:inline">Giáo viên đăng nhập</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="mt-14 border-t border-navy/15 py-6 text-sm text-slate-600">
        <div className="max-w-6xl mx-auto px-4">
          Học sinh không cần tạo tài khoản. Phòng Thám Tử không thu thập số điện thoại hay email của học sinh.
        </div>
      </footer>

      {/* Phone navigation: labelled and within thumb reach */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-paper border-t border-navy/20 grid grid-cols-5 pb-[env(safe-area-inset-bottom)]"
        aria-label="Chính"
      >
        {[{ to: '/', label: 'Trang chủ', icon: Home }, ...links].map((l) => (
          <NavLink
            key={l.label}
            to={l.to}
            end={l.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-xs font-semibold border-t-4 ${
                isActive ? 'border-marker text-navy' : 'border-transparent text-slate-600'
              }`
            }
          >
            <l.icon className="w-5 h-5" />
            <span className="whitespace-nowrap">{l.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
