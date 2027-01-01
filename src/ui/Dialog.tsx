import { type ReactNode, useEffect, useRef } from 'react';

/** A centred panel that holds the game until it is answered. */
export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose?.(); }}>
      <h1>{title}</h1>
      {children}
    </dialog>
  );
}
