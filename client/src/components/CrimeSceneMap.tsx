import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Search,
  LockOpen,
  Scale,
  MessageSquare,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import type {
  DetectiveCaseData,
  ExplorationHotspotState,
  ExplorationPeerPos,
  MapKeySpotDef,
  Suspect,
} from '@shared/types';
import {
  getRoomAtPosition,
  MAP_HEIGHT,
  MAP_WIDTH,
  resolveMapMovement,
} from '@shared/mapCollision';
import { CrimeScene3D } from './CrimeScene3D';

interface NearbyTarget {
  kind: 'search' | 'hotspot' | 'accusation' | 'suspect';
  id: string;
  label: string;
  status?: ExplorationHotspotState['status'];
  lockedSecLeft?: number;
  suspect?: Suspect;
}

interface CrimeSceneMapProps {
  caseData: DetectiveCaseData;
  hotspots: ExplorationHotspotState[];
  visibleKeySpots: MapKeySpotDef[];
  peers: ExplorationPeerPos[];
  myX: number;
  myY: number;
  myAvatarId: string;
  myName: string;
  keysHeld: number;
  eligibleToAccuse: boolean;
  readOnlyHost?: boolean;
  paused?: boolean;
  onMove: (x: number, y: number) => void;
  onInteractHotspot?: (hotspot: ExplorationHotspotState) => void;
  onCollectKey?: (keySpot: MapKeySpotDef) => void;
  onUnlockHotspot?: (hotspot: ExplorationHotspotState) => void;
  onOpenAccusation?: () => void;
  onTalkSuspect?: (suspect: Suspect) => void;
}

const MOVE_SPEED = 295; // px/sec (tuned for 1800x1200 spacious map)
const INTERACT_DIST = 92;

export function CrimeSceneMap({
  caseData,
  hotspots,
  visibleKeySpots,
  peers,
  myX,
  myY,
  myAvatarId,
  myName,
  keysHeld,
  eligibleToAccuse,
  readOnlyHost = false,
  paused = false,
  onMove,
  onInteractHotspot,
  onCollectKey,
  onUnlockHotspot,
  onOpenAccusation,
  onTalkSuspect,
}: CrimeSceneMapProps) {
  const posRef = useRef({ x: myX, y: myY });
  const keysPressedRef = useRef<Set<string>>(new Set());
  const dpadDirRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const lastEmitRef = useRef(0);
  const [nearby, setNearby] = useState<NearbyTarget | null>(null);
  const [cameraYaw, setCameraYaw] = useState(0);
  const [curRoomId, setCurRoomId] = useState<string | null>(null);
  const [webglOk, setWebglOk] = useState(true);
  const [miniPos, setMiniPos] = useState({ x: myX, y: myY });
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mapW = caseData.mapWidth || MAP_WIDTH;
  const mapH = caseData.mapHeight || MAP_HEIGHT;

  useEffect(() => {
    if (readOnlyHost) return;
    posRef.current = { x: myX, y: myY };
    setMiniPos({ x: myX, y: myY });
    setCurRoomId(getRoomAtPosition(caseData, myX, myY));
  }, [myX, myY, readOnlyHost, caseData]);

  // Keyboard controls: WASD / Arrows move, Q/E rotate camera, Space/F interact
  useEffect(() => {
    if (readOnlyHost) return;
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault();
        keysPressedRef.current.add(k);
      } else if (k === 'q') {
        setCameraYaw((y) => y - 0.35);
      } else if (k === 'e') {
        setCameraYaw((y) => y + 0.35);
      } else if ((k === ' ' || k === 'f') && nearby) {
        e.preventDefault();
        triggerNearby(nearby);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [readOnlyHost, nearby, keysHeld, eligibleToAccuse]);

  // Movement + wall collision + proximity loop
  useEffect(() => {
    if (readOnlyHost) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      const now = Date.now();

      if (!paused) {
        let sx = dpadDirRef.current.dx;
        let sy = dpadDirRef.current.dy;
        const kp = keysPressedRef.current;
        if (kp.has('arrowleft') || kp.has('a')) sx -= 1;
        if (kp.has('arrowright') || kp.has('d')) sx += 1;
        if (kp.has('arrowup') || kp.has('w')) sy -= 1;
        if (kp.has('arrowdown') || kp.has('s')) sy += 1;

        if (sx !== 0 || sy !== 0) {
          const len = Math.hypot(sx, sy) || 1;
          const inputX = sx / len;
          const inputY = sy / len;
          // Rotate movement vector to match current camera yaw!
          const cos = Math.cos(cameraYaw);
          const sin = Math.sin(cameraYaw);
          const worldDx = inputX * cos + inputY * sin;
          const worldDy = -inputX * sin + inputY * cos;

          const desiredX = posRef.current.x + worldDx * MOVE_SPEED * dt;
          const desiredY = posRef.current.y + worldDy * MOVE_SPEED * dt;
          const resolved = resolveMapMovement(
            caseData,
            posRef.current.x,
            posRef.current.y,
            desiredX,
            desiredY,
          );
          posRef.current = resolved;
          setMiniPos(resolved);
          setCurRoomId(getRoomAtPosition(caseData, resolved.x, resolved.y));

          if (ts - lastEmitRef.current > 85) {
            lastEmitRef.current = ts;
            onMove(resolved.x, resolved.y);
          }
        }

        const px = posRef.current.x;
        const py = posRef.current.y;
        const roomNow = getRoomAtPosition(caseData, px, py);
        let best: NearbyTarget | null = null;
        let bestDist = INTERACT_DIST;

        // 1. Disguised searchable hiding spots (must be in same room!)
        for (const ks of visibleKeySpots) {
          if (ks.roomId !== roomNow) continue;
          const d = Math.hypot(ks.x - px, ks.y - py);
          if (d < bestDist) {
            bestDist = d;
            best = { kind: 'search', id: ks.id, label: ks.label };
          }
        }

        // 2. Evidence hotspots (same room)
        for (const hs of hotspots) {
          if (hs.status === 'SOLVED' || hs.roomId !== roomNow) continue;
          const d = Math.hypot(hs.x - px, hs.y - py);
          if (d < bestDist) {
            bestDist = d;
            const sec = hs.lockedUntilMs ? Math.max(0, Math.ceil((hs.lockedUntilMs - now) / 1000)) : 0;
            best = {
              kind: 'hotspot',
              id: hs.hotspotId,
              label: hs.label,
              status: sec > 0 ? 'LOCKED' : 'AVAILABLE',
              lockedSecLeft: sec,
            };
          }
        }

        // 3. Accusation Desk
        if (caseData.accusationDesk) {
          const d = Math.hypot(caseData.accusationDesk.x - px, caseData.accusationDesk.y - py);
          if (d < 110 && d < bestDist + 20) {
            best = { kind: 'accusation', id: 'desk', label: caseData.accusationDesk.label };
            bestDist = d;
          }
        }

        // 4. Suspect NPCs
        for (const s of caseData.suspects) {
          if (!s.mapPos || s.mapPos.roomId !== roomNow) continue;
          const d = Math.hypot(s.mapPos.x - px, s.mapPos.y - py);
          if (d < bestDist) {
            bestDist = d;
            best = { kind: 'suspect', id: s.id, label: s.name, suspect: s };
          }
        }

        setNearby(best);
      }

      // Draw lightweight 2D fallback ONLY if WebGL unsupported
      if (!webglOk && fallbackCanvasRef.current) {
        const ctx = fallbackCanvasRef.current.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0E1525';
          ctx.fillRect(0, 0, 960, 640);
          const sc = Math.min(960 / mapW, 640 / mapH);
          const ox = (960 - mapW * sc) / 2;
          const oy = (640 - mapH * sc) / 2;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.scale(sc, sc);
          for (const r of caseData.rooms || []) {
            ctx.fillStyle = r.id === curRoomId ? r.floorColor : '#1E293B';
            ctx.fillRect(r.x, r.y, r.w, r.h);
            ctx.strokeStyle = '#94A3B8';
            ctx.lineWidth = 5;
            ctx.strokeRect(r.x, r.y, r.w, r.h);
          }
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.arc(posRef.current.x, posRef.current.y, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [caseData, hotspots, visibleKeySpots, readOnlyHost, paused, cameraYaw, webglOk]);

  const triggerNearby = (target: NearbyTarget) => {
    if (target.kind === 'search') {
      const ks = visibleKeySpots.find((k) => k.id === target.id);
      if (ks && onCollectKey) onCollectKey(ks);
    } else if (target.kind === 'hotspot') {
      const hs = hotspots.find((h) => h.hotspotId === target.id);
      if (!hs) return;
      if (target.status === 'LOCKED') {
        if (keysHeld > 0 && onUnlockHotspot) onUnlockHotspot(hs);
        else if (onInteractHotspot) onInteractHotspot(hs);
      } else if (onInteractHotspot) {
        onInteractHotspot(hs);
      }
    } else if (target.kind === 'accusation' && onOpenAccusation) {
      onOpenAccusation();
    } else if (target.kind === 'suspect' && target.suspect && onTalkSuspect) {
      onTalkSuspect(target.suspect);
    }
  };

  const setDir = (dx: number, dy: number) => {
    dpadDirRef.current = { dx, dy };
  };

  const currentRoomName =
    (caseData.rooms || []).find((r) => r.id === curRoomId)?.name || 'Hành lang';

  return (
    <div className="space-y-3">
      {/* 3D Viewport (Fog-of-War & hidden keys on student screen; full overview on Host!) */}
      <div className="relative rounded-2xl overflow-hidden border-4 border-navy shadow-dossier bg-[#0E1525]">
        {webglOk ? (
          <CrimeScene3D
            caseData={caseData}
            hotspots={hotspots}
            visibleKeySpots={visibleKeySpots}
            peers={peers}
            playerPosRef={posRef}
            myAvatarId={myAvatarId}
            myName={myName}
            eligibleToAccuse={eligibleToAccuse}
            cameraYaw={cameraYaw}
            readOnlyHost={readOnlyHost}
            onWebGLUnsupported={() => setWebglOk(false)}
          />
        ) : (
          <canvas ref={fallbackCanvasRef} width={960} height={640} className="w-full h-auto block" />
        )}

        {/* Current room pill (top-left) */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-2 flex-wrap bg-navy/85 text-white px-3 py-1 rounded-xl text-[11px] font-bold backdrop-blur-sm border border-white/15">
          {readOnlyHost ? (
            <span>Bảng chỉ huy 3D • {peers.length} thám tử đang điều tra</span>
          ) : (
            <span>📍 {currentRoomName}</span>
          )}
        </div>

        {/* Camera Rotate Buttons (student only — NO Overview/2D toggle that leaks keys!) */}
        {!readOnlyHost && webglOk && (
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1 bg-navy/85 p-1 rounded-xl backdrop-blur-sm border border-white/15">
            <button
              type="button"
              onClick={() => setCameraYaw((y) => y - 0.5)}
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white hover:bg-white/15 inline-flex items-center gap-1"
              title="Xoay trái (phím Q)"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Q
            </button>
            <button
              type="button"
              onClick={() => setCameraYaw((y) => y + 0.5)}
              className="px-2 py-1 rounded-lg text-[11px] font-bold text-white hover:bg-white/15 inline-flex items-center gap-1"
              title="Xoay phải (phím E)"
            >
              E <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Compact Mini-map (shows ONLY room names + your dot + Accusation Desk — NEVER leaks keys!) */}
        {!readOnlyHost && (
          <div className="absolute bottom-2.5 right-2.5 w-32 h-22 bg-navy/80 border-2 border-amberx/60 rounded-xl p-1.5 backdrop-blur-sm pointer-events-none hidden sm:block">
            <svg viewBox={`0 0 ${mapW} ${mapH}`} className="w-full h-auto block">
              {(caseData.rooms || []).map((r) => (
                <rect
                  key={r.id}
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  rx={18}
                  fill={r.id === curRoomId ? '#F59E0B' : '#334155'}
                  fillOpacity={r.id === curRoomId ? 0.55 : 0.7}
                  stroke={r.isCrimeScene ? '#EF4444' : '#94A3B8'}
                  strokeWidth={18}
                />
              ))}
              {caseData.accusationDesk && (
                <circle
                  cx={caseData.accusationDesk.x}
                  cy={caseData.accusationDesk.y}
                  r={45}
                  fill="#EF4444"
                />
              )}
              <circle cx={miniPos.x} cy={miniPos.y} r={55} fill="#FEF08A" stroke="#1B2A4A" strokeWidth={18} />
            </svg>
          </div>
        )}
      </div>

      {/* On-screen D-Pad + Contextual Action Button (NO click-to-walk!) */}
      {!readOnlyHost && (
        <div className="flex items-center justify-between gap-4 bg-paper p-3 rounded-2xl border-2 border-navy/15 shadow-card">
          <div className="grid grid-cols-3 gap-1.5 select-none touch-none">
            <div />
            <button
              type="button"
              onPointerDown={() => setDir(0, -1)}
              onPointerUp={() => setDir(0, 0)}
              onPointerLeave={() => setDir(0, 0)}
              onPointerCancel={() => setDir(0, 0)}
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-amberx shadow-sm"
              aria-label="Đi lên"
            >
              <ArrowUp className="w-6 h-6" />
            </button>
            <div />
            <button
              type="button"
              onPointerDown={() => setDir(-1, 0)}
              onPointerUp={() => setDir(0, 0)}
              onPointerLeave={() => setDir(0, 0)}
              onPointerCancel={() => setDir(0, 0)}
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-amberx shadow-sm"
              aria-label="Đi trái"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onPointerDown={() => setDir(0, 1)}
              onPointerUp={() => setDir(0, 0)}
              onPointerLeave={() => setDir(0, 0)}
              onPointerCancel={() => setDir(0, 0)}
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-amberx shadow-sm"
              aria-label="Đi xuống"
            >
              <ArrowDown className="w-6 h-6" />
            </button>
            <button
              type="button"
              onPointerDown={() => setDir(1, 0)}
              onPointerUp={() => setDir(0, 0)}
              onPointerLeave={() => setDir(0, 0)}
              onPointerCancel={() => setDir(0, 0)}
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-amberx shadow-sm"
              aria-label="Đi phải"
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>

          <div className="flex-1 flex flex-col items-end justify-center gap-2">
            <div className="text-[11px] font-bold text-slate-500 hidden sm:block">
              <strong>WASD / Mũi tên</strong> đi lại • <strong>Q / E</strong> xoay góc nhìn • <strong>Space / F</strong> tương tác
            </div>
            {nearby ? (
              <button
                type="button"
                onClick={() => triggerNearby(nearby)}
                className={`w-full sm:w-auto px-5 py-3.5 rounded-xl font-black text-sm inline-flex items-center justify-center gap-2 shadow-dossier transition ${
                  nearby.kind === 'search'
                    ? 'bg-amberx text-white'
                    : nearby.kind === 'accusation'
                      ? eligibleToAccuse
                        ? 'bg-stamp text-white'
                        : 'bg-slate-600 text-white'
                      : nearby.status === 'LOCKED'
                        ? keysHeld > 0
                          ? 'bg-amberx text-white'
                          : 'bg-stamp/85 text-white'
                        : 'bg-clue text-white'
                }`}
              >
                {nearby.kind === 'search' && <Search className="w-5 h-5" />}
                {nearby.kind === 'hotspot' &&
                  (nearby.status === 'LOCKED' ? <LockOpen className="w-5 h-5" /> : <Search className="w-5 h-5" />)}
                {nearby.kind === 'accusation' && <Scale className="w-5 h-5" />}
                {nearby.kind === 'suspect' && <MessageSquare className="w-5 h-5" />}
                <span>
                  {nearby.kind === 'search' && `Lục soát: ${nearby.label}`}
                  {nearby.kind === 'hotspot' &&
                    (nearby.status === 'LOCKED'
                      ? keysHeld > 0
                        ? `Mở khóa bằng Chìa! (${nearby.label})`
                        : `Đang khóa (${nearby.lockedSecLeft}s) — Tìm chìa!`
                      : `Kiểm tra: ${nearby.label}`)}
                  {nearby.kind === 'accusation' &&
                    (eligibleToAccuse ? 'BUỘC TỘI THỦ PHẠM!' : 'Chưa đủ ≥50% câu đúng')}
                  {nearby.kind === 'suspect' && `Hỏi lời khai: ${nearby.label}`}
                </span>
              </button>
            ) : (
              <div className="px-4 py-3 rounded-xl bg-paper-dark text-xs font-bold text-slate-500 text-right">
                Đi qua cửa vòm khám phá 6 phòng — lục soát thùng/góc phòng để tìm chìa khóa giấu kín!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
