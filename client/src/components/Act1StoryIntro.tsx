import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, RotateCcw, Clock, MapPin, User } from 'lucide-react';
import type { DetectiveCaseData } from '@shared/types';
import { caseCover } from '../lib/covers';
import { SuspectAvatar } from './SuspectAvatar';

interface Act1StoryIntroProps {
  caseData: DetectiveCaseData;
  suspectStatements: Record<string, string>;
  introStartedAt: number | null;
  actionSlot?: React.ReactNode;
}

export function Act1StoryIntro({
  caseData,
  suspectStatements,
  introStartedAt,
  actionSlot,
}: Act1StoryIntroProps) {
  const scriptLines =
    caseData.introScript && caseData.introScript.length > 0
      ? caseData.introScript
      : [caseData.introStory];

  const [visibleLines, setVisibleLines] = useState<number>(1);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const spokenRef = useRef(false);

  const speakFullScript = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const text = [
        `Hồ sơ vụ án: ${caseData.title}.`,
        caseData.victimName ? `Nạn nhân: ${caseData.victimName}.` : '',
        ...scriptLines,
      ]
        .filter(Boolean)
        .join(' ');
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'vi-VN';
      utter.rate = 0.96;
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  // Sync typewriter line reveal with server introStartedAt so everyone reads Act 1 together
  useEffect(() => {
    const startMs = introStartedAt || Date.now();
    const update = () => {
      const elapsedSec = Math.max(0, (Date.now() - startMs) / 1000);
      const count = Math.min(scriptLines.length, Math.floor(elapsedSec / 3.2) + 1);
      setVisibleLines(count);
    };
    update();
    const timer = setInterval(update, 400);
    return () => clearInterval(timer);
  }, [introStartedAt, scriptLines.length]);

  // Auto-read aloud once when Act 1 starts
  useEffect(() => {
    if (!voiceEnabled) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      return;
    }
    if (!spokenRef.current) {
      spokenRef.current = true;
      speakFullScript();
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [voiceEnabled, caseData.id]);

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <div className="dossier-card bg-navy text-white relative overflow-hidden">
        <img src={caseCover(caseData.slug)} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(10,17,23,.94) 0%, rgba(10,17,23,.86) 55%, rgba(10,17,23,.55) 100%)' }} />
        <div className="relative p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="stamp-badge bg-stamp text-white border-stamp">
            Hồ sơ vụ án
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) {
                  setVoiceEnabled(false);
                } else {
                  setVoiceEnabled(true);
                  speakFullScript();
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5"
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4 text-marker" /> : <VolumeX className="w-4 h-4" />}
              {voiceEnabled ? 'Đang đọc tiếng Việt' : 'Bật đọc giọng nói'}
            </button>
            <button
              type="button"
              onClick={speakFullScript}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Đọc lại
            </button>
          </div>
        </div>

        <h1 className="font-display font-black text-4xl sm:text-6xl leading-none">
          {caseData.title}
        </h1>

        {/* Victim & crime scene metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-white/10 flex items-center gap-2">
            <User className="w-4 h-4 text-red-300 shrink-0" />
            <div>
              <div className="text-slate-300 text-xs">Nạn nhân</div>
              <div className="font-bold text-white">{caseData.victimName || 'Chưa rõ'}</div>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/10 flex items-center gap-2">
            <Clock className="w-4 h-4 text-marker shrink-0" />
            <div>
              <div className="text-slate-300 text-xs">Thời điểm</div>
              <div className="font-bold text-white">{caseData.crimeTime || 'Đêm qua'}</div>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/10 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-emerald-300 shrink-0" />
            <div>
              <div className="text-slate-300 text-xs">Hiện trường</div>
              <div className="font-bold text-white">{caseData.crimeLocation || caseData.theme}</div>
            </div>
          </div>
        </div>

        {/* Synchronized story lines */}
        <div className="space-y-2.5 pt-2 border-t border-white/15">
          {scriptLines.slice(0, visibleLines).map((line, i) => (
            <p
              key={i}
              className={`text-base sm:text-lg leading-relaxed max-w-[62ch] transition-opacity duration-500 ${
                i === visibleLines - 1 ? 'text-amber-100 font-semibold' : 'text-slate-200'
              }`}
            >
              “{line}”
            </p>
          ))}
          {visibleLines < scriptLines.length && (
            <button
              type="button"
              onClick={() => setVisibleLines(scriptLines.length)}
              className="text-xs font-bold text-marker underline"
            >
              Hiện toàn bộ lời dẫn ngay
            </button>
          )}
        </div>

        {actionSlot && <div className="pt-2">{actionSlot}</div>}
        </div>
      </div>

      {/* Suspects initial statements */}
      <div className="dossier-card p-5 bg-paper space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-display font-black text-navy text-lg">
            Lời khai ban đầu của 6 nghi phạm
          </h2>
          <span className="stamp-badge bg-stamp-light text-stamp border-stamp/30">
            Một người đang nói dối
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {caseData.suspects.map((s) => (
            <div key={s.id} className="p-3 rounded-xl border-2 border-navy/10 bg-white space-y-2">
              <div className="flex items-center gap-2.5">
                <SuspectAvatar suspect={s} size={44} />
                <div className="min-w-0">
                  <div className="font-bold text-navy text-sm truncate">{s.name}</div>
                  <div className="text-xs text-slate-500 truncate">{s.role}</div>
                </div>
              </div>
              <p className="text-xs text-slate-700 italic leading-relaxed">
                “{suspectStatements[s.id] || s.truthStatement || s.alibi}”
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
