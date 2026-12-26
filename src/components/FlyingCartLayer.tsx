import { useEffect, useRef } from 'react';
import { CHEF_HEAD_RED_URL } from '../constants';
import type { FlyingItem } from '../types';

interface FlyingCartLayerProps {
  items: FlyingItem[];
  onComplete: (id: string) => void;
}

function FlyingParticle({ item, onComplete }: { item: FlyingItem; onComplete: (id: string) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const dx = item.endX - item.startX;
    const dy = item.endY - item.startY;
    const arcLift = Math.min(-90, dy * 0.4 - 60);

    const anim = el.animate(
      [
        {
          transform: `translate(${item.startX}px, ${item.startY}px) scale(1)`,
          opacity: 1,
        },
        {
          transform: `translate(${item.startX + dx * 0.48}px, ${item.startY + dy * 0.25 + arcLift}px) scale(0.72) rotate(-10deg)`,
          opacity: 0.95,
          offset: 0.5,
        },
        {
          transform: `translate(${item.endX}px, ${item.endY}px) scale(0.22) rotate(12deg)`,
          opacity: 0.2,
        },
      ],
      {
        duration: 620,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      }
    );

    anim.onfinish = () => onComplete(item.id);
    return () => anim.cancel();
  }, [item, onComplete]);

  return (
    <div
      ref={ref}
      className="pointer-events-none fixed left-0 top-0 z-[120] -ml-7 -mt-7 h-14 w-14 overflow-hidden rounded-full border-2 border-[#C81D11] bg-white shadow-xl"
      style={{ willChange: 'transform, opacity' }}
    >
      <img
        src={item.image || CHEF_HEAD_RED_URL}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
      />
    </div>
  );
}

export function FlyingCartLayer({ items, onComplete }: FlyingCartLayerProps) {
  if (items.length === 0) return null;

  return (
    <>
      {items.map((item) => (
        <FlyingParticle key={item.id} item={item} onComplete={onComplete} />
      ))}
    </>
  );
}
