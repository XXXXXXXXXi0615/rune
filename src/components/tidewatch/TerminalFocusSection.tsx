import { useLayoutEffect, type ReactNode } from 'react';
import { ClawdPactWindow } from '@/components/layout/ClawdPactWindow';
import { useFocusWindowStore } from '@/store/useFocusWindowStore';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import './TerminalFocusSection.css';

export function TerminalFocusSection({ children, onClose }: {
  children: ReactNode;
  onClose: () => void;
}) {
  const windowOpen = useFocusWindowStore(state => state.isOpen);
  const island = useFocusIslandStore(state => state.state);

  useLayoutEffect(() => {
    // A compatibility opener must not paint a second full workspace over the embedded one.
    if (windowOpen || island === 'window') useFocusWindowStore.getState().closeWindow();
  }, [windowOpen, island]);

  return <section className="terminal-focus-shell" aria-label="專注鐘" data-testid="terminal-focus-section">
    <header className="terminal-focus-heading"><h2>專注鐘</h2><p>離開此頁仍會繼續計時；暫停與結束由你決定。</p></header>
    <ClawdPactWindow presentation="embedded" onClose={onClose} />
    {children}
  </section>;
}
