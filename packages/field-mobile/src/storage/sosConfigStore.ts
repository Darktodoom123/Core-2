import type { SosConfiguration, SosEmergencyAction } from '../types/index';
import { SqliteActorJsonStore } from './actorJsonStore';
import type { ActorStore } from './actorJsonStore';

export type SosConfigStore = ActorStore<SosConfiguration>;

function isValidAction(value: unknown): value is SosEmergencyAction {
    if (!value || typeof value !== 'object') {
        return false;
    }

    const record = value as Record<string, unknown>;

    return (
        typeof record.kind === 'string' &&
        typeof record.label === 'string' &&
        typeof record.uri === 'string'
    );
}

function parseSosConfig(value: unknown): SosConfiguration | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }

    const record = value as Record<string, unknown>;

    if (
        typeof record.automatic_retry_window_minutes !== 'number' ||
        !Number.isFinite(record.automatic_retry_window_minutes) ||
        !Array.isArray(record.actions)
    ) {
        return null;
    }

    return {
        ...(typeof record.enabled === 'boolean'
            ? { enabled: record.enabled }
            : {}),
        automatic_retry_window_minutes: record.automatic_retry_window_minutes,
        actions: record.actions.filter(isValidAction),
    };
}

export const sosConfigStore: SosConfigStore = new SqliteActorJsonStore({
    databaseName: 'core2-sos-config.db',
    table: 'sos_configs',
    column: 'config_json',
    parse: parseSosConfig,
});
