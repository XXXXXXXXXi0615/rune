import type { AgentProviderDescriptor, AgentTelemetryAdapter } from './agentRuntimeTelemetry';
import { codexProvider, codexTelemetryAdapter } from './codexTelemetryAdapter';
interface ProviderBinding { readonly descriptor: AgentProviderDescriptor; readonly adapter: AgentTelemetryAdapter }
/** Built-in read-only bindings. No registration, persistence or endpoint configuration. */
const providers: Readonly<Record<string, ProviderBinding>> = Object.freeze({
  'builtin:codex': Object.freeze({ descriptor: codexProvider, adapter: codexTelemetryAdapter }),
});
export const defaultAgentProvider = providers['builtin:codex'];
export function getAgentProvider(providerId: string): ProviderBinding | undefined {
  return Object.hasOwn(providers, providerId) ? providers[providerId] : undefined;
}
