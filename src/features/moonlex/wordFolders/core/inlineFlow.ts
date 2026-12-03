import { flowReducer, initialFlow, type FlowAction, type FolderFlowState } from './flow';
export function initialInlineFlow(id: string | null): FolderFlowState {
  return id ? { kind: 'peeking', folderId: id, epoch: 0 } : initialFlow(null);
}
/** Inline browsing is the resting state; closing a study returns to that exact folder. */
export function inlineFlowReducer(state: FolderFlowState, action: FlowAction): FolderFlowState {
  if (state.kind === 'peeking') {
    if (action.type === 'select') return action.folderId === state.folderId ? state : { ...state, folderId: action.folderId, epoch: state.epoch + 1 };
    if (action.type === 'close') return state;
  }
  const next = flowReducer(state, action);
  return next.kind === 'fan' && next.selectedId ? { kind: 'peeking', folderId: next.selectedId, epoch: next.epoch } : next;
}
