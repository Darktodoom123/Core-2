import { createInertiaApp, router } from '@inertiajs/react';
import { installInertiaAuthSync } from './lib/auth-sync';
import { readRuntimeMeta } from './lib/runtime-meta';
import { installSosVisits } from './lib/sos-visit';

function resolveAppName(): string {
    return (
        readRuntimeMeta('app-name') ||
        import.meta.env.VITE_APP_NAME?.trim() ||
        'Core-2'
    );
}

if (typeof window !== 'undefined') {
    installInertiaAuthSync();
    installSosVisits();

    router.on('networkError', (event) => {
        if (event.detail.error instanceof Error) {
            console.error('[Inertia:NetworkError]', event.detail.error.message);
        }
    });

    router.on('httpException', (event) => {
        const response = event.detail.response;

        if (response && response.status >= 500) {
            console.error(
                `[Inertia:ServerError] Server returned HTTP ${response.status}`,
            );
        }
    });
}

createInertiaApp({
    title: (title) => {
        const appName = resolveAppName();

        return title ? `${title} - ${appName}` : appName;
    },
    progress: {
        color: '#4B5563',
    },
});
