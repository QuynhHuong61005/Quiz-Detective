import React from 'react';
import { Volume2, VolumeX, Contrast, Type } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function AccessibilityBar({ compact = false }: { compact?: boolean }) {
  const { fontScale, setFontScale, contrast, setContrast, soundEnabled, setSoundEnabled } = useApp();

  const cycleFont = () => {
    setFontScale(fontScale === 'md' ? 'lg' : fontScale === 'lg' ? 'xl' : 'md');
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <button
        type="button"
        onClick={cycleFont}
        title="Đổi cỡ chữ"
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-navy/20 bg-paper text-navy text-xs font-bold hover:bg-paper-dark transition"
      >
        <Type className="w-3.5 h-3.5" />
        {!compact && <span>Cỡ chữ</span>}
        <span className="text-amberx">{fontScale === 'md' ? 'A' : fontScale === 'lg' ? 'A+' : 'A++'}</span>
      </button>

      <button
        type="button"
        onClick={() => setContrast(contrast === 'normal' ? 'high' : 'normal')}
        title="Chế độ tương phản cao"
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition ${
          contrast === 'high'
            ? 'bg-navy text-white border-navy'
            : 'border-navy/20 bg-paper text-navy hover:bg-paper-dark'
        }`}
      >
        <Contrast className="w-3.5 h-3.5" />
        {!compact && <span>Tương phản</span>}
      </button>

      <button
        type="button"
        onClick={() => setSoundEnabled(!soundEnabled)}
        title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition ${
          soundEnabled
            ? 'bg-clue text-white border-clue'
            : 'border-navy/20 bg-paper text-slate-600 hover:bg-paper-dark'
        }`}
      >
        {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        {!compact && <span>{soundEnabled ? 'Âm: Bật' : 'Âm: Tắt'}</span>}
      </button>
    </div>
  );
}
