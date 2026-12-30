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
  Sparkles,
  Maximize,
  Minimize,
  ZoomIn,
  ZoomOut,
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
import { CrimeScene3D, type GraphicsQuality } from './CrimeScene3D';

const QUALITY_KEY = 'ptt_graphics';
const QUALITY_LABEL: Record<GraphicsQuality, string> = { low: 'Thấp', medium: 'Vừa', high: 'Cao' };

function readSavedQuality(): GraphicsQuality | null {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    return v === 'low' || v === 'medium' || v === 'high' ? v : null;
  } catch {
    return null;
  }
}

/** iPhone Safari cannot go full screen from a page; swiping its bars away is the closest it gets */
const canFullscreen = () => document.fullscreenEnabled === true && 'requestFullscreen' in document.documentElement;
const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;
/** Phones start light; desktops start at full quality and step down if the frame rate drops */
function defaultQuality(): GraphicsQuality {
  const touch = window.matchMedia?.('(pointer: coarse)').matches;
  if (touch) return (navigator.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low';
  return 'high';
}

/** Skip re-renders when nothing the button shows has changed */
function sameTarget(a: NearbyTarget | null, b: NearbyTarget | null) {
  return a === b || (!!a && !!b && a.kind === b.kind && a.id === b.id && a.status === b.status && a.lockedSecLeft === b.lockedSecLeft);
}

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
  /** Extra line on the "go full screen to play" cover */
  gateNote?: string;
  /** Full screen only: status bar, short message and side panel, since the page is covered */
  hud?: React.ReactNode;
  message?: string;
  aside?: React.ReactNode;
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
  paused: pausedByPage = false,
  gateNote,
  hud,
  message,
  aside,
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
  const [closeUp, setCloseUp] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const scrollBeforeRef = useRef<number | null>(null);
  const [barsHidden, setBarsHidden] = useState(false);
  const [barsCanHide, setBarsCanHide] = useState(false);
  const [skipSwipe, setSkipSwipe] = useState(false);
  // Players only play full screen. On iPhone a second step asks for the swipe that hides Safari's bars.
  const needsExpand = !readOnlyHost && !expanded;
  const needsSwipe = !readOnlyHost && expanded && barsCanHide && !barsHidden && !skipSwipe;
  const gated = needsExpand || needsSwipe;
  const paused = pausedByPage || gated;
  const [quality, setQuality] = useState<GraphicsQuality>(() => readSavedQuality() ?? defaultQuality());
  const autoQualityRef = useRef(readSavedQuality() === null);
  const pendingMoveRef = useRef(false);
  const [miniPos, setMiniPos] = useState({ x: myX, y: myY });
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const mapW = caseData.mapWidth || MAP_WIDTH;
  const mapH = caseData.mapHeight || MAP_HEIGHT;

  useEffect(() => {
    if (readOnlyHost) return;
    // Echoes of our own movement arrive late. Snapping to them made the player stutter,
    // so only a real jump (spawn, reconnect) moves the local position.
    if (Math.hypot(posRef.current.x - myX, posRef.current.y - myY) < 90) return;
    posRef.current = { x: myX, y: myY };
    setMiniPos({ x: myX, y: myY });
    setCurRoomId(getRoomAtPosition(caseData, myX, myY));
  }, [myX, myY, readOnlyHost, caseData]);

  useEffect(() => {
    if (!readOnlyHost) setCurRoomId(getRoomAtPosition(caseData, posRef.current.x, posRef.current.y));
  }, [readOnlyHost, caseData.id]);

  // A key released while a dialog or another window has focus must not leave the player walking
  useEffect(() => {
    const release = () => {
      keysPressedRef.current.clear();
      dpadDirRef.current = { dx: 0, dy: 0 };
    };
    if (paused) release();
    window.addEventListener('blur', release);
    return () => window.removeEventListener('blur', release);
  }, [paused]);

  /**
   * The whole page goes full screen and the map covers it, rather than the map alone:
   * question and accusation dialogs live elsewhere in the page and must stay visible.
   * iPhones have no full-screen API, so there the map simply covers the browser page.
   */
  const toggleExpanded = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur(); // Space must interact with evidence, not press this again
    if (expanded) {
      setExpanded(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } else {
      scrollBeforeRef.current = window.scrollY; // read before the map leaves the page flow
      setSkipSwipe(false);
      setExpanded(true);
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    if (!expanded) return;
    const onChange = () => {
      if (!document.fullscreenElement) setExpanded(false); // Esc or F11
    };
    const { overflow, minHeight } = document.body.style;
    const viaScroll = !canFullscreen() && !isInstalled();
    // iPhone Safari only tucks its bars away when the page itself scrolls, so keep the page
    // scrollable and tall behind the map there. Everywhere else, lock it.
    if (viaScroll) document.body.style.minHeight = 'calc(100lvh + 600px)';
    else document.body.style.overflow = 'hidden';

    // 100svh is the height with the bars showing: a taller window means they are gone
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    const measure = () => {
      probe.style.height = '100lvh';
      const tallest = probe.offsetHeight;
      probe.style.height = '100svh';
      const shortest = probe.offsetHeight;
      setBarsCanHide(viaScroll && tallest > shortest + 20);
      setBarsHidden(window.innerHeight > shortest + 20);
    };
    measure();
    window.addEventListener('resize', measure);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      window.removeEventListener('resize', measure);
      probe.remove();
      document.body.style.overflow = overflow;
      document.body.style.minHeight = minHeight;
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, [expanded]);

  // Back to where the page was, once the map has its normal size again
  useEffect(() => {
    const y = scrollBeforeRef.current;
    if (expanded || y === null) return;
    scrollBeforeRef.current = null;
    const id = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(id);
  }, [expanded]);

  // The game ended or moved on while the map was full screen
  useEffect(
    () => () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (scrollBeforeRef.current !== null) window.scrollTo(0, 0);
    },
    [],
  );

  const cycleQuality = () => {
    const next: GraphicsQuality = quality === 'high' ? 'low' : quality === 'low' ? 'medium' : 'high';
    autoQualityRef.current = false;
    setQuality(next);
    try {
      localStorage.setItem(QUALITY_KEY, next);
    } catch {}
  };

  // Keyboard controls: WASD / Arrows move, Q/E rotate camera, Space/F interact
  useEffect(() => {
    if (readOnlyHost) return;
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || paused) return;

      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) {
        e.preventDefault();
        keysPressedRef.current.add(k);
      } else if (k === 'q') {
        setCameraYaw((y) => y - 0.35);
      } else if (k === 'e') {
        setCameraYaw((y) => y + 0.35);
      } else if (k === 'z') {
        setCloseUp((v) => !v);
      } else if ((k === ' ' || k === 'f') && nearby && !e.repeat) {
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
  }, [readOnlyHost, nearby, keysHeld, eligibleToAccuse, paused, hotspots, visibleKeySpots]);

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

          if (ts - lastEmitRef.current > 180) {
            lastEmitRef.current = ts;
            pendingMoveRef.current = false;
            onMove(resolved.x, resolved.y);
          } else {
            pendingMoveRef.current = true;
          }
        } else if (pendingMoveRef.current) {
          // Send the final resting place, which the throttle would otherwise drop
          pendingMoveRef.current = false;
          lastEmitRef.current = ts;
          onMove(posRef.current.x, posRef.current.y);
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

        setNearby((prev) => (sameTarget(prev, best) ? prev : best));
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
  }, [caseData, hotspots, visibleKeySpots, readOnlyHost, paused, cameraYaw, webglOk, onMove]);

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
    <div className={expanded ? 'fixed inset-0 !m-0 z-40 bg-navy flex flex-col' : 'space-y-3'}>
      {expanded && hud && <div className="shrink-0 text-white pt-2 pb-2 [@media(max-height:480px)]:pt-1 [@media(max-height:480px)]:pb-1 pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))]">{hud}</div>}
      <div className={expanded ? 'flex-1 min-h-0 flex' : ''}>
      {/* 3D Viewport (Fog-of-War & hidden keys on student screen; full overview on Host!) */}
      <div className={`relative overflow-hidden bg-[#0E1525] ${expanded ? 'flex-1 min-w-0' : 'rounded-2xl border-4 border-navy shadow-dossier'}`}>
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
            closeUp={closeUp}
            quality={quality}
            fill={expanded}
            onYawDrag={(dy) => setCameraYaw((y) => y + dy)}
            onTooSlow={() => {
              if (autoQualityRef.current) setQuality((q) => (q === 'high' ? 'medium' : 'low'));
            }}
            readOnlyHost={readOnlyHost}
            onWebGLUnsupported={() => setWebglOk(false)}
          />
        ) : (
          <canvas ref={fallbackCanvasRef} width={960} height={640} className={`w-full block ${expanded ? 'h-full object-contain' : 'h-auto'}`} />
        )}

        {needsExpand && (
          <div className="absolute inset-0 z-20 [@media(max-height:480px)]:fixed [@media(max-height:480px)]:z-40 flex flex-col items-center justify-center gap-4 p-5 text-center text-white bg-navy/55 backdrop-blur-md">
            <p className="font-display font-bold text-3xl sm:text-4xl leading-tight">Phóng to màn hình để chơi</p>
            <button type="button" onClick={toggleExpanded} className="btn-amber text-lg !px-7 !py-3.5">
              <Maximize className="w-6 h-6" /> Phóng to
            </button>
            {gateNote && <p className="text-sm font-semibold">{gateNote}</p>}
          </div>
        )}

        {/* Touches pass through to the map, so the swipe scrolls the page and Safari folds its bars */}
        {needsSwipe && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 p-4 text-center text-white bg-navy/55 backdrop-blur-md pointer-events-none">
            <ArrowUp className="w-10 h-10 text-marker motion-safe:animate-bounce" />
            <p className="font-display font-bold text-3xl leading-tight">Vuốt lên để ẩn thanh địa chỉ</p>
            <button type="button" onClick={() => setSkipSwipe(true)} className="btn-outline !bg-navy !text-white !border-white/60 text-sm pointer-events-auto">
              Không ẩn được, chơi luôn
            </button>
          </div>
        )}

        {expanded && message && (
          <div role="status" className="absolute top-16 inset-x-3 mx-auto max-w-md z-10 p-3 rounded-xl bg-marker text-navy text-sm font-bold text-center shadow-dossier">
            {message}
          </div>
        )}

        {/* Current room pill (top-left) */}
        <div className={`absolute top-2.5 ${expanded ? 'left-[max(10px,env(safe-area-inset-left))]' : 'left-2.5'} flex items-center gap-2 flex-wrap bg-navy/85 text-white px-3 py-1 rounded-xl text-xs font-bold backdrop-blur-sm border border-white/15`}>
          {readOnlyHost ? (
            <span>Bảng chỉ huy 3D • {peers.length} thám tử đang điều tra</span>
          ) : (
            <span>📍 {currentRoomName}</span>
          )}
        </div>

        {/* Camera Rotate Buttons (student only — NO Overview/2D toggle that leaks keys!) */}
        <div className={`absolute top-2.5 ${expanded ? 'right-[max(10px,env(safe-area-inset-right))]' : 'right-2.5'} flex items-center gap-1 bg-navy/85 p-1 rounded-xl backdrop-blur-sm border border-white/15`}>
        {!readOnlyHost && webglOk && (
          <>
            <button
              type="button"
              onClick={() => setCameraYaw((y) => y - 0.5)}
              className="px-2 py-1 rounded-lg text-xs font-bold text-white hover:bg-white/15 inline-flex items-center gap-1"
              title="Xoay trái (phím Q)"
              aria-label="Xoay trái"
            >
              <RotateCcw className="w-4 h-4" /> <span className="hidden sm:inline [@media(pointer:coarse)]:!hidden">Q</span>
            </button>
            <button
              type="button"
              onClick={() => setCameraYaw((y) => y + 0.5)}
              className="px-2 py-1 rounded-lg text-xs font-bold text-white hover:bg-white/15 inline-flex items-center gap-1"
              title="Xoay phải (phím E)"
              aria-label="Xoay phải"
            >
              <span className="hidden sm:inline [@media(pointer:coarse)]:!hidden">E</span> <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCloseUp((v) => !v)}
              className="px-2 py-1 rounded-lg text-xs font-bold text-white hover:bg-white/15 inline-flex items-center gap-1"
              title={closeUp ? 'Nhìn xa (phím Z)' : 'Nhìn gần (phím Z)'}
              aria-label={closeUp ? 'Nhìn xa' : 'Nhìn gần'}
            >
              {closeUp ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />} <span className="hidden sm:inline [@media(pointer:coarse)]:!hidden">Z</span>
            </button>
            <button
              type="button"
              onClick={cycleQuality}
              className="px-2 py-1 rounded-lg text-xs font-bold text-white hover:bg-white/15 inline-flex items-center gap-1"
              title="Đổi chất lượng đồ họa: Thấp, Vừa, Cao"
            >
              <Sparkles className="w-3.5 h-3.5" /> {QUALITY_LABEL[quality]}
            </button>
          </>
        )}
          <button
            type="button"
            onClick={toggleExpanded}
            className="px-2 py-1 rounded-lg text-xs font-bold bg-marker text-navy hover:bg-[#ffd84f] inline-flex items-center gap-1"
            title={expanded ? 'Thu nhỏ (phím Esc)' : 'Phóng to toàn màn hình'}
            aria-label={expanded ? 'Thu nhỏ' : 'Phóng to toàn màn hình'}
          >
            {expanded ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            <span className="hidden sm:inline">{expanded ? 'Thu nhỏ' : 'Phóng to'}</span>
          </button>
        </div>

        {/* Compact Mini-map (shows ONLY room names + your dot + Accusation Desk — NEVER leaks keys!) */}
        {!readOnlyHost && (
          <div className={`absolute ${expanded ? 'top-16 right-[max(10px,env(safe-area-inset-right))] w-40 [@media(max-height:480px)]:top-14 [@media(max-height:480px)]:w-28' : 'right-2.5 bottom-2.5 w-32'} bg-navy/80 border-2 border-amberx/60 rounded-xl p-1.5 backdrop-blur-sm pointer-events-none hidden sm:block`}>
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
      {expanded && aside && <div className="hidden lg:block w-80 shrink-0 overflow-y-auto p-3 space-y-3">{aside}</div>}
      </div>

      {/* On-screen D-Pad + Contextual Action Button (NO click-to-walk!) */}
      {!readOnlyHost && !gated && (
        <div
          className={
            expanded
              ? 'absolute bottom-0 inset-x-0 flex items-end justify-between gap-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))] pointer-events-none [&_button]:pointer-events-auto'
              : 'flex items-center justify-between gap-4 bg-paper p-3 rounded-2xl border-2 border-navy/15 shadow-card'
          }
        >
          <div className={`grid grid-cols-3 gap-1.5 select-none touch-none ${expanded ? 'opacity-85 [@media(pointer:fine)]:hidden' : ''}`}>
            <div />
            <button
              type="button"
              onPointerDown={() => setDir(0, -1)}
              onPointerUp={() => setDir(0, 0)}
              onPointerLeave={() => setDir(0, 0)}
              onPointerCancel={() => setDir(0, 0)}
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-marker active:text-navy shadow-sm"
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
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-marker active:text-navy shadow-sm"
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
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-marker active:text-navy shadow-sm"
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
              className="w-12 h-12 rounded-xl bg-navy text-white flex items-center justify-center active:bg-marker active:text-navy shadow-sm"
              aria-label="Đi phải"
            >
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>

          <div className={`flex-1 flex flex-col justify-center gap-2 ${expanded ? 'items-end [@media(pointer:fine)]:items-center' : 'items-end'}`}>
            <div className={`text-xs font-bold hidden sm:block [@media(pointer:coarse)]:!hidden ${expanded ? 'order-last text-white bg-navy/80 px-3 py-1.5 rounded-lg' : 'text-slate-500'}`}>
              <strong>WASD / Mũi tên</strong> đi lại • <strong>Q / E</strong> hoặc kéo chuột để xoay • <strong>Z</strong> nhìn gần • <strong>Space / F</strong> tương tác
            </div>
            {nearby ? (
              <button
                type="button"
                onClick={() => triggerNearby(nearby)}
                className={`w-full sm:w-auto px-5 py-3.5 rounded-xl font-black text-sm inline-flex items-center justify-center gap-2 shadow-dossier transition ${
                  nearby.kind === 'search'
                    ? 'bg-marker text-navy'
                    : nearby.kind === 'accusation'
                      ? eligibleToAccuse
                        ? 'bg-stamp text-white'
                        : 'bg-slate-600 text-white'
                      : nearby.status === 'LOCKED'
                        ? keysHeld > 0
                          ? 'bg-marker text-navy'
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
              <div className={`px-4 py-3 rounded-xl bg-paper-dark ${expanded ? 'hidden' : ''} text-xs font-bold text-slate-500 text-right`}>
                Đi qua cửa vòm khám phá 6 phòng — lục soát thùng/góc phòng để tìm chìa khóa giấu kín!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
