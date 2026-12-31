/** Whether the page section a header button acts on is listening yet. */
export interface Readiness {
    subscribe: (listener: () => void) => () => void;
    isReady: () => boolean;
}

export function createReadiness(): Readiness & { listen: () => () => void } {
    const listeners = new Set<() => void>();
    let listening = 0;
    const announce = () => listeners.forEach((listener) => listener());

    return {
        subscribe(listener) {
            listeners.add(listener);

            return () => listeners.delete(listener);
        },
        isReady: () => listening > 0,
        /** The section calls this once it listens; call the result when it stops. */
        listen() {
            listening += 1;
            announce();

            return () => {
                listening -= 1;
                announce();
            };
        },
    };
}

export const fuelExportReadiness = createReadiness();
