import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, BookOpen, BarChart3, Award, LogOut, User, PlusCircle, Compass } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AccessibilityBar } from './AccessibilityBar';

export function Layout({ children, hideNav = false }: { children: React.ReactNode; hideNav?: boolean }) {
  const { teacher, logout, detectiveCode } = useApp();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex flex-col">
      {!hideNav && (
        <header className="sticky top-0 z-30 bg-paper/95 backdrop-blur border-b-2 border-navy/10">
          <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <Link to="/" className="flex items-center gap-2.5 group">
              <div className="w-10 h-10 rounded-xl bg-navy text-amberx flex items-center justify-center shadow-card group-hover:scale-105 transition">
                <Search className="w-5 h-5" strokeWidth={2.5} />
              </div>
              <div className="leading-tight">
                <div className="font-display font-black text-navy text-lg tracking-tight">
                  Phòng Thám Tử
                </div>
                <div className="text-[11px] font-semibold text-amberx tracking-wide uppercase">
                  Ôn tập qua vụ án
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1.5 flex-wrap text-sm">
              <Link to="/library" className="btn-outline !py-1.5 !px-3 text-xs sm:text-sm">
                <BookOpen className="w-4 h-4" />
                <span className="hidden sm:inline">Kho đề</span>
              </Link>
              <Link to="/builder" className="btn-outline !py-1.5 !px-3 text-xs sm:text-sm">
                <PlusCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Soạn đề</span>
              </Link>
              <Link to="/solo" className="btn-outline !py-1.5 !px-3 text-xs sm:text-sm">
                <Compass className="w-4 h-4" />
                <span className="hidden sm:inline">Tự luyện</span>
              </Link>
              <Link
                to={detectiveCode ? `/detective/${detectiveCode}` : '/detective'}
                className="btn-outline !py-1.5 !px-3 text-xs sm:text-sm"
              >
                <Award className="w-4 h-4 text-amberx" />
                <span className="hidden md:inline">{detectiveCode || 'Cấp bậc'}</span>
              </Link>
              {teacher && (
                <Link to="/reports" className="btn-outline !py-1.5 !px-3 text-xs sm:text-sm">
                  <BarChart3 className="w-4 h-4 text-clue" />
                  <span className="hidden md:inline">Báo cáo</span>
                </Link>
              )}
              {teacher ? (
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/');
                  }}
                  title={`Đăng xuất (${teacher.name})`}
                  className="btn-outline !py-1.5 !px-3 text-xs sm:text-sm !border-stamp/30 !text-stamp"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden lg:inline">{teacher.name}</span>
                </button>
              ) : (
                <Link to="/auth" className="btn-primary !py-1.5 !px-3 text-xs sm:text-sm">
                  <User className="w-4 h-4" />
                  <span>Giáo viên</span>
                </Link>
              )}
            </nav>
          </div>
          <div className="max-w-6xl mx-auto px-4 pb-2 flex justify-end">
            <AccessibilityBar compact />
          </div>
        </header>
      )}
      <main className="flex-1">{children}</main>
      {!hideNav && (
        <footer className="mt-12 border-t border-navy/10 py-6 text-center text-xs text-slate-500">
          <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>Phòng Thám Tử — Học sinh không cần tạo tài khoản, không thu thập SĐT/email.</span>
            <span>PostgreSQL • Render • Supabase Ready</span>
          </div>
        </footer>
      )}
    </div>
  );
}
