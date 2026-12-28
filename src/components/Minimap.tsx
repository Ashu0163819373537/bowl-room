import { forwardRef } from 'react';
import { PLAN_PHOTO_URL } from '../data/tourData';
import { resizerUrl } from '../utils/tourMath';

interface MinimapProps {
  onOpenPlan: () => void;
}

const MINIMAP_SRC = resizerUrl(PLAN_PHOTO_URL, 900, 86);

export const Minimap = forwardRef<SVGGElement, MinimapProps>(function Minimap({ onOpenPlan }, ref) {
  return (
    <button
      type="button"
      className="minimap-btn"
      onClick={onOpenPlan}
      aria-label="Open the plan"
    >
      <img
        src={MINIMAP_SRC}
        alt=""
        className="minimap-img"
        referrerPolicy="no-referrer"
        draggable={false}
      />
      <svg
        className="minimap-svg"
        viewBox="0 0 300 200"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <g ref={ref} transform="translate(144 176) rotate(0)">
          <path d="M0 0 L-26 -46 A53 53 0 0 1 26 -46Z" fill="rgba(245,244,238,0.82)" />
          <circle cx="0" cy="0" r="8.5" fill="#18191B" stroke="#D8F23C" strokeWidth="3.5" />
        </g>
      </svg>
    </button>
  );
});
