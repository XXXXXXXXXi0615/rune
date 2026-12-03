import { useContext, useEffect, useState } from 'react';
import { MotionContext } from './motionContext';
import { debugSlow } from '../core/flow';
export function useMotion() {
  const settings = useContext(MotionContext);
  const [systemReduce, setSystemReduce] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { if (typeof matchMedia !== 'function') return; const media = matchMedia('(prefers-reduced-motion: reduce)'); const change = () => setSystemReduce(media.matches); media.addEventListener('change', change); return () => media.removeEventListener('change', change); }, []);
  return { reduce: systemReduce || !!settings?.manualReduce, slow: settings?.slow ?? (typeof location === 'undefined' ? 1 : debugSlow(location.search)) };
}
