'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Minimize } from 'lucide-react';

/**
 * Odak/tam ekran modunda görünen tek gezinme şeridi: sola dönüş, sağda çıkış.
 * Esc de aynı çıkışı tetikler; açık bir diyalog varsa ona bırakır.
 */
export function FocusBar({ onExit }: { onExit: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      onExit();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit]);

  return (
    <div className="focus-bar">
      <Link
        href="/"
        className="focus-bar-button"
        aria-label="Geri, oyunlar listesine dön"
      >
        <ArrowLeft size={18} aria-hidden="true" />
        <span>Geri</span>
      </Link>
      <button
        type="button"
        className="focus-bar-button"
        onClick={onExit}
        aria-label="Tam ekrandan çık"
      >
        <Minimize size={18} aria-hidden="true" />
        <span>Tam ekrandan çık</span>
      </button>
    </div>
  );
}
