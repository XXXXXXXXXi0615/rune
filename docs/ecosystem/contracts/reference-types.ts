/**
 * Lunartide Ecosystem Phase 0 reference types.
 * Documentation only: no runtime validation, transport, persistence, or provider binding.
 */

export type PermissionScope =
  | 'lunartide.profile.read'
  | 'lunartide.focus.summary.read'
  | 'lunartide.quest.summary.read'
  | 'lunartide.iteration.read'
  | 'lunartide.notification.write'
  | 'voice.profile.read'
  | 'voice.profile.use'
  | 'voice.sample.write'
  | 'voice.training.request'
  | 'device.activity.summary.read'
  | 'device.notification.write'
  | 'device.restriction.write'
  | 'device.microphone.capture'
  | 'health.sleep.summary.read'
  | 'health.activity.summary.read'
  | 'location.city.read';

export type SensitivePermissionScope =
  | 'voice.sample.write'
  | 'voice.training.request'
  | 'device.activity.summary.read'
  | 'device.restriction.write'
  | 'device.microphone.capture'
  | 'health.sleep.summary.read'
  | 'health.activity.summary.read'
  | 'location.city.read';

export interface PairingChallenge {
  id: string;
  codeHash: string;
  expiresAt: number;
  requestedScopes: PermissionScope[];
  consoleInstanceId: string;
  nonce: string;
  state: 'pending' | 'approved' | 'expired' | 'revoked';
}

export interface PairingApproval {
  challengeId: string;
  deviceId: string;
  approvedScopes: PermissionScope[];
  deniedScopes: PermissionScope[];
  approvedAt: number;
  proof: string;
}

export interface DeviceCredentialDescriptor {
  id: string;
  deviceId: string;
  consoleInstanceId: string;
  grantedScopes: PermissionScope[];
  issuedAt: number;
  expiresAt: number;
  rotatedAt?: number;
  revokedAt?: number;
  keyId: string;
}

export interface PermissionGrant {
  scope: PermissionScope;
  granteeId: string;
  grantedAt: number;
  expiresAt?: number;
  revokedAt?: number;
  source: 'pairing' | 'manual' | 'system';
}

export interface PermissionScopeDefinition {
  scope: PermissionScope;
  description: string;
  sensitivity: 'standard' | 'sensitive';
  operation: 'read' | 'write' | 'execute';
  resourceOwner: 'lunartide' | 'moon_console' | 'lunaris_link';
  requiresSeparateConsent: boolean;
  defaultTtlSeconds?: number;
}

export interface VoiceProfile {
  id: string;
  displayName: string;
  providerId: string;
  providerVoiceId?: string;
  modelVersion?: string;
  languageTags: string[];
  status: 'draft' | 'collecting_samples' | 'training' | 'ready' | 'failed' | 'revoked';
  consent: {
    ownerConfirmed: boolean;
    thirdPartyVoice: boolean;
    consentRecordId?: string;
  };
  sampleAssetIds: string[];
  previewAssetId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface VoiceProfileSummary {
  id: string;
  displayName: string;
  version: string;
  languageTags: string[];
  status: 'ready' | 'revoked';
  previewAssetId?: string;
  updatedAt: number;
}

export type VoiceTrainingErrorCode =
  | 'consent_missing'
  | 'sample_invalid'
  | 'sample_insufficient'
  | 'provider_unavailable'
  | 'provider_rejected'
  | 'rate_limited'
  | 'unknown_safe';

export type SupervisionTrigger =
  | { type: 'schedule_started' }
  | { type: 'usage_limit_near'; thresholdMinutes: number }
  | { type: 'usage_limit_reached' }
  | { type: 'required_report_missing'; reportRuleId: string }
  | { type: 'focus_session_abandoned' }
  | { type: 'device_offline'; offlineMinutes: number };

export type SupervisionAction =
  | { type: 'notify'; requiredScope: 'device.notification.write'; templateId: string }
  | { type: 'request_report'; requiredScope: 'lunartide.notification.write'; reportRuleId: string }
  | { type: 'lock_lunartide'; requiredScope: 'device.restriction.write'; durationMinutes: number }
  | { type: 'restrict_configured_apps'; requiredScope: 'device.restriction.write'; appRuleIds: string[] }
  | { type: 'record_audit_event'; requiredScope?: never };

export interface SupervisionPolicy {
  id: string;
  name: string;
  enabled: boolean;
  targetDeviceIds: string[];
  requiredScopes: PermissionScope[];
  triggers: SupervisionTrigger[];
  actions: SupervisionAction[];
  escalation: {
    warningMinutes: number[];
    allowEmergencyOverride: true;
    requireOverrideReason: boolean;
  };
  schedule?: {
    timezone: string;
    daysOfWeek: number[];
    startTime: string;
    endTime: string;
  };
  createdAt: number;
  updatedAt: number;
}

export interface EmergencyOverride {
  id: string;
  policyId: string;
  deviceId: string;
  requestedAt: number;
  reason?: string;
  result: 'granted' | 'denied' | 'expired';
  auditEventId: string;
}

export type SyncMode = 'local_only' | 'paired_local' | 'cloud_assisted';

export interface DataDomainSyncRule {
  domain:
    | 'pairing_credential'
    | 'permission_grant'
    | 'voice_profile_metadata'
    | 'voice_sample'
    | 'supervision_policy'
    | 'device_activity_summary'
    | 'focus_summary'
    | 'quest_summary'
    | 'audit_event';
  sourceOfTruth: 'lunartide' | 'moon_console' | 'lunaris_link' | 'authorization_service';
  syncMode: SyncMode;
  retention: string;
  encryptionRequirement: 'platform_secure_storage' | 'at_rest_and_in_transit' | 'in_transit';
  offlineBehavior: string;
  conflictPolicy: string;
}

export interface AuditEvent {
  id: string;
  occurredAt: number;
  actorId: string;
  actorType: 'user' | 'console' | 'lunartide' | 'lunaris_link' | 'system';
  deviceId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  result: 'allowed' | 'denied' | 'failed' | 'revoked' | 'overridden';
  reasonCode?: string;
  scope?: PermissionScope;
  correlationId: string;
}
