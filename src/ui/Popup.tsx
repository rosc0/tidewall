import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';

interface Place { left: number; top: number; side: Side; tail: number; ring: DOMRect }
type Side = 'above' | 'below' | 'left' | 'right';

/** Wide enough to leave a raider's arrow showing. */
const GAP = 30;
const EDGE = 10;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high));

/** Finds a side of the target with room for the pop-up, and where its pointer should sit. */
export function placePopup(target: DOMRect, width: number, height: number, screenWidth: number, screenHeight: number): Omit<Place, 'ring'> {
  const room: Record<Side, boolean> = {
    above: target.top - GAP - height > EDGE,
    below: target.bottom + GAP + height < screenHeight - EDGE,
    left: target.left - GAP - width > EDGE,
    right: target.right + GAP + width < screenWidth - EDGE,
  };
  const side = (['above', 'below', 'left', 'right'] as const).find((s) => room[s]) ?? 'above';
  const midX = target.left + target.width / 2;
  const midY = target.top + target.height / 2;
  if (side === 'above' || side === 'below') {
    const left = clamp(midX - width / 2, EDGE, screenWidth - width - EDGE);
    const top = side === 'above' ? Math.max(EDGE, target.top - GAP - height) : target.bottom + GAP;
    return { left, top, side, tail: clamp(midX - left, 18, width - 18) };
  }
  const top = clamp(midY - height / 2, EDGE, screenHeight - height - EDGE);
  return { left: side === 'left' ? target.left - GAP - width : target.right + GAP, top, side, tail: clamp(midY - top, 18, height - 18) };
}

/**
 * A speech bubble that points at an element. It never blocks the game underneath.
 * `watch` changes whenever the target may have moved.
 */
export function Popup({ anchor, title, text, ring = false, watch, children }: {
  anchor: string; title: string; text: string; ring?: boolean; watch: unknown; children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);

  useLayoutEffect(() => {
    const move = () => {
      const target = document.querySelector(anchor)?.getBoundingClientRect();
      if (!target || !box.current) return setPlace(null);
      setPlace({ ...placePopup(target, box.current.offsetWidth, box.current.offsetHeight, innerWidth, innerHeight), ring: target });
    };
    move();
    addEventListener('resize', move);
    return () => removeEventListener('resize', move);
  }, [anchor, text, watch]);

  return (
    <>
      {ring && place && <div className="ring" style={{ left: place.ring.left, top: place.ring.top, width: place.ring.width, height: place.ring.height }} />}
      <div ref={box} className={`popup ${place?.side ?? ''}`} role="note" data-testid="popup"
        style={place ? { left: place.left, top: place.top, '--tail': `${place.tail}px` } as CSSProperties : { visibility: 'hidden' }}>
        <h2>{title}</h2>
        <p>{text}</p>
        {children && <div className="actions">{children}</div>}
      </div>
    </>
  );
}
