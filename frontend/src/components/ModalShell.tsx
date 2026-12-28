import React, { useEffect } from 'react';

interface ModalShellProps {
  titleId: string;
  /** Tailwind max-width class, e.g. "max-w-md". */
  width?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/** The dark backdrop and white card every dialog shares. Escape closes it. */
export const ModalShell: React.FC<ModalShellProps> = ({ titleId, width = 'max-w-md', onClose, children }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className={`bg-white border border-slate-200 rounded-xl ${width} w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto`}>
        {children}
      </div>
    </div>
  );
};
