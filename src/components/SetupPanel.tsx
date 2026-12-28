import { calculateSetupTotal, formatEuro, type SetupItem } from '../utils/tourMath';

interface SetupPanelProps {
  items: SetupItem[];
  confirmed: boolean;
  onGoDeckWall: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onConfirmOrder: () => void;
}

export function SetupPanel({
  items,
  confirmed,
  onGoDeckWall,
  onUpdateQty,
  onConfirmOrder,
}: SetupPanelProps) {
  const total = calculateSetupTotal(items);

  return (
    <aside className="setup-panel" aria-label="Your setup">
      {confirmed ? (
        <>
          <h2 className="d setup-panel-title">See you at the bowl.</h2>
          <p className="setup-panel-copy">
            Your setup is on the workbench, gripped and ready by Saturday. This is a demo, so
            nothing was ordered.
          </p>
        </>
      ) : items.length === 0 ? (
        <>
          <h2 className="d setup-panel-title">Still empty.</h2>
          <p className="setup-panel-copy">
            Walk to the deck wall and tap a dot on anything that looks good.
          </p>
          <button
            type="button"
            className="btn-pill l setup-cta"
            onClick={onGoDeckWall}
          >
            Go to the deck wall
          </button>
        </>
      ) : (
        <>
          <h2 className="d setup-panel-title">Your setup</h2>
          <ul className="setup-list">
            {items.map((item) => (
              <li key={item.id} className="setup-item">
                <span className="setup-item-name">{item.title}</span>
                <div className="qty-ctrl">
                  <button
                    type="button"
                    className="qty-btn"
                    aria-label={`Remove one ${item.title}`}
                    onClick={() => onUpdateQty(item.id, -1)}
                  >
                    −
                  </button>
                  <span className="qty-num">{item.qty}</span>
                  <button
                    type="button"
                    className="qty-btn"
                    aria-label={`Add one ${item.title}`}
                    onClick={() => onUpdateQty(item.id, 1)}
                  >
                    +
                  </button>
                </div>
                <span className="setup-item-total">{formatEuro(item.price * item.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="l setup-total-row">
            <span>Total</span>
            <span>{formatEuro(total)}</span>
          </div>
          <button
            type="button"
            className="btn-pill l setup-cta"
            onClick={onConfirmOrder}
          >
            Build it for Saturday
          </button>
        </>
      )}
    </aside>
  );
}
