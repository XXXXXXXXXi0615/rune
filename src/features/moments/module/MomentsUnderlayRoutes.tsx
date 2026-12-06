import type { ReactNode } from 'react';
import { Routes } from 'react-router-dom';
import { useMomentsUnderlayLocation } from './momentsRoute';

/**
 * `<Routes>` for the app's pages. While the moments window is open the URL is `/chat/moments`, but the
 * page underneath must keep rendering as itself, so route matching uses the carried background location.
 */
export function MomentsUnderlayRoutes({ children }: { children: ReactNode }) {
  return <Routes location={useMomentsUnderlayLocation()}>{children}</Routes>;
}
