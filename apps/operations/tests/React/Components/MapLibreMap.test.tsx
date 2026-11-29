import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MapLibreMap } from '@/components/maplibre/maplibre-map';

vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({
    default: '/worker.js',
}));

describe('MapLibreMap keyboard accessibility', () => {
    beforeEach(() => {
        Object.defineProperty(window, 'matchMedia', {
            writable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: false,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            })),
        });
    });

    it('does not add a duplicate tabindex on the outer wrapper around MapLibre canvas', () => {
        render(
            <MapLibreMap
                ariaLabel="Interactive live field location map"
                center={[121.02, 14.55]}
                zoom={10}
            />,
        );

        const appRegion = screen.getByRole('application', {
            name: 'Interactive live field location map',
        });

        expect(appRegion).not.toHaveAttribute('tabindex');
    });
});
