import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Download, Trash2, AlertTriangle, Users, CheckCircle2 } from 'lucide-react';
import type { ReportData } from '@shared/types';
import { apiFetch, getStoredToken } from '../lib/api';
import { useApp } from '../context/AppContext';
import { MathText } from '../components/MathText';

export function ReportsPage() {
  const { teacher } = useApp();
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSessions = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ sessions: any[] }>('/api/reports/sessions');
      setSessions(res.sessions);
      if (res.sessions[0] && !selectedId) setSelectedId(res.sessions[0].id);
    } catch {
      setSessions([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (teacher) loadSessions();
  }, [teacher]);

  useEffect(() => {
    if (!selectedId) {
      setReport(null);
      return;
    }
    apiFetch<{ report: ReportData }>(`/api/reports/sessions/${selectedId}`)
      .then((res) => setReport(res.report))
      .catch(() => setReport(null));
  }, [selectedId]);

  if (!teacher) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-center space-y-4">
        <div className="dossier-card p-8 bg-paper space-y-3">
          <h1 className="font-display font-black text-navy text-2xl">Báo cáo sau ván chơi</h1>
          <p className="text-sm text-slate-600">Vui lòng đăng nhập tài khoản giáo viên để xem và xuất báo cáo lớp học.</p>
          <Link to="/auth" className="btn-primary">Đăng nhập giáo viên</Link>
        </div>
      </div>
    );
  }

  const handleDownloadCsv = async () => {
    if (!report) return;
    const token = getStoredToken();
    const res = await fetch(`/api/reports/sessions/${report.sessionId}/csv`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-${report.roomCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteSession = async (id: string) => {
    if (!window.confirm('Xóa toàn bộ dữ liệu học sinh của phiên chơi này?')) return;
    await apiFetch(`/api/reports/sessions/${id}`, { method: 'DELETE' });
    setSelectedId('');
    setReport(null);
    loadSessions();
  };

  const handleDeleteAll = async () => {
    if (!window.confirm('CẢNH BÁO: Xóa TẤT CẢ lịch sử phiên chơi và dữ liệu lớp của bạn để bảo vệ quyền riêng tư?')) return;
    await apiFetch('/api/reports/all-class-data', { method: 'DELETE' });
    setSelectedId('');
    setReport(null);
    loadSessions();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-display font-black text-navy text-3xl flex items-center gap-2">
            <BarChart3 className="w-7 h-7 text-clue" /> Báo cáo lớp học
          </h1>
          <p className="text-sm text-slate-600">
            Xem câu sai nhiều nhất, học sinh cần hỗ trợ, nhật ký chuyển tab và quản lý quyền riêng tư dữ liệu.
          </p>
        </div>
        {sessions.length > 0 && (
          <button type="button" onClick={handleDeleteAll} className="btn-outline !text-stamp !border-stamp/35 text-xs">
            <Trash2 className="w-4 h-4" /> Xóa toàn bộ dữ liệu lớp
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-center py-10 text-slate-500">Đang tải danh sách phiên chơi...</div>
      ) : sessions.length === 0 ? (
        <div className="dossier-card p-10 bg-paper text-center space-y-3">
          <p className="text-slate-600 font-semibold">Bạn chưa có phiên chơi trực tiếp nào được lưu.</p>
          <Link to="/library" className="btn-amber">Mở phòng từ Kho đề</Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Session list */}
          <div className="lg:col-span-4 space-y-2">
            {sessions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedId(s.id)}
                className={`w-full dossier-card p-3.5 text-left transition ${
                  selectedId === s.id
                    ? '!border-amberx bg-amberx-light/35'
                    : 'bg-paper hover:bg-paper-dark/60'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                  <span className="text-navy font-black">#{s.roomCode}</span>
                  <span>{new Date(s.createdAt).toLocaleDateString('vi-VN')}</span>
                </div>
                <div className="font-bold text-navy text-sm mt-1 truncate">{s.quizTitle}</div>
                <div className="text-xs text-slate-600 mt-1 flex items-center justify-between">
                  <span>{s.participantCount} học sinh • {s.mode === 'TEAM' ? 'Theo đội' : 'Cá nhân'}</span>
                  <span className="font-semibold text-clue">{s.status}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Report detail */}
          <div className="lg:col-span-8 space-y-4">
            {report && (
              <>
                <div className="dossier-card p-5 bg-paper space-y-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <span className="stamp-badge bg-navy text-white border-navy mb-1">
                        Phòng #{report.roomCode}
                      </span>
                      <h2 className="font-display font-black text-navy text-xl">{report.quizTitle}</h2>
                      <p className="text-xs text-slate-600">
                        Vụ án: {report.caseTitle} • Thủ phạm: <strong>{report.culpritName}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={handleDownloadCsv} className="btn-teal !py-1.5 !px-3 text-xs">
                        <Download className="w-3.5 h-3.5" /> Xuất CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(report.sessionId)}
                        className="btn-outline !py-1.5 !px-3 text-xs !text-stamp !border-stamp/35"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Xóa phiên
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-paper-dark/60">
                      <div className="font-black text-2xl text-navy">{report.summary.totalParticipants}</div>
                      <div className="text-xs text-slate-600">Học sinh</div>
                    </div>
                    <div className="p-3 rounded-xl bg-clue-light/50">
                      <div className="font-black text-2xl text-clue">{report.summary.averageAccuracy}%</div>
                      <div className="text-xs text-slate-600">Độ chính xác TB</div>
                    </div>
                    <div className="p-3 rounded-xl bg-amberx-light/60">
                      <div className="font-black text-2xl text-amber-900">{report.summary.averageScore}</div>
                      <div className="text-xs text-slate-600">Điểm TB</div>
                    </div>
                    <div className="p-3 rounded-xl bg-paper-dark/60">
                      <div className="font-black text-2xl text-navy">{report.summary.solvedCaseCount}</div>
                      <div className="text-xs text-slate-600">Phá án đúng</div>
                    </div>
                  </div>
                </div>

                {/* Hardest questions */}
                <div className="dossier-card p-5 bg-paper space-y-3">
                  <h3 className="font-display font-bold text-navy text-lg flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-stamp" /> Câu hỏi cần ôn lại nhiều nhất
                  </h3>
                  <div className="space-y-2">
                    {report.hardestQuestions.slice(0, 6).map((hq) => (
                      <div key={hq.questionId} className="p-3 rounded-xl border border-navy/10 bg-white space-y-1.5">
                        <div className="flex items-start justify-between gap-2 text-sm">
                          <span className="font-bold text-navy">
                            Câu {hq.questionNumber}: <MathText text={hq.prompt} />
                          </span>
                          <span className={`stamp-badge shrink-0 ${hq.accuracy < 50 ? 'bg-stamp-light text-stamp border-stamp/30' : 'bg-clue-light text-clue border-clue/30'}`}>
                            {hq.accuracy}% đúng
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-stamp-light overflow-hidden">
                          <div className="h-full bg-clue" style={{ width: `${hq.accuracy}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Participants */}
                <div className="dossier-card p-5 bg-paper space-y-3 overflow-x-auto">
                  <h3 className="font-display font-bold text-navy text-lg flex items-center gap-2">
                    <Users className="w-5 h-5 text-navy" /> Kết quả học sinh & Hỗ trợ
                  </h3>
                  <table className="w-full text-sm text-left min-w-[520px]">
                    <thead className="text-xs uppercase text-slate-500 border-b border-navy/10">
                      <tr>
                        <th className="py-2">Học sinh</th>
                        <th className="py-2">Điểm</th>
                        <th className="py-2">Đúng/Sai</th>
                        <th className="py-2">Chuyển tab</th>
                        <th className="py-2">Đánh giá</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy/10">
                      {report.participants.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 font-bold text-navy">
                            {p.displayName}
                            {p.teamName && <span className="block text-[11px] font-medium text-slate-500">{p.teamName}</span>}
                          </td>
                          <td className="py-2.5 font-black text-amber-800">{p.score}</td>
                          <td className="py-2.5">{p.correctCount} / {p.wrongCount} ({p.accuracy}%)</td>
                          <td className="py-2.5">
                            {p.tabSwitchCount > 0 ? (
                              <span className="text-stamp font-bold">{p.tabSwitchCount} lần</span>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="py-2.5">
                            {p.needsSupport ? (
                              <span className="stamp-badge bg-stamp-light text-stamp border-stamp/30">
                                Cần hỗ trợ
                              </span>
                            ) : (
                              <span className="stamp-badge bg-clue-light text-clue border-clue/30">
                                <CheckCircle2 className="w-3 h-3" /> Tốt
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
