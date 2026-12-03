import { createContext } from 'react';
export const MotionContext = createContext<{ manualReduce: boolean; slow: number } | null>(null);
