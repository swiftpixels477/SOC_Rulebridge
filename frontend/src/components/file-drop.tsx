/**
 * FileDrop — animated file upload drop zone.
 *
 * Layout matches the reference design:
 *   ┌─────────────────────────────────────────┐
 *   │ Upload images          PNG, JPG, GIF…   │  ← white card
 *   │  ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  │
 *   │  │       [cloud icon tile]            │  │  ← dashed zone
 *   │  │  Drop images here or browse        │  │
 *   │  │  PNG, JPG, GIF, up to 10 MB each   │  │
 *   │  └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘  │
 *   │       [PNG] [JPG] [GIF]                  │
 *   │       Try one, drag it in or tap         │
 *   └─────────────────────────────────────────┘
 *
 * Animations:
 * - SVG dashed rect whose dashes march while dragging
 * - Cloud tile gulps on drop (GSAP), spins a conic arc while uploading
 * - File rows slide in with spring + stagger, photo-develop thumbnail,
 *   progress slider (sheen + knob), green wash + draw-in check on done
 * - GSAP hairline crack → shatter physics when a row is dismissed
 * - Radial ripple from drop point
 * - Shake + red message on wrong type / size
 * - ref.add() / ref.clear() imperative handle
 * - Reduced-motion safe throughout
 */

import { useTheme } from '@mui/material/styles';
import { gsap } from 'gsap';
import {
  AnimatePresence,
  animate,
  motion,
  useAnimate,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type Ref,
} from 'react';

/* ------------------------------------------------------------------ tokens */

type Tokens = Record<string, string>;
const useTokens = (): Tokens => useTheme().palette.crystalline as unknown as Tokens;

/* ------------------------------------------------------------------ constants */

const SVG_NS = 'http://www.w3.org/2000/svg';
const DEFAULT_ACCEPT: string[] = ['image/*'];

const CLOUD_PATH =
  'M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 17.7 8.6 4.5 4.5 0 0 1 17 18H7z M12 12v5 M9.5 14.5 12 12l2.5 2.5';
const CROSS_PATH = 'M6 6l12 12 M18 6 6 18';
const CHECK_PATH = 'M5 12.5l4.5 4.5L19 7.5';
const BIN_PATH =
  'M4 7h16 M10 11v6 M14 11v6 M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12 M9 7V4h6v3';
const FILE_PATH = 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z M14 3v5h5';

/* ------------------------------------------------------------------ public types */

export interface FileDropHandle {
  add: (files: File[] | FileList) => void;
  clear: () => void;
}

export interface FileDropProps {
  ref?: Ref<FileDropHandle>;
  /** Card heading, e.g. "Upload images" */
  title?: string;
  /** Short type hint shown top-right, e.g. "PNG, JPG, GIF up to 10 MB" */
  hint?: string;
  /** Sub-line inside the zone, e.g. "PNG, JPG, GIF, up to 10 MB each" */
  subline?: string;
  /** Accept spec for the hidden input + drop filter */
  accept?: string[];
  /** Label used in error messages, e.g. "Images" */
  acceptLabel?: string;
  /** Word used in the zone prompt, e.g. "images" */
  noun?: string;
  maxSize?: number;
  multiple?: boolean;
  disabled?: boolean;
  testId?: string;
  /**
   * Example chips shown below the zone.
   * Each chip: { label, bg, dot } where bg is a CSS background (color or gradient)
   * and dot is a CSS color for the circle.
   */
  chips?: { label: string; bg: string; dot: string }[];
  /** Caption under the chips, e.g. "Try one, drag it in or tap" */
  chipsCaption?: string;
  /**
   * Word for a finished file, when `upload` only checks it and sends nothing yet.
   * Defaults to "uploaded" on the row and "done" in the header counter.
   */
  doneWord?: string;
  upload?: (file: File, progress: (percent: number) => void) => Promise<void>;
  onUploaded?: (file: File) => void;
  onRemove?: (file: File) => void;
}

/* ------------------------------------------------------------------ internal */

type Status = 'uploading' | 'done';
interface Item {
  id: string;
  file: File;
  progress: number;
  status: Status;
  delay: number;
  url: string | null;
}

let seq = 0;
const nextId = () => `fd-${(seq += 1)}`;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function simulateUpload(_file: File, progress: (p: number) => void) {
  let pct = 0,
    last = performance.now();
  while (pct < 100) {
    await wait(40);
    const now = performance.now();
    const wobble = 0.55 + 0.9 * Math.abs(Math.sin(now / 240));
    pct = Math.min(100, pct + ((now - last) / 2000) * 100 * wobble * 0.9);
    last = now;
    progress(pct);
  }
}

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

function accepts(file: File, accept: string[]) {
  if (!accept.length) return true;
  const name = file.name.toLowerCase(),
    type = file.type.toLowerCase();
  return accept.some((r) => {
    const lo = r.toLowerCase();
    if (lo.startsWith('.')) return name.endsWith(lo);
    if (lo.endsWith('/*')) return type.startsWith(lo.slice(0, -1));
    return type === lo;
  });
}

function nameFromUrl(url: string) {
  try {
    const last = new URL(url).pathname.split('/').filter(Boolean).pop();
    return last ? decodeURIComponent(last) : '';
  } catch {
    return '';
  }
}

async function filesFromDrop(data: DataTransfer): Promise<File[]> {
  if (data.files.length > 0) return Array.from(data.files);
  let url = '',
    name = '',
    type = '';
  const dl = data.getData('DownloadURL');
  if (dl) {
    const a = dl.indexOf(':'),
      b = dl.indexOf(':', a + 1);
    if (a > 0 && b > a) {
      type = dl.slice(0, a);
      name = dl.slice(a + 1, b);
      url = dl.slice(b + 1);
    }
  }
  if (!url) {
    url =
      data
        .getData('text/uri-list')
        .split('\n')
        .map((l) => l.trim())
        .find((l) => l && !l.startsWith('#')) ?? '';
    const txt = data.getData('text/plain').trim();
    if (txt && txt !== url && txt.length < 120 && txt.includes('.') && !txt.includes('/'))
      name = txt;
  }
  if (!/^https?:/i.test(url)) return [];
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not fetch the dropped file.');
  const blob = await res.blob();
  return [
    new File([blob], name || nameFromUrl(url) || 'dropped-file', { type: blob.type || type }),
  ];
}

function hasPayload(dt: DataTransfer) {
  return Array.from(dt.types).some(
    (t) => t === 'Files' || t === 'DownloadURL' || t === 'text/uri-list',
  );
}

function isTouch() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: none)').matches
  );
}

/* ------------------------------------------------------------------ shatter */

type Point = [number, number];
interface Body {
  el: HTMLElement;
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  vr: number;
  shadow: boolean;
}

function shatter(
  row: HTMLElement,
  stage: HTMLElement,
  c: { card: string; border: string; ink: string; flake: string },
  onSplit: () => void,
) {
  const box = row.getBoundingClientRect();
  const w = box.width,
    h = box.height;
  const cx = w * (0.38 + Math.random() * 0.24);
  const steps = Math.max(4, Math.round(h / 9));
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const edge = i === 0 || i === steps;
    pts.push([cx + (edge ? 0 : (Math.random() - 0.5) * 16), (h * i) / steps]);
  }
  const pathD = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ');

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'fd-crack');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.style.cssText =
    'position:absolute;left:0;top:0;pointer-events:none;overflow:visible;z-index:3';
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', pathD);
  p.setAttribute('fill', 'none');
  p.setAttribute('stroke', c.ink);
  p.setAttribute('stroke-width', '1');
  p.setAttribute('stroke-linejoin', 'round');
  const len = typeof p.getTotalLength === 'function' ? p.getTotalLength() : h * 1.3;
  p.style.strokeDasharray = String(len);
  p.style.strokeDashoffset = String(len);
  svg.appendChild(p);
  row.appendChild(svg);

  const split = () => {
    const at = row.getBoundingClientRect(),
      st = stage.getBoundingClientRect();
    const left = at.left - st.left,
      top = at.top - st.top,
      P = 40;
    const first = pts[0],
      last = pts[pts.length - 1];
    const leftPoly: Point[] = [[-P, -P], [first[0], -P], ...pts, [last[0], h + P], [-P, h + P]];
    const rightPoly: Point[] = [
      [w + P, -P],
      [first[0], -P],
      ...pts,
      [last[0], h + P],
      [w + P, h + P],
    ];
    const polygon = (list: Point[]) =>
      `polygon(${list.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`;

    const bodies: Body[] = [];
    for (const [clip, ox, side] of [
      [polygon(leftPoly), cx / 2, -1],
      [polygon(rightPoly), (cx + w) / 2, 1],
    ] as [string, number, number][]) {
      const wrap = document.createElement('div');
      wrap.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px;pointer-events:none`;
      const clone = row.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('.fd-crack').forEach((n) => n.remove());
      clone.querySelectorAll('[data-testid]').forEach((n) => n.removeAttribute('data-testid'));
      clone.querySelectorAll('button').forEach((n) => n.setAttribute('tabindex', '-1'));
      clone.setAttribute('aria-hidden', 'true');
      Object.assign(clone.style, {
        position: 'absolute',
        left: '0px',
        top: '0px',
        width: `${w}px`,
        height: `${h}px`,
        margin: '0',
        transform: 'none',
        opacity: '1',
        visibility: 'visible',
        filter: 'none',
        overflow: 'hidden',
        boxSizing: 'border-box',
        borderRadius: '12px',
        background: c.card,
        boxShadow: `0 0 0 1px ${c.border}, 0 6px 18px rgba(0,0,0,0.12)`,
        clipPath: clip,
      });
      wrap.appendChild(clone);
      stage.appendChild(wrap);
      gsap.set(wrap, { transformOrigin: `${ox}px ${h / 2}px` });
      bodies.push({
        el: wrap,
        x: 0,
        y: 0,
        r: 0,
        vx: side * (70 + Math.random() * 70),
        vy: -(150 + Math.random() * 90),
        vr: side * (25 + Math.random() * 30),
        shadow: true,
      });
    }
    for (let i = 0; i < 5; i++) {
      const sz = 5 + Math.random() * 6;
      const flake = document.createElement('div');
      flake.style.cssText = `position:absolute;left:${left + cx - sz / 2}px;top:${top + Math.random() * h}px;width:${sz}px;height:${sz}px;background:${c.flake};clip-path:polygon(50% 0,100% 100%,0 100%);pointer-events:none`;
      stage.appendChild(flake);
      const dir = i % 2 === 0 ? -1 : 1;
      bodies.push({
        el: flake,
        x: 0,
        y: 0,
        r: Math.random() * 360,
        vx: dir * (60 + Math.random() * 160),
        vy: -(100 + Math.random() * 180),
        vr: dir * (200 + Math.random() * 300),
        shadow: false,
      });
    }
    row.style.visibility = 'hidden';
    onSplit();

    const LIFE = 1.1;
    let age = 0;
    for (const b of bodies) gsap.set(b.el, { x: 0 });
    const tick = (_t: number, dt: number) => {
      const s = Math.min(dt, 50) / 1000;
      age += s;
      const drag = Math.exp(-1.3 * s);
      const fade = age < 0.45 ? 1 : Math.max(0, 1 - (age - 0.45) / (LIFE - 0.45));
      for (const b of bodies) {
        b.vy += 2200 * s;
        b.vx *= drag;
        b.vy *= drag;
        b.x += b.vx * s;
        b.y += b.vy * s;
        b.r += b.vr * s;
        gsap.set(b.el, { x: b.x, y: b.y, rotation: b.r, opacity: fade });
        if (b.shadow)
          b.el.style.filter = `drop-shadow(0 ${2 + age * 20}px ${4 + age * 24}px rgba(0,0,0,${(0.2 * fade).toFixed(3)}))`;
      }
      if (age >= LIFE) {
        gsap.ticker.remove(tick);
        for (const b of bodies) b.el.remove();
      }
    };
    gsap.to(
      bodies.slice(0, 2).map((b) => b.el),
      {
        x: (i: number) => (i === 0 ? -2 : 2),
        duration: 0.04,
        repeat: 5,
        yoyo: true,
        ease: 'none',
        onComplete: () => gsap.ticker.add(tick),
      },
    );
  };
  gsap.to(p, { strokeDashoffset: 0, duration: 0.24, ease: 'power1.in', onComplete: split });
}

/* ------------------------------------------------------------------ Glyph */

function Glyph({
  d,
  size = 16,
  draw = false,
  reduce = false,
}: {
  d: string;
  size?: number;
  draw?: boolean;
  reduce?: boolean;
}) {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  return (
    <svg width={size} height={size} viewBox='0 0 24 24' aria-hidden='true' focusable='false'>
      {draw ? (
        <motion.path
          d={d}
          {...common}
          initial={{ pathLength: reduce ? 1 : 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: reduce ? 0 : 0.3, delay: reduce ? 0 : 0.12 }}
        />
      ) : (
        <path d={d} {...common} />
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ Roll */

function Roll({ text, reduce }: { text: string; reduce: boolean }) {
  return (
    <span style={{ position: 'relative', display: 'inline-block' }}>
      <AnimatePresence mode='popLayout' initial={false}>
        <motion.span
          key={text}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, filter: 'blur(4px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, filter: 'blur(4px)' }}
          transition={{ duration: reduce ? 0 : 0.22 }}
          style={{ display: 'inline-block' }}
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ------------------------------------------------------------------ SpinningArc */

function SpinningArc({ size, reduce }: { size: number; reduce: boolean }) {
  return (
    <motion.div
      aria-hidden='true'
      animate={reduce ? {} : { rotate: 360 }}
      transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
      style={{
        position: 'absolute',
        inset: -4,
        borderRadius: '50%',
        background: 'conic-gradient(from 0deg, transparent 60%, currentColor 100%)',
        opacity: 0.5,
        WebkitMask: `radial-gradient(farthest-side, transparent calc(100% - ${Math.round(size * 0.12)}px), #000 0)`,
        mask: `radial-gradient(farthest-side, transparent calc(100% - ${Math.round(size * 0.12)}px), #000 0)`,
        pointerEvents: 'none',
      }}
    />
  );
}

/* ------------------------------------------------------------------ FormatChip */

/** Colored app-icon-style chip showing a file format label */
function FormatChip({
  label,
  bg,
  dot,
  muted,
  reduce,
}: {
  label: string;
  bg: string;
  dot: string;
  muted: string;
  reduce: boolean;
}) {
  const [hot, setHot] = useState(false);
  return (
    <motion.div
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      animate={hot && !reduce ? { y: -3, scale: 1.06 } : { y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 22 }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        cursor: 'default',
        userSelect: 'none',
      }}
    >
      {/* app-icon tile */}
      <div
        style={{
          width: 52,
          height: 52,
          borderRadius: 14,
          background: bg,
          display: 'grid',
          placeItems: 'center',
          boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
          position: 'relative',
        }}
      >
        <div
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: dot,
            boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
          }}
        />
      </div>
      {/* label */}
      <span style={{ fontSize: 11, fontWeight: 700, color: muted, letterSpacing: '0.5px' }}>
        {label}
      </span>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ Row */

type RowIcon = 'cross' | 'check' | 'bin' | 'bin-quiet';

function Row({
  item,
  t,
  reduce,
  doneWord,
  onDismiss,
  register,
}: {
  item: Item;
  t: Tokens;
  reduce: boolean;
  doneWord: string;
  onDismiss: (id: string) => void;
  register: (id: string, el: HTMLElement | null) => void;
}) {
  const progress = useMotionValue(item.progress);
  const done = item.status === 'done';
  const [hot, setHot] = useState(false);
  const [touch] = useState(isTouch);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (reduce) {
      progress.set(item.progress);
      return;
    }
    const c = animate(progress, item.progress, { duration: 0.25, ease: 'linear' });
    return () => c.stop();
  }, [item.progress, progress, reduce]);

  useEffect(() => {
    if (!done || !touch) return;
    const id = setTimeout(() => setSettled(true), 1400);
    return () => clearTimeout(id);
  }, [done, touch]);

  const pct = useTransform(progress, (v) => `${Math.round(v)}%`);
  const fill = useTransform(progress, (v) => `${v}%`);
  const develop = useTransform(
    progress,
    [0, 100],
    ['blur(6px) grayscale(1)', 'blur(0px) grayscale(0)'],
  );
  const zoom = useTransform(progress, [0, 100], [1.14, 1]);

  const icon: RowIcon = !done ? 'cross' : hot ? 'bin' : settled ? 'bin-quiet' : 'check';
  const sp = reduce ? { duration: 0 } : { type: 'spring' as const, stiffness: 420, damping: 24 };

  return (
    <motion.li
      ref={(el) => register(item.id, el)}
      initial={
        reduce
          ? { opacity: 0, height: 'auto', marginTop: 8 }
          : { opacity: 0, height: 0, marginTop: 0, y: -10, filter: 'blur(6px)' }
      }
      animate={{ opacity: 1, height: 'auto', marginTop: 8, y: 0, filter: 'blur(0px)' }}
      exit={{
        opacity: 0,
        height: 0,
        marginTop: 0,
        transition: { duration: reduce ? 0 : 0.3, delay: reduce ? 0 : 0.1 },
      }}
      transition={
        reduce
          ? { duration: 0 }
          : { type: 'spring', stiffness: 260, damping: 28, delay: item.delay }
      }
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
      onFocus={() => setHot(true)}
      onBlur={() => setHot(false)}
      style={{ position: 'relative', overflow: 'hidden', listStyle: 'none', borderRadius: 12 }}
    >
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: 8,
          borderRadius: 12,
        }}
      >
        {/* green success wash */}
        {done && !reduce && (
          <motion.div
            aria-hidden='true'
            initial={{ x: '-100%', opacity: 0.9 }}
            animate={{ x: '100%', opacity: 0 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: `linear-gradient(90deg, transparent, ${t['color-success-bg']}, transparent)`,
            }}
          />
        )}

        {/* thumbnail */}
        <motion.div
          animate={done && !reduce ? { scale: [1, 1.12, 1] } : { scale: 1 }}
          transition={{ duration: 0.45 }}
          style={{
            width: 44,
            height: 44,
            flex: 'none',
            borderRadius: 10,
            overflow: 'hidden',
            background: t['color-bar-bg'],
          }}
        >
          <motion.div
            style={{
              width: '100%',
              height: '100%',
              display: 'grid',
              placeItems: 'center',
              color: t['color-text-muted'],
              filter: develop,
              scale: zoom,
            }}
          >
            {item.url ? (
              <img
                src={item.url}
                alt=''
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <Glyph d={FILE_PATH} size={22} />
            )}
          </motion.div>
        </motion.div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
            <span
              title={item.file.name}
              style={{
                fontWeight: 600,
                color: t['color-text'],
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {item.file.name}
            </span>
            <AnimatePresence initial={false}>
              {!done && (
                <motion.span
                  key='pct'
                  exit={{ opacity: 0 }}
                  style={{ color: t['color-text-muted'], fontVariantNumeric: 'tabular-nums' }}
                >
                  {pct}
                </motion.span>
              )}
            </AnimatePresence>
          </div>

          <div style={{ position: 'relative', height: 20, marginTop: 4 }}>
            <AnimatePresence initial={false}>
              {!done ? (
                <motion.div
                  key='slider'
                  role='progressbar'
                  aria-label={`Uploading ${item.file.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(item.progress)}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: reduce ? 0 : 0.25 }}
                  style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center' }}
                >
                  <div style={{ position: 'relative', width: '100%', height: 6 }}>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        borderRadius: 3,
                        overflow: 'hidden',
                        background: t['color-bar-bg'],
                      }}
                    >
                      <motion.div
                        style={{
                          width: fill,
                          height: '100%',
                          position: 'relative',
                          overflow: 'hidden',
                          borderRadius: 3,
                          background: t['color-brand-dark'],
                        }}
                      >
                        {!reduce && (
                          <motion.div
                            aria-hidden='true'
                            animate={{ x: ['-100%', '260%'] }}
                            transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                            style={{
                              position: 'absolute',
                              top: 0,
                              bottom: 0,
                              width: '60%',
                              background:
                                'linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)',
                            }}
                          />
                        )}
                      </motion.div>
                    </div>
                    <motion.span
                      aria-hidden='true'
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: fill,
                        width: 14,
                        height: 14,
                        marginLeft: -7,
                        marginTop: -7,
                        borderRadius: '50%',
                        background: '#fff',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
                      }}
                    />
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key='line'
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduce ? 0 : 0.25 }}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: 12,
                    color: t['color-success-text'],
                  }}
                >
                  {`${formatBytes(item.file.size)} · ${doneWord}`}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* dismiss / check button */}
        <button
          type='button'
          onClick={() => onDismiss(item.id)}
          aria-label={done ? `Remove ${item.file.name}` : `Cancel upload of ${item.file.name}`}
          style={{
            position: 'relative',
            flex: 'none',
            width: 28,
            height: 28,
            padding: 0,
            border: 0,
            borderRadius: '50%',
            background: 'transparent',
            cursor: 'pointer',
            color: t['color-text-muted'],
            outlineOffset: -2,
          }}
        >
          <AnimatePresence initial={false}>
            <motion.span
              key={icon}
              initial={reduce ? { opacity: 0 } : { scale: 0, rotate: -90, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
              transition={sp}
              style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}
            >
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  background:
                    icon === 'check'
                      ? t['color-success-icon']
                      : icon === 'bin'
                        ? t['color-danger']
                        : 'transparent',
                  color: icon === 'check' || icon === 'bin' ? '#fff' : t['color-text-muted'],
                }}
              >
                {icon === 'check' ? (
                  <Glyph d={CHECK_PATH} size={14} draw reduce={reduce} />
                ) : icon === 'cross' ? (
                  <Glyph d={CROSS_PATH} size={14} />
                ) : (
                  <Glyph d={BIN_PATH} size={14} />
                )}
              </span>
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
    </motion.li>
  );
}

/* ------------------------------------------------------------------ FileDrop */

const DEFAULT_CHIPS = [
  { label: 'PNG', bg: 'linear-gradient(135deg, #a8edea, #7ec8c8)', dot: '#1a7f7a' },
  { label: 'JPG', bg: 'linear-gradient(135deg, #f8b4b4, #c084a0)', dot: '#7c2d5e' },
  { label: 'GIF', bg: '#1a1a2e', dot: '#e2e4ea' },
];

export function FileDrop({
  ref,
  title = 'Upload files',
  hint,
  subline,
  accept = DEFAULT_ACCEPT,
  acceptLabel = 'Images',
  noun = 'images',
  maxSize,
  multiple = true,
  disabled = false,
  testId = 'file-input',
  chips,
  chipsCaption,
  doneWord,
  upload = simulateUpload,
  onUploaded,
  onRemove,
}: FileDropProps) {
  const t = useTokens();
  const reduce = useReducedMotion() ?? false;

  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [ripples, setRipples] = useState<{ id: string; x: number; y: number }[]>([]);
  const [glowKey, setGlowKey] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<Item[]>([]);
  const rowEls = useRef(new Map<string, HTMLElement>());
  const cancelled = useRef(new Set<string>());
  const breaking = useRef(new Set<string>());
  const depth = useRef(0);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [shakeScope, shakeAnimate] = useAnimate();
  const [tileScope, tileAnimate] = useAnimate<HTMLDivElement>();

  // marching dashes
  const dashOffset = useMotionValue(0);
  useEffect(() => {
    if (!dragging || reduce) return;
    const c = animate(dashOffset, [0, -12], { duration: 0.5, ease: 'linear', repeat: Infinity });
    return () => c.stop();
  }, [dragging, reduce, dashOffset]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(
    () => () => {
      for (const item of itemsRef.current) if (item.url) URL.revokeObjectURL(item.url);
      if (errorTimer.current) clearTimeout(errorTimer.current);
    },
    [],
  );

  const register = useCallback((id: string, el: HTMLElement | null) => {
    if (el) rowEls.current.set(id, el);
    else rowEls.current.delete(id);
  }, []);

  const fail = useCallback(
    (message: string) => {
      setError(message);
      if (errorTimer.current) clearTimeout(errorTimer.current);
      errorTimer.current = setTimeout(() => setError(''), 8000);
      const target = shakeScope.current;
      if (target && !reduce)
        void shakeAnimate(target, { x: [0, -8, 8, -5, 5, -2, 0] }, { duration: 0.4 });
    },
    [reduce, shakeAnimate, shakeScope],
  );

  const remove = useCallback(
    (id: string) => {
      if (breaking.current.has(id)) return;
      cancelled.current.add(id);
      const gone = () => {
        setItems((list) => list.filter((item) => item.id !== id));
        const url = itemsRef.current.find((item) => item.id === id)?.url;
        if (url) setTimeout(() => URL.revokeObjectURL(url), 1500);
      };
      const el = rowEls.current.get(id),
        stage = stageRef.current;
      if (!el || !stage || reduce || el.getBoundingClientRect().height === 0) {
        gone();
        return;
      }
      breaking.current.add(id);
      shatter(
        el,
        stage,
        {
          card: t['color-card-opaque'],
          border: t['color-border'],
          ink: t['color-text'],
          flake: t['color-text-muted'],
        },
        () => {
          breaking.current.delete(id);
          gone();
        },
      );
    },
    [reduce, t],
  );

  const dismiss = useCallback(
    (id: string) => {
      const file = itemsRef.current.find((item) => item.id === id)?.file;
      remove(id);
      if (file) onRemove?.(file);
    },
    [remove, onRemove],
  );

  const run = useCallback(
    async (item: Item) => {
      try {
        await upload(item.file, (pct) => {
          if (cancelled.current.has(item.id)) return;
          const next = Math.max(0, Math.min(100, pct));
          setItems((list) =>
            list.map((row) =>
              row.id === item.id ? { ...row, progress: Math.max(row.progress, next) } : row,
            ),
          );
        });
        if (cancelled.current.has(item.id)) return;
        setItems((list) =>
          list.map((row) => (row.id === item.id ? { ...row, progress: 100, status: 'done' } : row)),
        );
        setGlowKey((k) => k + 1);
        onUploaded?.(item.file);
      } catch (problem) {
        if (cancelled.current.has(item.id)) return;
        fail(problem instanceof Error && problem.message ? problem.message : 'Upload failed.');
        remove(item.id);
      }
    },
    [upload, onUploaded, fail, remove],
  );

  const add = useCallback(
    (incoming: File[]) => {
      if (disabled) return;
      const list = multiple ? incoming : incoming.slice(0, 1);
      const accepted: File[] = [];
      let problem = '';
      for (const file of list) {
        if (!accepts(file, accept))
          problem ||= `${file.name} is not supported. Use ${acceptLabel}.`;
        else if (maxSize && file.size > maxSize)
          problem ||= `${file.name} is larger than ${formatBytes(maxSize)}.`;
        else accepted.push(file);
      }
      if (problem) fail(problem);
      if (!accepted.length) return;
      if (!problem) setError('');
      if (!multiple) {
        for (const old of itemsRef.current) {
          cancelled.current.add(old.id);
          if (old.url) URL.revokeObjectURL(old.url);
        }
      }
      const batch: Item[] = accepted.map((file, index) => ({
        id: nextId(),
        file,
        progress: 0,
        status: 'uploading',
        delay: index * 0.12,
        url:
          file.type.startsWith('image/') && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : null,
      }));
      setItems((current) => (multiple ? [...current, ...batch] : batch));
      for (const item of batch) void run(item);
    },
    [disabled, multiple, accept, acceptLabel, maxSize, fail, run],
  );

  useImperativeHandle(
    ref,
    () => ({
      add: (files) => add(Array.from(files)),
      clear: () => {
        for (const item of itemsRef.current) remove(item.id);
      },
    }),
    [add, remove],
  );

  const burst = (x: number, y: number) => {
    setRipples((list) => [...list, { id: nextId(), x, y }]);
    const tile = tileScope.current;
    if (tile && !reduce)
      void tileAnimate(
        tile,
        { scaleY: [1, 0.82, 1.12, 1], scaleX: [1, 1.1, 0.94, 1], y: [0, 5, -4, 0] },
        { duration: 0.5 },
      );
  };

  const onDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (disabled || !hasPayload(e.dataTransfer)) return;
    depth.current += 1;
    setDragging(true);
  };
  const onDragLeave = () => {
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  };
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = disabled ? 'none' : 'copy';
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    if (disabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    burst(e.clientX - rect.left, e.clientY - rect.top);
    filesFromDrop(e.dataTransfer).then(add, (err: unknown) =>
      fail(err instanceof Error ? err.message : 'Could not read what was dropped.'),
    );
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  const done = items.filter((i) => i.status === 'done').length;
  const inFlight = items.length - done;
  const uploading = inFlight > 0;

  const zoneLine = error
    ? error
    : dragging
      ? 'Release to upload'
      : uploading
        ? `Uploading ${inFlight} file${inFlight === 1 ? '' : 's'}…`
        : `Drop ${noun} here or browse`;

  // Header counter: the accepted types until files arrive, then "n of m done".
  const counter =
    items.length > 0 ? `${done} of ${items.length} ${doneWord ?? 'done'}` : (hint ?? '');

  const showChips = chips ?? DEFAULT_CHIPS;

  return (
    /* ── outer white card ───────────────────────────────────────── */
    <div
      style={{
        position: 'relative',
        isolation: 'isolate',
        background: t['color-card-opaque'],
        border: `1px solid ${t['color-border']}`,
        borderRadius: 20,
        padding: '20px 20px 16px',
        boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
      }}
    >
      {/* success glow */}
      <div
        aria-hidden='true'
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: -1,
          borderRadius: 'inherit',
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {glowKey > 0 && !reduce && (
          <motion.div
            key={glowKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0], y: ['60%', '0%', '0%'] }}
            transition={{ duration: 1.6, ease: 'easeOut' }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: '55%',
              background: `radial-gradient(ellipse 80% 100% at 50% 100%, ${t['color-success-bg']}, transparent 70%)`,
            }}
          />
        )}
      </div>

      {/* ── header: bold title + right-aligned hint ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 15, fontWeight: 700, color: t['color-text-heading'] }}>
          {title}
        </span>
        {counter && (
          <span
            aria-live='polite'
            style={{
              fontSize: 12,
              color: t['color-text-muted'],
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <Roll text={counter} reduce={reduce} />
          </span>
        )}
      </div>

      {/* ── drop zone ── */}
      <div ref={shakeScope}>
        <motion.div
          animate={{ scale: dragging && !reduce ? 1.015 : 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        >
          <div
            role='button'
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled}
            onClick={() => {
              if (!disabled) inputRef.current?.click();
            }}
            onKeyDown={onKeyDown}
            onDragEnter={onDragEnter}
            onDragLeave={onDragLeave}
            onDragOver={onDragOver}
            onDrop={onDrop}
            style={
              {
                position: 'relative',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: '28px 20px 24px',
                textAlign: 'center',
                borderRadius: 14,
                cursor: disabled ? 'not-allowed' : 'pointer',
                outline: 'none',
                userSelect: 'none',
                backgroundColor: dragging ? t['color-surface-active'] : t['color-surface'],
                opacity: disabled ? 0.6 : 1,
                transition: 'background-color .2s ease',
              } as CSSProperties
            }
          >
            {/* SVG dashed border */}
            <svg
              aria-hidden='true'
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                overflow: 'visible',
                pointerEvents: 'none',
              }}
            >
              <motion.rect
                x={1}
                y={1}
                width='calc(100% - 2px)'
                height='calc(100% - 2px)'
                rx={13}
                fill='none'
                stroke={dragging ? t['color-brand-indigo'] : t['color-text-faint']}
                strokeOpacity={dragging ? 1 : 0.45}
                strokeWidth={1.5}
                strokeDasharray='6 6'
                style={{ strokeDashoffset: dashOffset }}
              />
            </svg>

            {/* ripples */}
            {ripples.map((rp) => (
              <motion.div
                key={rp.id}
                aria-hidden='true'
                initial={{ opacity: 0.4, scale: 0, x: rp.x - 40, y: rp.y - 40 }}
                animate={{ opacity: 0, scale: 3 }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                onAnimationComplete={() => setRipples((l) => l.filter((r) => r.id !== rp.id))}
                style={{
                  position: 'absolute',
                  width: 80,
                  height: 80,
                  borderRadius: '50%',
                  background: `radial-gradient(circle, ${t['color-focus-ring']}, transparent 70%)`,
                  pointerEvents: 'none',
                }}
              />
            ))}

            {/* cloud icon tile — gulps on drop, conic arc while uploading */}
            <div ref={tileScope} style={{ position: 'relative', width: 52, height: 52 }}>
              <AnimatePresence initial={false}>
                {uploading && !reduce && (
                  <motion.div
                    key='arc'
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    style={{ position: 'absolute', inset: 0, color: t['color-brand-teal'] }}
                  >
                    <SpinningArc size={52} reduce={reduce} />
                  </motion.div>
                )}
              </AnimatePresence>
              {/* lifts and inks while files hover over the zone */}
              <motion.div
                animate={{ y: dragging && !reduce ? -4 : 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: 14,
                  display: 'grid',
                  placeItems: 'center',
                  backgroundColor: dragging ? t['color-text'] : t['color-bar-bg'],
                  color: dragging ? t['color-card-opaque'] : t['color-text-muted'],
                  transition: 'background-color .2s ease, color .2s ease',
                }}
              >
                <Glyph d={CLOUD_PATH} size={22} />
              </motion.div>
            </div>

            {/* zone main line */}
            <p
              style={{
                margin: 0,
                fontSize: 14,
                fontWeight: 500,
                color: error
                  ? t['color-danger']
                  : dragging
                    ? t['color-brand-indigo']
                    : t['color-text'],
              }}
            >
              <Roll text={zoneLine} reduce={reduce} />
            </p>

            {/* sub-line */}
            {subline && !error && (
              <p style={{ margin: 0, fontSize: 12, color: t['color-brand-teal'] }}>{subline}</p>
            )}

            {/* hidden file input */}
            <input
              ref={inputRef}
              type='file'
              data-testid={testId}
              accept={accept.join(',')}
              multiple={multiple}
              style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                add(files);
              }}
            />
          </div>
        </motion.div>
      </div>

      {/* ── file rows ── */}
      {items.length > 0 && (
        <ul style={{ margin: '8px 0 0', padding: 0, position: 'relative' }}>
          <AnimatePresence initial={false}>
            {items.map((item) => (
              <Row
                key={item.id}
                item={item}
                t={t}
                reduce={reduce}
                doneWord={doneWord ?? 'uploaded'}
                onDismiss={dismiss}
                register={register}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}

      {/* ── format chips + caption (hidden once files are added) ── */}
      <AnimatePresence initial={false}>
        {items.length === 0 && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            style={{
              marginTop: 20,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', gap: 12 }}>
              {showChips.map((chip) => (
                <FormatChip
                  key={chip.label}
                  label={chip.label}
                  bg={chip.bg}
                  dot={chip.dot}
                  muted={t['color-text-muted']}
                  reduce={reduce}
                />
              ))}
            </div>
            {chipsCaption && (
              <p style={{ margin: 0, fontSize: 12, color: t['color-text-muted'] }}>
                {chipsCaption}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* shatter stage */}
      <div
        ref={stageRef}
        aria-hidden='true'
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          overflow: 'hidden',
          borderRadius: 'inherit',
        }}
      />
    </div>
  );
}
