import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_GATEWAY_ADVANCED,
  type GatewayAdvanced,
  type GatewayErrorKind,
  type GatewayTestResult,
} from '@/ai/gatewayConnection';

export const AI_GATEWAY_STORAGE_KEY = 'lunartide_ai_gateway_v1';

export type GatewayStatus = 'idle' | 'ok' | 'failed';

/** Non-secret gateway UI state. The key itself lives in `@/ai/gatewayCredential`. */
export interface AiGatewayState {
  baseUrl: string;
  status: GatewayStatus;
  latencyMs?: number;
  testedAt?: number;
  errorKind?: GatewayErrorKind;
  errorMessage?: string;
  /** Model ids returned by the last successful /models call. */
  models: string[];
  advanced: GatewayAdvanced;
  setBaseUrl: (baseUrl: string) => void;
  applyTestResult: (result: GatewayTestResult, at?: number) => void;
  setAdvanced: (patch: Partial<GatewayAdvanced>) => void;
  addCustomModel: (modelId: string) => void;
  reset: () => void;
}

const INITIAL = {
  baseUrl: '',
  status: 'idle' as GatewayStatus,
  latencyMs: undefined,
  testedAt: undefined,
  errorKind: undefined,
  errorMessage: undefined,
  models: [] as string[],
  advanced: DEFAULT_GATEWAY_ADVANCED,
};

export const useAiGatewayStore = create<AiGatewayState>()(
  persist(
    (set) => ({
      ...INITIAL,
      setBaseUrl: (baseUrl) => set({ baseUrl }),
      applyTestResult: (result, at = Date.now()) => set((state) => (result.ok
        ? { status: 'ok', latencyMs: result.latencyMs, testedAt: at, errorKind: undefined, errorMessage: undefined, models: result.models }
        : { status: 'failed', latencyMs: undefined, testedAt: at, errorKind: result.kind, errorMessage: result.message, models: state.models })),
      setAdvanced: (patch) => set((state) => ({ advanced: { ...state.advanced, ...patch } })),
      addCustomModel: (modelId) => set((state) => (
        state.models.includes(modelId) ? state : { models: [...state.models, modelId] }
      )),
      reset: () => set({ ...INITIAL }),
    }),
    {
      name: AI_GATEWAY_STORAGE_KEY,
      version: 1,
      partialize: (state) => ({
        baseUrl: state.baseUrl,
        status: state.status,
        latencyMs: state.latencyMs,
        testedAt: state.testedAt,
        errorKind: state.errorKind,
        errorMessage: state.errorMessage,
        models: state.models,
        advanced: state.advanced,
      }),
    },
  ),
);
