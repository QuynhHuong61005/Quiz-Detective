import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, UserPlus, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../context/AppContext';

export function AuthPage() {
  const navigate = useNavigate();
  const { setTeacherSession } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [school, setSchool] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { email, password, name, school };
      const res = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
      setTeacherSession(res.teacher, res.token);
      navigate('/library');
    } catch (err: any) {
      setError(err.message || 'Thao tác thất bại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="dossier-card p-6 bg-paper space-y-5">
        <div className="text-center space-y-1">
          <h1 className="font-display font-black text-navy text-2xl">
            {mode === 'login' ? 'Đăng nhập Giáo viên' : 'Tạo tài khoản Giáo viên'}
          </h1>
          <p className="text-sm text-slate-600">
            Lưu bộ đề riêng, chia sẻ cho đồng nghiệp và xem báo cáo lớp học.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-paper-dark">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`py-2 rounded-lg text-sm font-bold transition ${
              mode === 'login' ? 'bg-white text-navy shadow-sm' : 'text-slate-600'
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`py-2 rounded-lg text-sm font-bold transition ${
              mode === 'register' ? 'bg-white text-navy shadow-sm' : 'text-slate-600'
            }`}
          >
            Đăng ký
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-stamp-light text-stamp text-sm font-semibold">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <>
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 block">Họ và tên</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Cô Nguyễn Minh Anh"
                  className="input-field"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 mb-1 block">Trường (tùy chọn)</label>
                <input
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="THCS ..."
                  className="input-field"
                />
              </div>
            </>
          )}

          <div>
            <label className="text-xs font-bold text-slate-700 mb-1 block">Email</label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="giaovien@truong.edu.vn"
              className="input-field"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-700 mb-1 block">Mật khẩu</label>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="input-field"
            />
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {mode === 'login' ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
            {loading ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </button>
        </form>

        {mode === 'login' && (
          <div className="pt-3 border-t border-navy/10 text-center">
            <button
              type="button"
              onClick={() => {
                setEmail('giaovien@phongthamtu.vn');
                setPassword('ThamTu123!');
              }}
              className="text-xs font-bold text-amberx hover:underline inline-flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" /> Điền nhanh tài khoản giáo viên mẫu
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
