import type { PinnedSlotData } from './site-location-types';

/**
 * Builds the DOM element for a crane slot marker without HTML string interpolation.
 */
export function buildCraneSlotMarkerElement(
    slot: Pick<PinnedSlotData, 'slotKey' | 'jibRadiusMeters'>,
    isSelected: boolean,
): HTMLDivElement {
    const el = document.createElement('div');

    el.className = 'tower-crane-marker-node';
    el.style.cursor = 'grab';

    const wrapper = document.createElement('div');

    wrapper.style.display = 'flex';
    wrapper.style.flexDirection = 'column';
    wrapper.style.alignItems = 'center';
    wrapper.style.transform = 'translateY(-50%)';

    const badge = document.createElement('div');

    badge.dataset.slotBadge = 'true';
    badge.style.backgroundColor = isSelected ? '#1D4ED8' : '#2563EB';
    badge.style.color = '#FFFFFF';
    badge.style.padding = '4px 8px';
    badge.style.borderRadius = '12px';
    badge.style.fontSize = '11px';
    badge.style.fontWeight = '700';
    badge.style.boxShadow = '0 2px 8px rgba(0,0,0,0.3)';
    badge.style.display = 'flex';
    badge.style.alignItems = 'center';
    badge.style.gap = '4px';
    badge.style.marginBottom = '2px';
    badge.style.whiteSpace = 'nowrap';
    badge.style.border = isSelected ? '2px solid #FFFFFF' : 'none';

    const keySpan = document.createElement('span');

    keySpan.textContent = slot.slotKey;

    const jibSpan = document.createElement('span');

    jibSpan.style.opacity = '0.85';
    jibSpan.style.fontSize = '9px';
    jibSpan.textContent = `(${slot.jibRadiusMeters}m Jib)`;

    badge.appendChild(keySpan);
    badge.appendChild(jibSpan);

    const dot = document.createElement('div');

    dot.style.width = '14px';
    dot.style.height = '14px';
    dot.style.backgroundColor = isSelected ? '#1D4ED8' : '#2563EB';
    dot.style.border = '3px solid #FFFFFF';
    dot.style.borderRadius = '50%';
    dot.style.boxShadow = '0 0 0 2px #2563EB';

    wrapper.appendChild(badge);
    wrapper.appendChild(dot);
    el.appendChild(wrapper);

    return el;
}

/**
 * Builds the DOM element for the single tower crane anchor marker.
 */
export function buildSinglePinMarkerElement(): HTMLDivElement {
    const el = document.createElement('div');

    el.className = 'site-pin-dropper-marker';

    const wrapper = document.createElement('div');

    wrapper.style.display = 'flex';
    wrapper.style.flexDirection = 'column';
    wrapper.style.alignItems = 'center';
    wrapper.style.cursor = 'grab';
    wrapper.style.transform = 'translateY(-50%)';

    const badge = document.createElement('div');

    badge.style.background = '#2563EB';
    badge.style.color = '#FFFFFF';
    badge.style.padding = '4px 8px';
    badge.style.borderRadius = '12px';
    badge.style.fontSize = '11px';
    badge.style.fontWeight = '700';
    badge.style.boxShadow = '0 2px 8px rgba(0,0,0,0.3)';
    badge.style.display = 'flex';
    badge.style.alignItems = 'center';
    badge.style.gap = '4px';
    badge.style.marginBottom = '2px';
    badge.style.whiteSpace = 'nowrap';

    const labelSpan = document.createElement('span');

    labelSpan.textContent = 'Tower Crane Anchor';

    badge.appendChild(labelSpan);

    const dot = document.createElement('div');

    dot.style.width = '14px';
    dot.style.height = '14px';
    dot.style.background = '#2563EB';
    dot.style.border = '3px solid #FFFFFF';
    dot.style.borderRadius = '50%';
    dot.style.boxShadow = '0 0 0 2px #2563EB';

    wrapper.appendChild(badge);
    wrapper.appendChild(dot);
    el.appendChild(wrapper);

    return el;
}
