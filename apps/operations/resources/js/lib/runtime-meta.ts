export type RuntimeMetaName =
    | 'app-name'
    | 'broadcasting-enabled'
    | 'reverb-key'
    | 'reverb-host'
    | 'reverb-port'
    | 'reverb-scheme'
    | 'map-provider'
    | 'map-plan'
    | 'map-use-case'
    | 'map-style-url'
    | 'map-attribution'
    | 'map-stadia-api-key';

export function readRuntimeMeta(name: RuntimeMetaName): string {
    if (typeof document === 'undefined') {
        return '';
    }

    return (
        document
            .querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
            ?.content.trim() ?? ''
    );
}
