export type ReceptionMessageStatus = 'local-unsent';

export interface ReceptionLocalMessage {
  id: string;
  content: string;
  createdAt: number;
  status: ReceptionMessageStatus;
}

export interface ReceptionLocalSession {
  id: string;
  createdAt: number;
  endedAt?: number;
  messages: ReceptionLocalMessage[];
}

export interface ReceptionPasscodeRecord {
  algorithm: 'pbkdf2-sha256-v1';
  salt: string;
  verifier: string;
  iterations: number;
  createdAt: number;
}

export interface ReceptionOfflineState {
  version: 1;
  passcode: ReceptionPasscodeRecord | null;
  activeSessionId: string | null;
  sessions: ReceptionLocalSession[];
}

