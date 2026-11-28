'use client';

import { Eye } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

/**
 * Which round the overview panel is showing, shared by the panel's slides and the round list
 * under it: sliding the panel marks the matching row, and a row's name slides the panel to it.
 */
interface Focus {
  active: number | null;
  setActive: (roundId: number) => void;
  /** A request from the list to show a round; `seq` makes repeated requests distinct */
  jump: { roundId: number; seq: number } | null;
  jumpTo: (roundId: number) => void;
}

const RoundFocus = createContext<Focus | null>(null);

export function RoundFocusProvider({ initial, children }: { initial: number | null; children: ReactNode }) {
  const [active, setActive] = useState(initial);
  const [jump, setJump] = useState<Focus['jump']>(null);
  const jumpTo = useCallback((roundId: number) => setJump((prev) => ({ roundId, seq: (prev?.seq ?? 0) + 1 })), []);
  const value = useMemo(() => ({ active, setActive, jump, jumpTo }), [active, jump, jumpTo]);
  return <RoundFocus.Provider value={value}>{children}</RoundFocus.Provider>;
}

/** Elements whose load animation plays again when their slide comes into view */
const REPLAY = '.score-ring, .sheet-track-fill, .sheet-track-ripple';

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface RoundSlide {
  roundId: number;
  /** Short name on the year bar, e.g. 2570 */
  label: string;
  /** The round the lecturer should act on first */
  lead: boolean;
  node: ReactNode;
}

/**
 * The overview panel as a row of slides, one per round, with small dots under it (the one in
 * view stretches into a pill). Swipe on touch, drag with the mouse, scroll sideways on a
 * trackpad, or use the arrow keys once the strip has focus; native scroll snapping does the
 * sliding. The slide that comes into view replays its ring and path animations. The strip keeps
 * the height of its tallest slide and shorter cards stretch to it, so nothing below jumps.
 */
export function RoundCarousel({ slides }: { slides: RoundSlide[] }) {
  const focus = useContext(RoundFocus)!;
  const rootRef = useRef<HTMLElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const shown = useRef(focus.active);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  const [dragging, setDragging] = useState(false);

  const index = Math.max(
    0,
    slides.findIndex((slide) => slide.roundId === focus.active),
  );

  const scrollToIndex = useCallback((target: number, smooth: boolean) => {
    const scroller = scrollerRef.current;
    const slide = scroller?.children[target] as HTMLElement | undefined;
    if (!scroller || !slide) return;
    scroller.scrollTo({ left: slide.offsetLeft, behavior: smooth && !reducedMotion() ? 'smooth' : 'instant' });
  }, []);

  // Before hydration only the starting slide is laid out, so the server HTML shows it without a
  // jump; once hydrated every slide joins and the strip is scrolled to it before the first paint
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time switch after hydration
    setReady(true);
  }, []);
  useLayoutEffect(() => {
    if (ready) scrollToIndex(index, false);
    // only on the first ready render; later moves are user driven
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // The slide most in view becomes the focus; a new slide replays its animations
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!ready || !scroller) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const roundId = Number((entry.target as HTMLElement).dataset.roundId);
          if (roundId === shown.current) continue;
          shown.current = roundId;
          focus.setActive(roundId);
          if (reducedMotion()) continue;
          const parts = entry.target.querySelectorAll<HTMLElement>(REPLAY);
          parts.forEach((part) => (part.style.animation = 'none'));
          void (entry.target as HTMLElement).offsetWidth;
          parts.forEach((part) => (part.style.animation = ''));
        }
      },
      { root: scroller, threshold: 0.6 },
    );
    for (const slide of scroller.children) observer.observe(slide);
    return () => observer.disconnect();
  }, [ready, focus]);

  // A row in the list asked for its round: bring the panel into view and slide to it
  const jumpSeq = focus.jump?.seq;
  useEffect(() => {
    if (!focus.jump) return;
    const target = slides.findIndex((slide) => slide.roundId === focus.jump!.roundId);
    if (target < 0) return;
    const root = rootRef.current;
    if (root && root.getBoundingClientRect().top < 0) {
      root.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth', block: 'start' });
    }
    scrollToIndex(target, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpSeq]);

  // Mouse drag: snapping is off while the strip follows the pointer, then it settles on the
  // nearest slide. A drag that moved does not count as a click on a link inside the slide.
  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || slides.length < 2) return;
    drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft, moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    if (!state.moved && Math.abs(dx) < 6) return;
    if (!state.moved) {
      state.moved = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    event.currentTarget.scrollLeft = state.left - dx;
  }
  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const state = drag.current;
    drag.current = null;
    if (!state?.moved) return;
    setDragging(false);
    const scroller = event.currentTarget;
    const width = scroller.clientWidth || 1;
    const dx = event.clientX - state.x;
    // a short flick still moves one slide in its direction
    const from = Math.round(state.left / width);
    const target = Math.abs(dx) > width * 0.15 ? from + (dx < 0 ? 1 : -1) : from;
    scrollToIndex(Math.min(Math.max(target, 0), slides.length - 1), true);
    const swallow = (click: MouseEvent) => {
      click.preventDefault();
      click.stopPropagation();
    };
    scroller.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => scroller.removeEventListener('click', swallow, { capture: true }), 0);
  }

  if (slides.length === 0) return null;
  const many = slides.length > 1;

  return (
    <section ref={rootRef} aria-roledescription="carousel" aria-label="ภาพรวมแต่ละรอบ" className="scroll-mt-24 space-y-3">
      <div
        ref={scrollerRef}
        tabIndex={many ? 0 : undefined}
        aria-label={many ? 'เลื่อนซ้ายขวาเพื่อดูรอบอื่น' : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative flex gap-4 overflow-x-auto overscroll-x-contain rounded-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          dragging ? 'cursor-grabbing select-none' : `snap-x snap-mandatory ${many ? 'md:cursor-grab' : ''}`
        }`}
      >
        {slides.map((slide, at) => (
          <div
            key={slide.roundId}
            data-round-id={slide.roundId}
            aria-roledescription="slide"
            aria-label={`${at + 1} จาก ${slides.length}`}
            className={`w-full shrink-0 snap-start snap-always [&>section]:h-full ${ready || at === index ? '' : 'hidden'}`}
          >
            {slide.node}
          </div>
        ))}
      </div>

      {many ? (
        <div className="flex justify-center">
          {slides.map((slide, at) => (
            <button
              key={slide.roundId}
              type="button"
              aria-label={`ดูรอบปีการศึกษา ${slide.label}`}
              aria-current={at === index ? 'true' : undefined}
              title={slide.label}
              onClick={() => scrollToIndex(at, true)}
              className="group grid h-8 place-items-center px-1.5"
            >
              <span
                aria-hidden
                className={`block h-1.5 rounded-full transition-[width,background-color] duration-[220ms] ease-[cubic-bezier(0.23,1,0.32,1)] ${
                  at === index
                    ? 'w-6 bg-ink'
                    : `w-1.5 ${slide.lead ? 'bg-brand' : 'bg-line group-hover:bg-ink-muted'}`
                }`}
              />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

/** Clicks on these inside a row keep their own job instead of moving the panel */
const OWN_CLICK = 'a, button, input, select, textarea, label, form';

/**
 * A row of the round list. Clicking anywhere on it that is not a link or button slides the panel
 * to its round (the name stays a real button for keyboards). It tints on hover and stays tinted
 * in the brand's soft red while the panel shows its round.
 */
export function FocusRow({
  roundId,
  className,
  style,
  children,
}: {
  roundId: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const focus = useContext(RoundFocus);
  const on = focus?.active === roundId;
  return (
    <li
      data-focused={on || undefined}
      style={style}
      onClick={(event) => {
        if (!focus || (event.target as HTMLElement).closest(OWN_CLICK)) return;
        if (window.getSelection()?.toString()) return; // selecting text, not choosing the row
        focus.jumpTo(roundId);
      }}
      className={`group relative isolate ${focus ? 'cursor-pointer' : ''} ${className ?? ''}`}
    >
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-y-1.5 -inset-x-3 -z-10 rounded-xl transition-[background-color,opacity] duration-150 ease-out ${
          on ? 'bg-brand-soft opacity-100' : 'bg-line-soft/70 opacity-0 group-hover:opacity-100'
        }`}
      />
      {children}
    </li>
  );
}

/** "กำลังดูอยู่ด้านบน" beside the round's state while the panel shows it */
export function FocusMark({ roundId }: { roundId: number }) {
  const focus = useContext(RoundFocus);
  if (focus?.active !== roundId) return null;
  return (
    <span className="focus-mark inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap text-brand">
      <Eye aria-hidden size={14} strokeWidth={1.5} />
      กำลังดูอยู่ด้านบน
    </span>
  );
}

/** The round's name; inside the overview it slides the panel to this round */
export function FocusTitle({ roundId, children }: { roundId: number; children: ReactNode }) {
  const focus = useContext(RoundFocus);
  if (!focus) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => focus.jumpTo(roundId)}
      className="text-left underline-offset-4 hover:underline"
      title="ดูภาพรวมรอบนี้ด้านบน"
    >
      {children}
    </button>
  );
}

