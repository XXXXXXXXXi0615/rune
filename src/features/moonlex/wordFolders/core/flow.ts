export type ActivePhase = 'drawing' | 'opening' | 'peeking' | 'folder-exit' | 'focus-enter' | 'deck' | 'focus-exit' | 'folder-restore' | 'returning';
export type FolderFlowState = { kind: 'fan'; selectedId: string | null; epoch: number } | { kind: ActivePhase; folderId: string; epoch: number };
export type FlowAction = { type: 'open'; folderId: string } | { type: 'select'; folderId: string } | { type: 'focus' } | { type: 'close' } | { type: 'advance'; phase: ActivePhase; epoch: number };
export const initialFlow = (selectedId: string | null = null): FolderFlowState => ({ kind: 'fan', selectedId, epoch: 0 });
export function flowReducer(state: FolderFlowState, action: FlowAction): FolderFlowState {
  switch (action.type) {
    case 'select': return state.kind === 'fan' ? { ...state, selectedId: action.folderId } : state;
    case 'open': return state.kind === 'fan' ? { kind: 'drawing', folderId: action.folderId, epoch: state.epoch + 1 } : state;
    case 'focus': return state.kind === 'peeking' ? { ...state, kind: 'folder-exit', epoch: state.epoch + 1 } : state;
    case 'close': {
      if (['fan', 'focus-exit', 'folder-restore', 'returning'].includes(state.kind) || state.kind === 'fan') return state;
      return { ...state, kind: ['folder-exit', 'focus-enter', 'deck'].includes(state.kind) ? 'focus-exit' : 'folder-restore', epoch: state.epoch + 1 };
    }
    case 'advance': {
      if (state.kind === 'fan' || action.epoch !== state.epoch || action.phase !== state.kind) return state;
      switch (state.kind) {
        case 'drawing': return { ...state, kind: 'opening' };
        case 'opening': return { ...state, kind: 'peeking' };
        case 'folder-exit': return { ...state, kind: 'focus-enter' };
        case 'focus-enter': return { ...state, kind: 'deck' };
        case 'focus-exit': return { ...state, kind: 'folder-restore' };
        case 'folder-restore': return { ...state, kind: 'returning' };
        case 'returning': return { kind: 'fan', selectedId: state.folderId, epoch: state.epoch };
        case 'peeking': case 'deck': return state;
      }
    }
  }
}
export function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || !!target.closest('input,textarea,select,[contenteditable="true"]'));
}
export function debugSlow(search: string): number { const n = Number(new URLSearchParams(search).get('slow')); return Number.isFinite(n) && n >= 1 ? Math.min(10, n) : 1; }
