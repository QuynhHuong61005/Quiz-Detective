import React from 'react';
import { Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@shared/types';

/** Full ranking. Long classes scroll inside the card so the map stays on screen. */
export function Leaderboard({
  title,
  entries,
  totalQuestions,
  note,
  wide = false,
}: {
  title: string;
  entries: LeaderboardEntry[];
  totalQuestions: number;
  note?: string;
  /** Two or three columns without scrolling, for the final screen */
  wide?: boolean;
}) {
  return (
    <section className="dossier-card p-5 bg-paper">
      <h3 className="font-display font-bold text-navy text-xl flex items-center gap-2">
        <Trophy className="w-5 h-5 text-amberx" /> {title} ({entries.length})
      </h3>
      {note && <p className="text-xs text-slate-600 mt-1">{note}</p>}
      {entries.length === 0 ? (
        <p className="text-sm text-slate-600 mt-3">Chưa có người chơi nào.</p>
      ) : (
        <ol
          tabIndex={wide ? undefined : 0}
          aria-label={title}
          className={
            wide
              ? 'mt-4 sm:columns-2 lg:columns-3 gap-x-8'
              : 'mt-3 -mx-2 px-2 max-h-[65vh] overflow-y-auto overscroll-contain'
          }
        >
          {entries.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2 border-b border-navy/10 break-inside-avoid">
              <span
                className={`min-w-[28px] h-7 px-1 rounded-lg font-bold text-sm flex items-center justify-center shrink-0 ${
                  e.rank <= 3 ? 'bg-marker text-navy' : 'bg-paper-dark text-navy'
                }`}
              >
                {e.rank}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-navy text-sm truncate" title={e.name}>
                  {e.name}
                </div>
                <div className="text-xs text-slate-600">
                  {e.isTeam
                    ? `${e.memberCount ?? 0} thành viên, ${e.correctCount} câu đúng`
                    : `${e.correctCount}/${totalQuestions} câu đúng`}
                  {e.accusationCorrect === true && <strong className="text-clue"> 🏆 Phá đúng</strong>}
                  {e.accusationCorrect === false && <strong className="text-stamp"> Phá sai</strong>}
                </div>
              </div>
              <span className="font-bold text-navy tabular-nums shrink-0">{e.score}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
