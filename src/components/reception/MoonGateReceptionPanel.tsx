import { useCallback, useEffect, useRef, type MouseEvent } from 'react';
import { MoonGateReceptionSurface } from './MoonGateReceptionSurface';
import './MoonGateReceptionPanel.css';

interface MoonGateReceptionPanelProps {
  ownerAuthorized: boolean;
  onRequestClose: () => void;
}

export function MoonGateReceptionPanel({ ownerAuthorized, onRequestClose }: MoonGateReceptionPanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const cancelClearConfirmationRef = useRef<() => void>(() => {});
  const leaveRequestRef = useRef<((continueAction?: () => void) => void) | null>(null);
  const closeRef = useRef(onRequestClose);

  useEffect(() => { closeRef.current = onRequestClose; }, [onRequestClose]);

  const finishClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.addEventListener('close', () => {
        closeRef.current();
      }, { once: true });
      dialog.close();
      return;
    }
    closeRef.current();
  }, []);

  const requestClose = useCallback(() => {
    const confirmationVisible = Boolean(dialogRef.current?.querySelector('.reception-clear .reception-danger'));
    if (confirmationVisible) {
      cancelClearConfirmationRef.current();
      return;
    }
    if (leaveRequestRef.current) leaveRequestRef.current(finishClose);
    else finishClose();
  }, [finishClose]);

  const registerLeaveRequest = useCallback((request: (continueAction?: () => void) => void) => {
    leaveRequestRef.current = request;
  }, []);

  const registerClearCancellation = useCallback((cancel: () => void) => {
    cancelClearConfirmationRef.current = cancel;
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    const handleCancel = (event: Event) => {
      event.preventDefault();
      requestClose();
    };
    dialog.addEventListener('cancel', handleCancel);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      if (dialog.open) dialog.close();
      const previous = previousFocusRef.current;
      window.requestAnimationFrame(() => previous?.focus());
    };
  }, [requestClose]);

  const handleBackdrop = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target === event.currentTarget) requestClose();
  };

  return (
    <dialog ref={dialogRef} className="reception-panel-dialog" aria-labelledby="reception-title" data-testid="reception-floating-panel" onClick={handleBackdrop}>
      <MoonGateReceptionSurface
        ownerAuthorized={ownerAuthorized}
        presentation="panel"
        onRequestClose={finishClose}
        onCancelClearConfirmationReady={registerClearCancellation}
        onLeaveRequestReady={registerLeaveRequest}
      />
    </dialog>
  );
}
