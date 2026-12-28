import type { PinDef } from '../data/tourData';
import { computePinCardPlacement } from '../utils/tourMath';

interface PinsLayerProps {
  pins: PinDef[];
  visible: boolean;
  openPinId: string | null;
  openPinScreen: { x: number; y: number } | null;
  viewW: number;
  viewH: number;
  decksAvailable: boolean;
  addedPinId: string | null;
  registerAnchor: (pinId: string, el: HTMLDivElement | null) => void;
  onTagClick: (targetNode: number) => void;
  onDotToggle: (pin: PinDef) => void;
  onAddToSetup: (pin: PinDef) => void;
}

export function PinsLayer({
  pins,
  visible,
  openPinId,
  openPinScreen,
  viewW,
  viewH,
  decksAvailable,
  addedPinId,
  registerAnchor,
  onTagClick,
  onDotToggle,
  onAddToSetup,
}: PinsLayerProps) {
  return (
    <div
      className={`pins-layer${visible ? ' visible' : ''}${openPinId ? ' has-open' : ''}`}
      aria-hidden={!visible}
    >
      {pins.map((pin) => {
        const isOpen = openPinId === pin.id;
        const placement =
          isOpen && openPinScreen
            ? computePinCardPlacement(openPinScreen.x, openPinScreen.y, viewW, viewH)
            : { alignX: 'right' as const, alignY: 'up' as const };
        const isAdded = addedPinId === pin.id;

        return (
          <div
            key={pin.id}
            ref={(el) => registerAnchor(pin.id, el)}
            className={`pin-anchor${isOpen ? ' is-open' : ''}`}
            data-pin-id={pin.id}
          >
            {pin.type === 'tag' && pin.targetNode !== undefined ? (
              <button
                type="button"
                className="pin-tag l"
                tabIndex={visible ? 0 : -1}
                onClick={() => onTagClick(pin.targetNode!)}
              >
                {pin.title}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="pin-dot"
                  tabIndex={visible ? 0 : -1}
                  aria-expanded={isOpen}
                  aria-label={pin.title}
                  onClick={() => onDotToggle(pin)}
                >
                  <span className="pin-dot-circle" />
                </button>
                {isOpen && (
                  <div
                    className={`pin-card ax-${placement.alignX} ay-${placement.alignY}`}
                    role="dialog"
                    aria-label={pin.title}
                  >
                    <h2 className="d pin-card-title">{pin.title}</h2>
                    <p className="pin-card-text">{pin.text}</p>
                    {pin.price !== undefined && pin.priceLabel && (
                      <div className="pin-card-row">
                        <span className="l pin-card-price">{pin.priceLabel}</span>
                        <button
                          type="button"
                          className="btn-pill l"
                          disabled={!decksAvailable}
                          onClick={() => onAddToSetup(pin)}
                        >
                          {!decksAvailable ? 'Restock Friday' : isAdded ? 'Added' : 'Add to setup'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
