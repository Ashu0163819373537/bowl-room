import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_SWITCHES,
  CLIPS,
  NODES,
  ROOM_CHIPS,
  type PinDef,
  type SwitchKey,
} from './data/tourData';
import { ClipManager } from './engine/clipDecoder';
import {
  WebGLTourScene,
  type FilmRenderState,
  type SwitchWeights,
} from './engine/webglScene';
import { Minimap } from './components/Minimap';
import { PinsLayer } from './components/PinsLayer';
import { SetupPanel } from './components/SetupPanel';
import {
  calculateSetupCount,
  clamp,
  computeFrameMetrics,
  easeTrip,
  headingBottomUnits,
  lerp,
  projectFrameToScreen,
  sampleMinimapPath,
  samplePlaybackTable,
  tripDuration,
  type SetupItem,
} from './utils/tourMath';

const DEFAULT_SWITCHES: Record<SwitchKey, boolean> = {
  lights: true,
  neon: true,
  lamps: true,
  decks: true,
  shutter: true,
};

interface TripState {
  phase: 'prep' | 'waitClip' | 'move';
  fromPos: number;
  targetPos: number;
  prepElapsed: number;
  moveElapsed: number;
  duration: number;
  waitClipIndex: number;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<WebGLTourScene | null>(null);
  const clipMgrRef = useRef<ClipManager | null>(null);
  const minimapGroupRef = useRef<SVGGElement | null>(null);
  const pinAnchorsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const chipsRowRef = useRef<HTMLDivElement | null>(null);
  const activeChipRef = useRef<HTMLButtonElement | null>(null);

  // React UI state (updated only on discrete transitions)
  const [loaderProgress, setLoaderProgress] = useState(0.08);
  const [loaderDone, setLoaderDone] = useState(false);
  const [activeNode, setActiveNode] = useState(1);
  const [lastRoom, setLastRoom] = useState(2);
  const [isWalkMode, setIsWalkMode] = useState(false);
  const [isSettled, setIsSettled] = useState(true);
  const [switches, setSwitches] = useState<Record<SwitchKey, boolean>>(DEFAULT_SWITCHES);
  const [setupItems, setSetupItems] = useState<SetupItem[]>([]);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupConfirmed, setSetupConfirmed] = useState(false);
  const [badgePopKey, setBadgePopKey] = useState(0);
  const [openPinId, setOpenPinId] = useState<string | null>(null);
  const [openPinScreen, setOpenPinScreen] = useState<{ x: number; y: number } | null>(null);
  const [addedPinId, setAddedPinId] = useState<string | null>(null);
  const [hintDismissed, setHintDismissed] = useState(false);
  const [waitHintPct, setWaitHintPct] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 820 : false
  );
  const [viewSize, setViewSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  // Mutable simulation refs (never trigger 60Hz React renders)
  const simRef = useRef({
    pos: 1,
    prevPos: 1,
    speed: 0,
    direction: 1,
    look: 0,
    targetLook: 0,
    tiltX: 0,
    tiltY: 0,
    targetTiltX: 0,
    targetTiltY: 0,
    parallaxX: 0,
    parallaxY: 0,
    targetParallaxX: 0,
    targetParallaxY: 0,
    photoBlend: 1, // 0 film -> 1 crisp photo (handover over 0.2s)
    weights: { lights: 0, neon: 0, lamps: 0, decks: 0, shutter: 0 } as SwitchWeights,
    targetWeights: { lights: 0, neon: 0, lamps: 0, decks: 0, shutter: 0 } as SwitchWeights,
    trip: null as TripState | null,
    keys: new Set<string>(),
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragStartLook: 0,
    dragMoved: false,
    interactions: 0,
    lastNode: 1,
    lastWalkMode: false,
    lastSettled: true,
    lastWaitPct: null as number | null,
    lastWaitHintUpdate: 0,
    lastTime: 0,
    rafId: 0,
    needsDraw: true,
    readyToDraw: false,
    lastMinimapTransform: '',
    filmLastKeyA: '',
    filmLastKeyB: '',
    pinCenterTarget: null as string | null,
    lastClipWaitIndex: -1,
    switchState: { ...DEFAULT_SWITCHES },
    openPinId: null as string | null,
    openPinScreen: null as { x: number; y: number } | null,
    isMobile: typeof window !== 'undefined' ? window.innerWidth <= 820 : false,
    viewW: typeof window !== 'undefined' ? window.innerWidth : 1440,
    viewH: typeof window !== 'undefined' ? window.innerHeight : 800,
    reducedMotion:
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    idleUploadTimer: 0,
  });

  // Sync discrete React values into simRef safely
  useEffect(() => {
    simRef.current.openPinId = openPinId;
  }, [openPinId]);

  useEffect(() => {
    simRef.current.switchState = switches;
    const tw = simRef.current.targetWeights;
    tw.lights = switches.lights ? 0 : 1;
    tw.neon = switches.neon ? 0 : 1;
    tw.lamps = switches.lamps ? 0 : 1;
    tw.decks = switches.decks ? 0 : 1;
    tw.shutter = switches.shutter ? 0 : 1;
    simRef.current.needsDraw = true;
    scheduleLoopRef.current();
  }, [switches]);

  // Body walk class & heading bottom CSS var
  const nodeDef = NODES[activeNode];
  const visibleSwitches = useMemo(
    () => ALL_SWITCHES.filter((s) => nodeDef.switches.includes(s.key)),
    [nodeDef]
  );

  useEffect(() => {
    document.body.classList.toggle('walk', isWalkMode);
    document.body.dataset.node = String(activeNode);
    document.body.dataset.settled = isSettled ? 'true' : 'false';
  }, [isWalkMode, activeNode, isSettled]);

  // Scroll active chip to center on mobile (or reset to start when in 3D view / Plan)
  useEffect(() => {
    if (!isMobile || !chipsRowRef.current) return;
    const container = chipsRowRef.current;
    if (!activeChipRef.current) {
      container.scrollTo({ left: 0, behavior: 'smooth' });
      return;
    }
    const chip = activeChipRef.current;
    const target = chip.offsetLeft - container.clientWidth * 0.5 + chip.clientWidth * 0.5;
    container.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [activeNode, isMobile]);

  const registerAnchor = useCallback((pinId: string, el: HTMLDivElement | null) => {
    if (el) pinAnchorsRef.current.set(pinId, el);
    else pinAnchorsRef.current.delete(pinId);
  }, []);

  const bumpInteraction = useCallback(() => {
    const s = simRef.current;
    s.interactions += 1;
    if (s.interactions >= 3) {
      setHintDismissed(true);
    }
  }, []);

  // Forward-declared loop starter ref
  const scheduleLoopRef = useRef<() => void>(() => {});

  const updateOverlayTransforms = useCallback(() => {
    const s = simRef.current;
    const node = Math.round(clamp(s.pos, 0, 6));
    const metrics = computeFrameMetrics(s.viewW, s.viewH, s.pos);
    const settleFactor = s.trip || Math.abs(s.speed) > 0.005 ? 0 : 1;
    const camX = metrics.shiftX + s.look + s.parallaxX * 0.012 * settleFactor;
    const camY = s.parallaxY * 0.008 * settleFactor;

    // Update pins directly on DOM
    const def = NODES[node];
    if (def) {
      for (const pin of def.pins) {
        const el = pinAnchorsRef.current.get(pin.id);
        if (!el) continue;
        const p = projectFrameToScreen(pin.x, pin.y, metrics, camX, camY);
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
        if (s.openPinId === pin.id) {
          if (
            !s.openPinScreen ||
            Math.abs(s.openPinScreen.x - p.x) > 3 ||
            Math.abs(s.openPinScreen.y - p.y) > 3
          ) {
            s.openPinScreen = p;
            setOpenPinScreen(p);
          }
        }
      }
    }

    // Update minimap SVG dot & cone
    if (minimapGroupRef.current && s.pos > 1.0) {
      const m = sampleMinimapPath(s.pos, s.look);
      const tf = `translate(${m.svgX.toFixed(1)} ${m.svgY.toFixed(1)}) rotate(${m.headingDeg.toFixed(1)})`;
      if (tf !== s.lastMinimapTransform) {
        s.lastMinimapTransform = tf;
        minimapGroupRef.current.setAttribute('transform', tf);
      }
    }
  }, []);

  // Immediately re-project newly mounted pins & minimap whenever node, viewport, or settle state changes
  useLayoutEffect(() => {
    updateOverlayTransforms();
  }, [activeNode, viewSize, isSettled, openPinId, updateOverlayTransforms]);

  const ensureShutterOpenOnInterior = useCallback((prevP: number, nextP: number) => {
    const crossedInto = (prevP <= 2.25 && nextP > 2.25) || (prevP >= 2.25 && nextP < 2.25);
    if (crossedInto && !simRef.current.switchState.shutter) {
      setSwitches((prev) => (prev.shutter ? prev : { ...prev, shutter: true }));
    }
  }, []);

  const goToNode = useCallback(
    (target: number) => {
      const s = simRef.current;
      const dest = Math.round(clamp(target, 0, 6));
      setOpenPinId(null);
      setOpenPinScreen(null);
      setSetupOpen(false);
      s.speed = 0;

      if (dest >= 2) setLastRoom(dest);

      // Start fetching destination base photo right away
      sceneRef.current?.preloadNode(dest, true);

      const dist = Math.abs(dest - s.pos);
      if (dist < 0.01 && !s.trip) {
        s.targetLook = 0;
        s.needsDraw = true;
        scheduleLoopRef.current();
        return;
      }

      // If shutter is closed and crossing between street (2) and interior (>=3), open shutter
      if ((s.pos <= 2.4 && dest >= 3) || (s.pos >= 3 && dest <= 2)) {
        setSwitches((prev) => (prev.shutter ? prev : { ...prev, shutter: true }));
      }
      // Restore non-light switches when traveling across nodes so film matches end photos
      if (dest !== Math.round(s.pos)) {
        setSwitches((prev) =>
          prev.decks && prev.neon && prev.lamps
            ? prev
            : { ...prev, decks: true, neon: true, lamps: true }
        );
      }

      const clipMgr = clipMgrRef.current;
      if (!clipMgr || !clipMgr.enabled || s.reducedMotion) {
        // Instant fallback cut (still smooth and complete)
        s.pos = dest;
        s.prevPos = dest;
        s.look = 0;
        s.targetLook = 0;
        s.tiltX = 0;
        s.tiltY = 0;
        s.targetTiltX = 0;
        s.targetTiltY = 0;
        s.photoBlend = 1;
        s.trip = null;
        setWaitHintPct(null);
        s.lastWaitPct = null;
        s.needsDraw = true;
        scheduleLoopRef.current();
        return;
      }

      // Prioritize needed clips for this trip & pre-warm starting frames
      const lo = Math.floor(Math.min(s.pos, dest));
      const hi = Math.ceil(Math.max(s.pos, dest));
      for (let i = lo; i < hi; i++) {
        if (i >= 0 && i < CLIPS.length) clipMgr.prioritize(i);
      }
      const firstClipIdx = clamp(
        dest > s.pos ? Math.floor(s.pos) : Math.max(0, Math.ceil(s.pos) - 1),
        0,
        CLIPS.length - 1
      );
      clipMgr.prewarmClip(firstClipIdx, dest > s.pos);

      const hasLook = Math.abs(s.look) > 0.015;
      const needsPrep = hasLook || s.weights.decks > 0.05 || s.weights.shutter > 0.05;

      s.targetLook = 0;
      s.targetTiltX = 0;
      s.targetTiltY = 0;
      s.trip = {
        phase: needsPrep ? 'prep' : 'waitClip',
        fromPos: s.pos,
        targetPos: dest,
        prepElapsed: 0,
        moveElapsed: 0,
        duration: tripDuration(s.pos, dest),
        waitClipIndex: dest > s.pos ? Math.floor(s.pos) : Math.max(0, Math.ceil(s.pos) - 1),
      };
      s.needsDraw = true;
      scheduleLoopRef.current();
    },
    []
  );

  // Main WebGL + ClipManager lifecycle (mount once)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const s = simRef.current;
    let scene: WebGLTourScene | null = null;

    try {
      scene = new WebGLTourScene(canvas);
      scene.resize(window.innerWidth, window.innerHeight);
      sceneRef.current = scene;
    } catch {
      sceneRef.current = null;
    }

    const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
    const clipMgr = new ClipManager(smallScreen, (clipIndex, snap) => {
      if (snap.status === 'ready' || snap.status === 'error') {
        s.needsDraw = true;
        scheduleLoopRef.current();
      } else if (s.trip && s.trip.phase === 'waitClip' && s.trip.waitClipIndex === clipIndex) {
        s.needsDraw = true;
        scheduleLoopRef.current();
      }
    });
    clipMgrRef.current = clipMgr;

    // Load node 1 (3D dollhouse) first; loader leaves as soon as photo + fonts are ready
    let photoReady = false;
    let fontsReady = false;
    let finished = false;

    const finishBoot = () => {
      if (finished || !photoReady || !fontsReady) return;
      finished = true;
      setLoaderProgress(1);
      s.readyToDraw = true;
      s.needsDraw = true;
      scheduleLoopRef.current();
      window.setTimeout(() => setLoaderDone(true), 120);

      // Start background loading remaining base photos & video clips without starving clips
      if (scene) {
        scene.preloadNode(1, false);
        for (const id of [2, 0, 3, 4, 5, 6]) {
          scene.preloadNode(id, true);
        }
      }
      clipMgr.start();
    };

    const fontPromise =
      document.fonts && typeof document.fonts.ready?.then === 'function'
        ? Promise.race([
            document.fonts.ready,
            new Promise((resolve) => window.setTimeout(resolve, 350)),
          ])
        : Promise.resolve();

    fontPromise.then(() => {
      fontsReady = true;
      setLoaderProgress((p) => Math.max(p, 0.55));
      finishBoot();
    });

    if (scene) {
      scene.loadInitialBase(
        1,
        () => {
          photoReady = true;
          setLoaderProgress(1);
          finishBoot();
        },
        (p) => setLoaderProgress((prev) => Math.max(prev, p))
      );
    } else {
      photoReady = true;
      finishBoot();
    }

    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const mobile = w <= 820;
      s.viewW = w;
      s.viewH = h;
      s.isMobile = mobile;
      setIsMobile(mobile);
      setViewSize({ w, h });
      sceneRef.current?.resize(w, h);
      s.needsDraw = true;
      scheduleLoopRef.current();
    };
    window.addEventListener('resize', onResize);

    // Frame step function
    const step = (now: number) => {
      s.rafId = 0;
      if (!s.lastTime) s.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTime) / 1000));
      s.lastTime = now;

      let keepRunning = false;

      // 1. Switch weight easing (rate 7 in to off, 9 out to on)
      const wKeys: SwitchKey[] = ['lights', 'neon', 'lamps', 'decks', 'shutter'];
      for (const k of wKeys) {
        const cur = s.weights[k];
        const tgt = s.targetWeights[k];
        const diff = tgt - cur;
        if (Math.abs(diff) > 0.008) {
          const rate = tgt > cur ? 7 : 9;
          s.weights[k] = cur + diff * (1 - Math.exp(-rate * dt));
          s.needsDraw = true;
          keepRunning = true;
        } else if (cur !== tgt) {
          s.weights[k] = tgt;
          s.needsDraw = true;
        }
      }

      // 2. Active trip choreography
      if (s.trip) {
        keepRunning = true;
        s.needsDraw = true;
        if (s.trip.phase === 'prep') {
          s.trip.prepElapsed += dt;
          if (
            s.trip.prepElapsed >= 0.45 ||
            (Math.abs(s.look) < 0.01 && s.weights.decks < 0.05 && s.weights.shutter < 0.05)
          ) {
            s.trip.phase = 'waitClip';
          }
        }

        if (s.trip.phase === 'waitClip') {
          const clipIdx = clamp(
            s.trip.targetPos > s.trip.fromPos
              ? Math.floor(s.trip.fromPos)
              : Math.max(0, Math.ceil(s.trip.fromPos) - 1),
            0,
            CLIPS.length - 1
          );
          s.trip.waitClipIndex = clipIdx;
          const st = clipMgr.getStatus(clipIdx);
          if (st.status === 'ready') {
            s.trip.phase = 'move';
            s.photoBlend = 0;
            if (s.lastWaitPct !== null) {
              s.lastWaitPct = null;
              setWaitHintPct(null);
            }
          } else if (st.status === 'error' || !clipMgr.enabled) {
            // Graceful fallback when clip decode fails in browser
            s.pos = s.trip.targetPos;
            s.prevPos = s.pos;
            s.photoBlend = 1;
            s.trip = null;
            if (s.lastWaitPct !== null) {
              s.lastWaitPct = null;
              setWaitHintPct(null);
            }
          } else {
            clipMgr.prioritize(clipIdx);
            const pct = Math.max(1, Math.min(99, Math.round(st.progress * 100)));
            if (pct !== s.lastWaitPct && now - s.lastWaitHintUpdate > 80) {
              s.lastWaitPct = pct;
              s.lastWaitHintUpdate = now;
              setWaitHintPct(pct);
            }
          }
        }

        if (s.trip && s.trip.phase === 'move') {
          s.trip.moveElapsed += dt;
          const rawT = clamp(s.trip.moveElapsed / Math.max(0.01, s.trip.duration), 0, 1);
          const eased = easeTrip(rawT);
          const nextPos = lerp(s.trip.fromPos, s.trip.targetPos, eased);
          s.direction = nextPos >= s.pos ? 1 : -1;
          s.prevPos = s.pos;
          s.pos = nextPos;
          ensureShutterOpenOnInterior(s.prevPos, s.pos);
          s.photoBlend = 0;

          if (rawT >= 1) {
            s.pos = s.trip.targetPos;
            s.prevPos = s.pos;
            s.trip = null;
            s.photoBlend = 0; // hand over to crisp photo over 0.2s
            sceneRef.current?.preloadNode(Math.round(s.pos), false);
          }
        }
      } else {
        // 3. Free walking via W/S, Up/Down, or scroll wheel
        const fwd = s.keys.has('KeyW') || s.keys.has('ArrowUp');
        const back = s.keys.has('KeyS') || s.keys.has('ArrowDown');
        const walkInput = (fwd ? 1 : 0) - (back ? 1 : 0);

        if (walkInput !== 0) {
          const targetSpeed = walkInput * 0.34;
          s.speed = s.speed + (targetSpeed - s.speed) * (1 - Math.exp(-8 * dt));
          keepRunning = true;
        } else if (Math.abs(s.speed) > 0.002) {
          s.speed = s.speed * Math.exp(-5 * dt);
          keepRunning = true;
        } else {
          s.speed = 0;
        }

        if (Math.abs(s.speed) > 0.0001) {
          const prev = s.pos;
          const desired = clamp(s.pos + s.speed * dt, 0, 6);
          const clipIdx = clamp(Math.floor(Math.min(prev, desired)), 0, CLIPS.length - 1);
          const clipReady = !clipMgr.enabled || clipMgr.isReady(clipIdx);
          const clipErr = clipMgr.getStatus(clipIdx).status === 'error';

          if (clipMgr.enabled && !clipReady && !clipErr && Math.abs(desired - prev) > 0.0001) {
            clipMgr.prioritize(clipIdx);
            const pct = Math.max(1, Math.min(99, Math.round(clipMgr.getStatus(clipIdx).progress * 100)));
            if (pct !== s.lastWaitPct && now - s.lastWaitHintUpdate > 80) {
              s.lastWaitPct = pct;
              s.lastWaitHintUpdate = now;
              setWaitHintPct(pct);
            }
          } else {
            if (s.lastWaitPct !== null) {
              s.lastWaitPct = null;
              setWaitHintPct(null);
            }
            s.direction = desired >= prev ? 1 : -1;
            s.prevPos = prev;
            s.pos = desired;
            ensureShutterOpenOnInterior(prev, desired);
            s.photoBlend = clipReady && clipMgr.enabled && !clipErr ? 0 : 1;
            s.needsDraw = true;
            if (s.openPinId) {
              setOpenPinId(null);
              setOpenPinScreen(null);
            }
          }
          keepRunning = true;
        } else if (Math.abs(s.pos - Math.round(s.pos)) > 0.001) {
          const nearest = Math.round(s.pos);
          if (Math.abs(s.pos - nearest) <= 0.16) {
            s.pos = s.pos + (nearest - s.pos) * (1 - Math.exp(-8 * dt));
            if (Math.abs(s.pos - nearest) < 0.002) {
              s.pos = nearest;
              s.photoBlend = 0;
            }
            s.needsDraw = true;
            keepRunning = true;
          }
        }
      }

      // 4. Handover from film to sharp photo over 0.2s on arrival
      const moving = Boolean(s.trip) || Math.abs(s.speed) > 0.002 || Math.abs(s.pos - Math.round(s.pos)) > 0.002;
      if (!moving && s.photoBlend < 1) {
        s.photoBlend = Math.min(1, s.photoBlend + dt / 0.2);
        s.needsDraw = true;
        keepRunning = true;
      }

      // 5. Look left/right (A/D, ArrowLeft/ArrowRight)
      const lookLeft = s.keys.has('KeyA') || s.keys.has('ArrowLeft');
      const lookRight = s.keys.has('KeyD') || s.keys.has('ArrowRight');
      const metrics = computeFrameMetrics(s.viewW, s.viewH, s.pos);
      if (!s.trip && (lookLeft || lookRight)) {
        const dir = (lookRight ? 1 : 0) - (lookLeft ? 1 : 0);
        if (metrics.maxLook > 0) {
          s.targetLook = clamp(s.targetLook + dir * 0.42 * dt, -metrics.maxLook, metrics.maxLook);
        } else {
          s.targetTiltX = clamp(dir * 0.035, -0.05, 0.05);
        }
        keepRunning = true;
      }

      s.targetLook = clamp(s.targetLook, -metrics.maxLook, metrics.maxLook);
      if (Math.abs(s.targetLook - s.look) > 0.0005) {
        s.look = s.look + (s.targetLook - s.look) * (1 - Math.exp(-7 * dt));
        s.needsDraw = true;
        keepRunning = true;
      } else if (s.look !== s.targetLook) {
        s.look = s.targetLook;
        s.needsDraw = true;
      }

      // 6. Drag tilt spring back on model views
      if (!s.dragging) {
        s.targetTiltX = 0;
        s.targetTiltY = 0;
      }
      if (Math.abs(s.targetTiltX - s.tiltX) > 0.0002 || Math.abs(s.targetTiltY - s.tiltY) > 0.0002) {
        s.tiltX += (s.targetTiltX - s.tiltX) * (1 - Math.exp(-9 * dt));
        s.tiltY += (s.targetTiltY - s.tiltY) * (1 - Math.exp(-9 * dt));
        s.needsDraw = true;
        keepRunning = true;
      } else if (s.tiltX !== s.targetTiltX || s.tiltY !== s.targetTiltY) {
        s.tiltX = s.targetTiltX;
        s.tiltY = s.targetTiltY;
        s.needsDraw = true;
      }

      // 7. Subtle mouse parallax when settled
      const settled = !moving && !s.trip;
      if (
        Math.abs(s.targetParallaxX - s.parallaxX) > 0.002 ||
        Math.abs(s.targetParallaxY - s.parallaxY) > 0.002
      ) {
        s.parallaxX += (s.targetParallaxX - s.parallaxX) * (1 - Math.exp(-6 * dt));
        s.parallaxY += (s.targetParallaxY - s.parallaxY) * (1 - Math.exp(-6 * dt));
        s.needsDraw = true;
        keepRunning = true;
      }

      // 8. Discrete UI state sync
      const nearestNode = Math.round(clamp(s.pos, 0, 6));
      if (nearestNode !== s.lastNode) {
        s.lastNode = nearestNode;
        setActiveNode(nearestNode);
        if (nearestNode >= 2) setLastRoom(nearestNode);
        sceneRef.current?.preloadNode(nearestNode, false);
      }

      const walk = s.pos > 1.3;
      if (walk !== s.lastWalkMode) {
        s.lastWalkMode = walk;
        setIsWalkMode(walk);
      }

      if (settled !== s.lastSettled) {
        s.lastSettled = settled;
        setIsSettled(settled);
      }

      // 9. Upload at most ONE pending photo texture while standing still
      if (settled && sceneRef.current?.hasPendingUploads() && now - s.idleUploadTimer > 30) {
        s.idleUploadTimer = now;
        const didUpload = sceneRef.current.flushOnePendingUpload(nearestNode);
        if (didUpload) {
          s.needsDraw = true;
          keepRunning = true;
        }
      }

      // 10. Render WebGL frame + update DOM overlays only when changed
      if (s.readyToDraw && (s.needsDraw || settled !== s.lastSettled)) {
        s.needsDraw = false;

        const filmState: FilmRenderState = {
          active: false,
          bitmapA: null,
          keyA: '',
          bitmapB: null,
          keyB: '',
          mix: 0,
          photoBlend: s.photoBlend,
          lightsOffFade: 0,
        };

        const isBetweenNodes = Math.abs(s.pos - nearestNode) > 0.002 || s.photoBlend < 1;
        if (isBetweenNodes && clipMgr.enabled && !s.reducedMotion) {
          const clipIdx = clamp(
            Math.abs(s.pos - nearestNode) <= 0.002
              ? Math.max(0, Math.min(CLIPS.length - 1, s.direction >= 0 ? nearestNode - 1 : nearestNode))
              : Math.floor(s.pos),
            0,
            CLIPS.length - 1
          );
          if (clipMgr.isReady(clipIdx)) {
            const rawFrac = clamp(s.pos - clipIdx, 0, 1);
            const warpedFrac = samplePlaybackTable(CLIPS[clipIdx].table, rawFrac);
            const count = clipMgr.getFrameCount(clipIdx);
            const fPos = warpedFrac * Math.max(1, count - 1);
            const idxA = Math.floor(fPos);
            const idxB = Math.min(count - 1, idxA + 1);
            const mix = fPos - idxA;

            const bmpA = clipMgr.getBitmap(clipIdx, idxA, s.direction) || clipMgr.getNearestBitmap(clipIdx, idxA);
            const bmpB = clipMgr.getBitmap(clipIdx, idxB, s.direction) || bmpA;
            if (bmpA || bmpB) {
              filmState.active = true;
              filmState.bitmapA = bmpA;
              filmState.keyA = `${clipIdx}:${idxA}`;
              filmState.bitmapB = bmpB;
              filmState.keyB = `${clipIdx}:${idxB}`;
              filmState.mix = mix;
              // Fade in lights-off film transform as camera reaches street (node 2)
              const streetFade = clamp((s.pos - 1.15) / 0.85, 0, 1);
              filmState.lightsOffFade = s.weights.lights * streetFade;
            }
          }
        }

        const settleFactor = settled ? 1 : 0;
        const camX = metrics.shiftX + s.look + s.parallaxX * 0.012 * settleFactor;
        const camY = s.parallaxY * 0.008 * settleFactor;

        sceneRef.current?.render(
          nearestNode,
          metrics,
          camX,
          camY,
          s.tiltX,
          s.tiltY,
          s.weights,
          filmState
        );

        updateOverlayTransforms();
      }

      if (keepRunning) {
        s.rafId = requestAnimationFrame(step);
      }
    };

    scheduleLoopRef.current = () => {
      if (!s.rafId) {
        s.lastTime = 0;
        s.rafId = requestAnimationFrame(step);
      }
    };

    return () => {
      if (s.rafId) cancelAnimationFrame(s.rafId);
      window.removeEventListener('resize', onResize);
      clipMgr.dispose();
      scene?.dispose();
      sceneRef.current = null;
      clipMgrRef.current = null;
    };
  }, [ensureShutterOpenOnInterior, updateOverlayTransforms]);

  // Global keyboard shortcuts (WASD, Arrows, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const s = simRef.current;

      if (e.key === 'Escape') {
        if (setupOpen) {
          setSetupOpen(false);
        } else if (openPinId) {
          setOpenPinId(null);
          setOpenPinScreen(null);
        } else if (Math.round(s.pos) !== 1) {
          goToNode(1);
        }
        return;
      }

      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
        if (!s.keys.has(e.code)) {
          s.keys.add(e.code);
          bumpInteraction();
        }
        if (s.trip && (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
          s.trip = null;
          setWaitHintPct(null);
        }
        s.needsDraw = true;
        scheduleLoopRef.current();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current.keys.delete(e.code);
    };

    const onBlur = () => {
      simRef.current.keys.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [bumpInteraction, goToNode, openPinId, setupOpen]);

  // Pointer drag, parallax & wheel on canvas
  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const s = simRef.current;
    s.dragging = true;
    s.dragMoved = false;
    s.dragStartX = e.clientX;
    s.dragStartY = e.clientY;
    s.dragStartLook = s.targetLook;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = simRef.current;
    if (s.dragging) {
      const dx = e.clientX - s.dragStartX;
      const dy = e.clientY - s.dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        s.dragMoved = true;
      }
      const metrics = computeFrameMetrics(s.viewW, s.viewH, s.pos);
      if (metrics.maxLook > 0) {
        const deltaLook = (-dx / Math.max(1, metrics.frameW)) * 1.15;
        s.targetLook = clamp(s.dragStartLook + deltaLook, -metrics.maxLook, metrics.maxLook);
      } else {
        // Gentle tilt on model views that springs back on release
        s.targetTiltX = clamp((dx / Math.max(1, s.viewW)) * 0.14, -0.06, 0.06);
        s.targetTiltY = clamp((dy / Math.max(1, s.viewH)) * 0.14, -0.06, 0.06);
      }
      s.needsDraw = true;
      scheduleLoopRef.current();
    } else if (e.pointerType === 'mouse') {
      s.targetParallaxX = (e.clientX / Math.max(1, s.viewW) - 0.5) * 2;
      s.targetParallaxY = (e.clientY / Math.max(1, s.viewH) - 0.5) * 2;
      s.needsDraw = true;
      scheduleLoopRef.current();
    }
  }, []);

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const s = simRef.current;
      if (!s.dragging) return;
      s.dragging = false;
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (s.dragMoved) {
        bumpInteraction();
      } else {
        // Clicking the scene closes any open card or setup panel
        if (openPinId) {
          setOpenPinId(null);
          setOpenPinScreen(null);
        }
        if (setupOpen) {
          setSetupOpen(false);
        }
      }
      s.needsDraw = true;
      scheduleLoopRef.current();
    },
    [bumpInteraction, openPinId, setupOpen]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const s = simRef.current;
      if (s.trip) {
        s.trip = null;
        setWaitHintPct(null);
      }
      const add = e.deltaY * 0.0011;
      s.speed = clamp(s.speed + add, -0.42, 0.42);
      bumpInteraction();
      s.needsDraw = true;
      scheduleLoopRef.current();
    },
    [bumpInteraction]
  );

  const toggleSwitch = useCallback((key: SwitchKey) => {
    setSwitches((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleDotToggle = useCallback(
    (pin: PinDef) => {
      if (openPinId === pin.id) {
        setOpenPinId(null);
        setOpenPinScreen(null);
        return;
      }
      const s = simRef.current;
      // On phones, pan photo to centre the tapped dot
      if (s.isMobile) {
        const metrics = computeFrameMetrics(s.viewW, s.viewH, s.pos);
        if (metrics.maxLook > 0) {
          s.targetLook = clamp(pin.x - 0.5, -metrics.maxLook, metrics.maxLook);
          s.needsDraw = true;
          scheduleLoopRef.current();
        }
      }
      const metrics = computeFrameMetrics(s.viewW, s.viewH, s.pos);
      const camX = metrics.shiftX + s.look;
      const p = projectFrameToScreen(pin.x, pin.y, metrics, camX, 0);
      setOpenPinId(pin.id);
      setOpenPinScreen(p);
      setSetupOpen(false);
    },
    [openPinId]
  );

  const handleAddToSetup = useCallback((pin: PinDef) => {
    if (pin.price === undefined) return;
    setSetupConfirmed(false);
    setSetupItems((prev) => {
      const existing = prev.find((item) => item.id === pin.id);
      if (existing) {
        return prev.map((item) =>
          item.id === pin.id ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [...prev, { id: pin.id, title: pin.title, price: pin.price!, qty: 1 }];
    });
    setBadgePopKey((k) => k + 1);
    setAddedPinId(pin.id);
    window.setTimeout(() => {
      setAddedPinId((cur) => (cur === pin.id ? null : cur));
    }, 900);
  }, []);

  const handleUpdateQty = useCallback((id: string, delta: number) => {
    setSetupItems((prev) =>
      prev
        .map((item) => (item.id === id ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  }, []);

  const handleConfirmOrder = useCallback(() => {
    setSetupConfirmed(true);
    setSetupItems([]);
  }, []);

  const setupCount = useMemo(() => calculateSetupCount(setupItems), [setupItems]);

  const showWalkHint = waitHintPct !== null || (isWalkMode && !hintDismissed);
  const currentTab: '3d' | 'walk' | 'plan' =
    activeNode === 0 ? 'plan' : activeNode === 1 ? '3d' : 'walk';

  return (
    <>
      <canvas
        ref={canvasRef}
        data-testid="tour-canvas"
        className={`stage-canvas${isDragging ? ' dragging' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      />

      <PinsLayer
        pins={nodeDef.pins}
        visible={isSettled}
        openPinId={openPinId}
        openPinScreen={openPinScreen}
        viewW={viewSize.w}
        viewH={viewSize.h}
        decksAvailable={switches.decks}
        addedPinId={addedPinId}
        registerAnchor={registerAnchor}
        onTagClick={goToNode}
        onDotToggle={handleDotToggle}
        onAddToSetup={handleAddToSetup}
      />

      <div className="ui-layer">
        <button
          type="button"
          className="logo d"
          onClick={() => goToNode(1)}
        >
          Bowl Room
        </button>

        <nav className="view-tabs" aria-label="View mode">
          <button
            type="button"
            className={`view-tab l${currentTab === '3d' ? ' active' : ''}`}
            aria-pressed={currentTab === '3d'}
            onClick={() => goToNode(1)}
          >
            3D view
          </button>
          <button
            type="button"
            className={`view-tab l${currentTab === 'walk' ? ' active' : ''}`}
            aria-pressed={currentTab === 'walk'}
            onClick={() => goToNode(lastRoom)}
          >
            Walk
          </button>
          <button
            type="button"
            className={`view-tab l${currentTab === 'plan' ? ' active' : ''}`}
            aria-pressed={currentTab === 'plan'}
            onClick={() => goToNode(0)}
          >
            Plan
          </button>
        </nav>

        <button
          type="button"
          className="setup-btn l"
          aria-expanded={setupOpen}
          onClick={() => {
            setSetupOpen((o) => !o);
            setOpenPinId(null);
            setOpenPinScreen(null);
          }}
        >
          <span>Your setup</span>
          <span
            key={badgePopKey}
            className={`setup-badge${badgePopKey > 0 ? ' pop' : ''}`}
          >
            {setupCount}
          </span>
        </button>

        <Minimap ref={minimapGroupRef} onOpenPlan={() => goToNode(0)} />

        <div
          key={activeNode}
          className="heading-block"
          aria-live="polite"
          style={
            {
              '--heading-bottom': headingBottomUnits(visibleSwitches.length),
            } as React.CSSProperties
          }
        >
          <h1 className="d heading-title">{nodeDef.heading}</h1>
          <p className="heading-copy">{nodeDef.paragraph}</p>
        </div>

        {visibleSwitches.length > 0 && (
          <div className="switch-panel" role="group" aria-label="Shop switches">
            {visibleSwitches.map((sw) => {
              const checked = switches[sw.key];
              return (
                <button
                  key={sw.key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  className="switch-row"
                  onClick={() => toggleSwitch(sw.key)}
                >
                  <span>{sw.label}</span>
                  <span className="switch-track" aria-hidden="true">
                    <span className="switch-knob" />
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div
          className={`walk-hint${showWalkHint ? ' visible' : ''}`}
          aria-live="polite"
        >
          {waitHintPct !== null ? (
            <span>Opening the way {waitHintPct}%</span>
          ) : isMobile ? (
            <span>Drag to look around</span>
          ) : (
            <>
              <span className="keycap l">WASD</span>
              <span>to walk. Drag to look around.</span>
            </>
          )}
        </div>

        <nav ref={chipsRowRef} className="room-chips" aria-label="Rooms">
          {ROOM_CHIPS.map((chip) => {
            const isActive = activeNode === chip.id;
            return (
              <button
                key={chip.id}
                ref={isActive ? activeChipRef : null}
                type="button"
                className={`room-chip l${isActive ? ' active' : ''}`}
                aria-current={isActive ? 'true' : undefined}
                onClick={() => goToNode(chip.id)}
              >
                {chip.label}
              </button>
            );
          })}
        </nav>
      </div>

      {setupOpen && (
        <SetupPanel
          items={setupItems}
          confirmed={setupConfirmed}
          onGoDeckWall={() => goToNode(3)}
          onUpdateQty={handleUpdateQty}
          onConfirmOrder={handleConfirmOrder}
        />
      )}

      <div className={`loader${loaderDone ? ' done' : ''}`} aria-hidden={loaderDone}>
        <div className="loader-word d">
          Bowl Room
          <span
            className="loader-fill"
            style={{ width: `${Math.round(loaderProgress * 100)}%` }}
          >
            Bowl Room
          </span>
        </div>
      </div>
    </>
  );
}
