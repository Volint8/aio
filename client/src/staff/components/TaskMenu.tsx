import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { MoreIcon } from '../icons';
import { ACTION_LABEL, type QuickAction } from '../taskActions';

type Props = {
  actions: QuickAction[];
  taskTitle: string;
  busy?: boolean;
  onPick: (action: QuickAction) => void;
};

/**
 * The ··· "More actions" menu. On phones it opens as a sheet from the bottom; elsewhere it drops down.
 * Delete asks once more inside the menu before anything happens.
 */
export default function TaskMenu({ actions, taskTitle, busy, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = (returnFocus = true) => {
    setOpen(false);
    setConfirming(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"], button');
    first?.focus();
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
        setConfirming(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, confirming]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      setConfirming(false);
      return;
    }
    if (confirming) return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (event.key === 'ArrowDown') next = (index + 1) % items.length;
    if (event.key === 'ArrowUp') next = (index - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    if (next >= 0) {
      event.preventDefault();
      items[next]?.focus();
    }
  };

  const pick = (action: QuickAction) => {
    if (action === 'delete') {
      setConfirming(true);
      return;
    }
    close();
    onPick(action);
  };

  if (actions.length === 0) return null;

  return (
    <div className="sa-menu-wrap">
      <button
        ref={buttonRef}
        type="button"
        className="sa-iconbtn"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={busy}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <MoreIcon />
      </button>
      {open && (
        <>
          <div className="sa-menu-backdrop" aria-hidden onClick={() => close(false)} />
          <div ref={menuRef} id={menuId} className="sa-menu" role={confirming ? 'dialog' : 'menu'} aria-label={confirming ? 'Delete task' : 'More actions'} onKeyDown={onKeyDown}>
            {confirming ? (
              <div className="sa-menu-confirm">
                <p><strong>Delete “{taskTitle}”?</strong></p>
                <p>It goes to Recently deleted, where an admin can bring it back.</p>
                <div className="sa-menu-confirm-actions">
                  <button type="button" className="sa-btn is-small" onClick={() => setConfirming(false)}>Keep it</button>
                  <button type="button" className="sa-btn is-small is-danger" onClick={() => { close(); onPick('delete'); }}>Delete task</button>
                </div>
              </div>
            ) : (
              actions.map((action) => (
                <button
                  key={action}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`sa-menu-item${action === 'delete' ? ' is-danger' : ''}`}
                  onClick={() => pick(action)}
                >
                  {ACTION_LABEL[action]}
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
