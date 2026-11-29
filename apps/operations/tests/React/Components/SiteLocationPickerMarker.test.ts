import { describe, expect, it, vi } from 'vitest';
import {
    buildCraneSlotMarkerElement,
    buildSinglePinMarkerElement,
} from '@/components/maplibre/site-location-picker';

vi.mock('@/components/maplibre/maplibre-map', () => ({
    MapLibreMap: () => null,
    useMapLibre: () => ({}),
}));

describe('SiteLocationPicker marker DOM builders', () => {
    it('renders slotKey as literal text without parsing HTML payloads', () => {
        const xssPayload =
            '<img src=x onerror="alert(1)"><script>alert(2)</script>';

        const el = buildCraneSlotMarkerElement(
            {
                slotKey: xssPayload,
                jibRadiusMeters: 75,
            },
            true,
        );

        expect(el.className).toBe('tower-crane-marker-node');
        expect(el.querySelectorAll('img, script, iframe, svg')).toHaveLength(0);

        const spans = el.querySelectorAll('span');

        expect(spans).toHaveLength(2);
        expect(spans[0]?.textContent).toBe(xssPayload);
        expect(spans[1]?.textContent).toBe('(75m Jib)');

        const labelDiv = el.querySelector(
            '[data-slot-badge]',
        ) as HTMLElement | null;

        expect(labelDiv).not.toBeNull();
        expect(labelDiv?.style.backgroundColor).toBe('rgb(29, 78, 216)');
        expect(labelDiv?.style.border).toBe('2px solid rgb(255, 255, 255)');
    });

    it('applies unselected marker styling when slot is not selected', () => {
        const el = buildCraneSlotMarkerElement(
            {
                slotKey: 'TC-2',
                jibRadiusMeters: 60,
            },
            false,
        );

        const labelDiv = el.querySelector(
            '[data-slot-badge]',
        ) as HTMLElement | null;

        expect(labelDiv?.style.backgroundColor).toBe('rgb(37, 99, 235)');
        expect(labelDiv?.style.borderStyle).toBe('none');
    });

    it('builds the single pin anchor marker via DOM APIs', () => {
        const el = buildSinglePinMarkerElement();

        expect(el.className).toBe('site-pin-dropper-marker');
        expect(el.querySelector('span')?.textContent).toBe(
            'Tower Crane Anchor',
        );
    });
});
