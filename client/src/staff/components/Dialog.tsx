import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { trapFocus } from '../dialog';

type Props = {
  title: ReactNode;
  intro?: ReactNode;
  /** Extra things beside the title, like a DRAFT stamp. */
  badge?: ReactNode;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
  width?: number;
  /** While saving, Escape and the backdrop don't close it. */
  busy?: boolean;
};

/** A Classic modal: title and intro, a body, and a footer of buttons. Escape or the backdrop closes it. */
export default function Dialog({ title, intro, badge, onClose, footer, children, width = 640, busy = false }: Props) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(null);

  useEffect(() => {
    returnTo.current = document.activeElement;
    ref.current?.querySelector<HTMLElement>('input, textarea, select, button:not(.sa-x)')?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      (returnTo.current as HTMLElement | null)?.focus?.();
    };
  }, []);

  const close = () => {
    if (!busy) onClose();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    trapFocus(ref.current, event);
  };

  return (
    <div className="sa-modal" onKeyDown={onKeyDown} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={`${id}-h`} className="sa-dialog" style={{ maxWidth: width }}>
        <header className="sa-dialog-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 id={`${id}-h`} className="sa-serif">{title}</h2>
              {badge}
            </div>
            {intro && <p>{intro}</p>}
          </div>
          <button type="button" className="sa-x" aria-label="Close" onClick={close}>×</button>
        </header>
        <div className="sa-dialog-body">{children}</div>
        <footer className="sa-dialog-foot"><div className="sa-dialog-foot-actions">{footer}</div></footer>
      </div>
    </div>
  );
}
