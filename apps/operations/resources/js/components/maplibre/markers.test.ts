import { strict as assert } from 'node:assert';
import { afterEach, test } from 'node:test';
import {
    FLEET_ASSET_CATEGORY_SVG_ATTRIBUTES,
    getFleetAssetCategorySvgPaths,
} from '../workspace/fleet/fleet-asset-category-icon-paths.js';
import {
    createAssetMarker,
    createPopupCard,
    createSosMarker,
    createWarehouseMarker,
    getSosMarkerPosition,
} from './markers';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

class FakeElement {
    public readonly children: FakeElement[] = [];
    public readonly dataset: Record<string, string> = {};
    public readonly style: Record<string, string> = {};
    public readonly attributes = new Map<string, string>();
    public readonly tagName: string;
    public readonly namespaceURI: string | null;
    public className = '';
    public textContent = '';
    public title = '';
    public type = '';

    constructor(tagName: string, namespaceURI: string | null = null) {
        this.tagName = tagName;
        this.namespaceURI = namespaceURI;
    }

    appendChild(child: FakeElement): FakeElement {
        this.children.push(child);

        return child;
    }

    append(...nodes: (FakeElement | string)[]): void {
        nodes.forEach((node) => {
            if (typeof node !== 'string') {
                this.children.push(node);
            }
        });
    }

    addEventListener(..._args: unknown[]): void {
        void _args;
    }

    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }
}

const fakeDocument = {
    createElement: (tagName: string) => new FakeElement(tagName),
    createElementNS: (namespaceURI: string, tagName: string) =>
        new FakeElement(tagName, namespaceURI),
};

function installFakeDocument(): void {
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: fakeDocument,
        writable: true,
    });
}

function removeFakeDocument(): void {
    Reflect.deleteProperty(globalThis, 'document');
}

function findByClass(root: FakeElement, className: string): FakeElement | null {
    if (root.className === className) {
        return root;
    }

    for (const child of root.children) {
        const match = findByClass(child, className);

        if (match) {
            return match;
        }
    }

    return null;
}

function findByTag(root: FakeElement, tagName: string): FakeElement | null {
    if (root.tagName === tagName) {
        return root;
    }

    for (const child of root.children) {
        const match = findByTag(child, tagName);

        if (match) {
            return match;
        }
    }

    return null;
}

function collectText(root: FakeElement): string {
    return [root.textContent, ...root.children.map(collectText)].join('');
}

function getSvgPathData(container: FakeElement | null): string[] {
    if (!container) {
        return [];
    }

    const svg = findByTag(container, 'svg');

    if (!svg) {
        return [];
    }

    return svg.children
        .filter(
            (child) =>
                child.tagName === 'path' &&
                child.namespaceURI === SVG_NAMESPACE,
        )
        .map((child) => child.attributes.get('d') ?? '');
}

function createMarker(
    status: 'active' | 'escalated' | 'acknowledged' | 'resolved' | 'cancelled',
    prefersReducedMotion = false,
): FakeElement {
    installFakeDocument();

    return createSosMarker({
        status,
        label: `SOS incident for Worker One (${status})`,
        prefersReducedMotion,
    }) as unknown as FakeElement;
}

afterEach(removeFakeDocument);

test('renders an unmistakable halo for active, escalated, and acknowledged SOS', () => {
    for (const status of ['active', 'escalated', 'acknowledged'] as const) {
        const marker = createMarker(status);
        const halo = findByClass(marker, 'maplibre-sos-marker__halo');
        const indicator = findByClass(marker, 'maplibre-sos-marker__indicator');

        assert.ok(halo, `${status} SOS should have a halo`);
        assert.equal(marker.className, 'maplibre-sos-marker');
        assert.equal(halo?.dataset.sosStatus, status);
        assert.ok(indicator);
        assert.equal(findByTag(indicator, 'svg')?.namespaceURI, SVG_NAMESPACE);
        assert.equal(getSvgPathData(indicator).length, 3);
        assert.equal(collectText(indicator), 'SOS');
        assert.equal(
            marker.attributes.get('aria-label'),
            'SOS incident for Worker One (' + status + ')',
        );
    }
});

test('keeps the SOS icon and accessible label while resolved or cancelled has no halo', () => {
    for (const status of ['resolved', 'cancelled'] as const) {
        const marker = createMarker(status);
        const indicator = findByClass(marker, 'maplibre-sos-marker__indicator');
        const surface = findByClass(marker, 'maplibre-sos-marker__surface');

        assert.equal(findByClass(marker, 'maplibre-sos-marker__halo'), null);
        assert.ok(indicator);
        assert.equal(findByTag(indicator, 'svg')?.namespaceURI, SVG_NAMESPACE);
        assert.equal(collectText(indicator), 'SOS');
        assert.ok(surface);
        assert.equal(findByTag(surface, 'svg')?.namespaceURI, SVG_NAMESPACE);
        assert.equal(getSvgPathData(surface).length, 3);
        assert.match(
            marker.attributes.get('aria-label') ?? '',
            /SOS incident for Worker One/,
        );
    }
});

test('uses a strong, motion-free fading halo when reduced motion is requested', () => {
    const marker = createMarker('active', true);
    const halo = findByClass(marker, 'maplibre-sos-marker__halo');

    assert.ok(halo);
    assert.match(halo?.style.animation ?? '', /^maplibre-sos-halo-fade /);
    assert.match(halo?.style.boxShadow ?? '', /0 0 0 6px/);
});

test('sets selection data and aria-pressed state when isSelected is provided', () => {
    installFakeDocument();

    const selected = createSosMarker({
        status: 'resolved',
        label: 'Resolved pin',
        isSelected: true,
    }) as unknown as FakeElement;
    const unselected = createSosMarker({
        status: 'cancelled',
        label: 'False alarm pin',
        isSelected: false,
    }) as unknown as FakeElement;

    assert.equal(selected.dataset.selected, 'true');
    assert.equal(selected.attributes.get('aria-pressed'), 'true');
    assert.equal(unselected.dataset.selected, 'false');
    assert.equal(unselected.attributes.get('aria-pressed'), 'false');
});

test('keeps the halo inside the same marker element that MapLibre repositions', () => {
    const marker = createMarker('acknowledged');
    const halo = findByClass(marker, 'maplibre-sos-marker__halo');
    const surface = findByClass(marker, 'maplibre-sos-marker__surface');

    assert.ok(halo);
    assert.ok(surface);
    assert.ok(marker.children.includes(halo));
    assert.ok(marker.children.includes(surface));
});

test('renders an accessible fixed warehouse marker', () => {
    installFakeDocument();

    const marker = createWarehouseMarker({
        label: 'Alibaton Yard & Warehouse',
        address:
            'Fochun Industrial Compound, Balagtas, 3016 Bulacan, Philippines',
    }) as unknown as FakeElement;

    assert.equal(marker.className, 'maplibre-warehouse-marker');
    assert.equal(marker.dataset.markerType, 'warehouse');
    assert.equal(
        marker.attributes.get('aria-label'),
        'Alibaton Yard & Warehouse. Fochun Industrial Compound, Balagtas, 3016 Bulacan, Philippines',
    );
    assert.equal(
        marker.title,
        'Fochun Industrial Compound, Balagtas, 3016 Bulacan, Philippines',
    );
    const surface = findByClass(marker, 'maplibre-warehouse-marker__surface');
    assert.ok(
        surface,
        'Warehouse marker should include a visible facility icon',
    );
    const svg = findByTag(surface, 'svg');
    assert.equal(svg?.namespaceURI, SVG_NAMESPACE);
    assert.equal(svg?.attributes.get('aria-hidden'), 'true');
    assert.equal(getSvgPathData(surface).length, 4);
});

test('renders a distinct accessible equipment silhouette for each asset category', () => {
    const categories = [
        'tower_cranes',
        'mobile_cranes',
        'heavy_equipment',
        'transport',
        'other',
    ] as const;
    const silhouettes = new Set<string>();

    for (const category of categories) {
        installFakeDocument();
        const marker = createAssetMarker({
            category,
            freshness: 'fresh',
            isSelected: false,
            label: `CR-001, ${category}, fresh location`,
        }) as unknown as FakeElement;
        const surface = findByClass(marker, 'maplibre-asset-marker__surface');
        const svg = surface ? findByTag(surface, 'svg') : null;
        const paths = getSvgPathData(surface);

        assert.equal(marker.dataset.category, category);
        assert.match(
            marker.attributes.get('aria-label') ?? '',
            new RegExp(category),
        );
        assert.ok(svg);
        assert.equal(svg.namespaceURI, SVG_NAMESPACE);

        for (const [attr, expectedValue] of Object.entries(
            FLEET_ASSET_CATEGORY_SVG_ATTRIBUTES,
        )) {
            assert.equal(svg.attributes.get(attr), expectedValue);
        }

        assert.deepEqual(paths, [...getFleetAssetCategorySvgPaths(category)]);
        silhouettes.add(paths.join('|'));
    }

    assert.equal(silhouettes.size, categories.length);
});

test('keeps freshness and selection as separate marker states', () => {
    installFakeDocument();
    const marker = createAssetMarker({
        category: 'mobile_cranes',
        freshness: 'delayed',
        isSelected: true,
        label: 'MC-01, Mobile cranes, delayed location',
    }) as unknown as FakeElement;

    assert.equal(marker.dataset.freshness, 'delayed');
    assert.equal(marker.dataset.selected, 'true');
    assert.equal(marker.attributes.get('aria-pressed'), 'true');
    assert.match(marker.attributes.get('aria-label') ?? '', /Mobile cranes/);
});

test('follows the affected worker when a newer live location replaces the SOS snapshot', () => {
    const incident = {
        location: {
            latitude: 14.61,
            longitude: 121.02,
        },
    } as never;
    const initialLocation = {
        latitude: 14.62,
        longitude: 121.03,
    } as never;
    const updatedLocation = {
        latitude: 14.63,
        longitude: 121.04,
    } as never;

    assert.deepEqual(
        getSosMarkerPosition(incident, initialLocation),
        [121.03, 14.62],
    );
    assert.deepEqual(
        getSosMarkerPosition(incident, updatedLocation),
        [121.04, 14.63],
    );
    assert.deepEqual(getSosMarkerPosition(incident), [121.02, 14.61]);

    const incidentWithoutLocation = {
        location: null,
    } as never;
    const assetLocation = {
        latitude: 14.65,
        longitude: 121.06,
    } as never;
    assert.deepEqual(
        getSosMarkerPosition(incidentWithoutLocation, undefined, assetLocation),
        [121.06, 14.65],
    );
});

test('createPopupCard renders title, subtitle, semantic status, structured fields, and actions', () => {
    installFakeDocument();

    let copied = false;
    let selected = false;

    const popup = createPopupCard({
        title: 'CRN-101 · Zoomlion TC7035',
        subtitle: 'Stationary / Tower Crane',
        status: 'Live (≤2m)',
        statusTone: 'success',
        badge: 'SOS: Active (Medical)',
        badgeTone: 'danger',
        fields: [
            { label: 'Personnel', value: 'Dev Crane Operator' },
            { label: 'Dispatch', value: 'DSP-2026-089 — BGC High-Rise Lift' },
            { label: 'Movement', value: 'Stationary' },
            { label: 'Captured', value: '9:56:34 PM' },
        ],
        locationName: 'Santa Mesa, Manila',
        coordinateText: '14.59950, 121.01420',
        onCopyCoordinates: () => {
            copied = true;
        },
        actionButton: {
            label: 'Select Resource',
            onClick: () => {
                selected = true;
            },
        },
    }) as unknown as FakeElement;

    assert.equal(popup.className, 'maplibre-popup-card');

    const titleEl = findByClass(popup, 'maplibre-popup-card__title');
    assert.equal(titleEl?.textContent, 'CRN-101 · Zoomlion TC7035');

    const subtitleEl = findByClass(popup, 'maplibre-popup-card__subtitle');
    assert.equal(subtitleEl?.textContent, 'Stationary / Tower Crane');

    const statusEl = findByClass(
        popup,
        'maplibre-popup-card__status maplibre-popup-card__status--success',
    );
    assert.ok(statusEl, 'Should render success status badge');

    const badgeEl = findByClass(
        popup,
        'maplibre-popup-card__alert-badge maplibre-popup-card__alert-badge--danger',
    );
    assert.ok(badgeEl, 'Should render emergency badge');
    assert.equal(badgeEl?.textContent, 'SOS: Active (Medical)');

    const fieldsContainer = findByClass(popup, 'maplibre-popup-card__fields');
    assert.ok(fieldsContainer, 'Should render fields container');
    assert.equal(fieldsContainer?.children.length, 4);

    const locationTextEl = findByClass(
        popup,
        'maplibre-popup-card__location-text',
    );
    assert.equal(locationTextEl?.textContent, 'Santa Mesa, Manila');

    const coordEl = findByClass(popup, 'maplibre-popup-card__coord-text');
    assert.equal(coordEl?.textContent, '14.59950, 121.01420');

    const copyBtn = findByClass(popup, 'maplibre-popup-card__copy');
    assert.ok(copyBtn, 'Should render copy button');

    const actionBtn = findByClass(popup, 'maplibre-popup-card__action-btn');
    assert.ok(actionBtn, 'Should render action button');
    assert.equal(actionBtn?.textContent, 'Select Resource');

    assert.equal(copied, false);
    assert.equal(selected, false);
});

test('createPopupCard renders clean location name without copy button or action button when omitted', () => {
    installFakeDocument();

    const popup = createPopupCard({
        title: 'CRN-101 · Zoomlion TC7035',
        subtitle: 'Stationary / Tower Crane',
        status: 'Live (≤2m)',
        statusTone: 'success',
        fields: [
            { label: 'Personnel', value: 'Dev Crane Operator' },
            { label: 'Dispatch', value: 'DSP-2026-089 — BGC High-Rise Lift' },
        ],
        locationName: 'Santa Mesa, Manila',
    }) as unknown as FakeElement;

    const locationTextEl = findByClass(
        popup,
        'maplibre-popup-card__location-text',
    );
    assert.equal(locationTextEl?.textContent, 'Santa Mesa, Manila');

    const copyBtn = findByClass(popup, 'maplibre-popup-card__copy');
    assert.equal(copyBtn, null, 'Copy button should not render when omitted');

    const actionBtn = findByClass(popup, 'maplibre-popup-card__action-btn');
    assert.equal(
        actionBtn,
        null,
        'Action button should not render when omitted',
    );
});

test('radiates two staggered ping rings for a live SOS', () => {
    for (const status of ['active', 'escalated', 'acknowledged'] as const) {
        const marker = createMarker(status);
        const pings = marker.children.filter(
            (child) => child.className === 'maplibre-sos-marker__ping',
        );

        assert.equal(pings.length, 2, `${status} SOS should ping`);
        assert.deepEqual(
            pings.map((ping) => ping.dataset.pingIndex),
            ['0', '1'],
        );
        assert.ok(pings.every((ping) => ping.dataset.sosStatus === status));
    }
});

test('does not ping when reduced motion is requested or the SOS is closed', () => {
    for (const marker of [
        createMarker('active', true),
        createMarker('resolved'),
    ]) {
        assert.equal(findByClass(marker, 'maplibre-sos-marker__ping'), null);
    }
});
