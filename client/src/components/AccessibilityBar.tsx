import React from 'react';
import { Volume2, VolumeX, Contrast } from 'lucide-react';
import { useApp } from '../context/AppContext';

/** Sits on ink headers and on light panels, so it inherits the text colour around it */
export function AccessibilityBar({ compact = false }: { compact?: boolean }) {
  const { fontScale, setFontScale, contrast, setContrast, soundEnabled, setSoundEnabled } = useApp();

  const cycleFont = () => {
    setFontScale(fontScale === 'md' ? 'lg' : fontScale === 'lg' ? 'xl' : 'md');
  };
  const base =
    'inline-flex items-center justify-center gap-1.5 min-w-[36px] h-9 px-2 rounded-lg text-sm font-bold transition';
  const tone = (on: boolean) => (on ? 'bg-marker text-navy' : 'hover:bg-slate-400/25');
  const sizeLabel = fontScale === 'md' ? 'vừa' : fontScale === 'lg' ? 'lớn' : 'rất lớn';

  return (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={cycleFont}
        title={`Cỡ chữ: ${sizeLabel}`}
        aria-label={`Đổi cỡ chữ, đang ở mức ${sizeLabel}`}
        className={`${base} ${tone(fontScale !== 'md')}`}
      >
        <span aria-hidden="true">
          <span className="text-xs">A</span>
          <span className="text-base">A</span>
        </span>
        {!compact && <span>Cỡ chữ</span>}
      </button>
      <button
        type="button"
        onClick={() => setContrast(contrast === 'normal' ? 'high' : 'normal')}
        title="Tương phản cao"
        aria-label="Tương phản cao"
        aria-pressed={contrast === 'high'}
        className={`${base} ${tone(contrast === 'high')}`}
      >
        <Contrast className="w-[18px] h-[18px]" />
        {!compact && <span>Tương phản</span>}
      </button>
      <button
        type="button"
        onClick={() => setSoundEnabled(!soundEnabled)}
        title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
        aria-label="Âm thanh"
        aria-pressed={soundEnabled}
        className={`${base} ${tone(soundEnabled)}`}
      >
        {soundEnabled ? <Volume2 className="w-[18px] h-[18px]" /> : <VolumeX className="w-[18px] h-[18px]" />}
        {!compact && <span>Âm thanh</span>}
      </button>
    </div>
  );
}
