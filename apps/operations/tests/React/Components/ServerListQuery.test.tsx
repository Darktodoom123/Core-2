import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useFleetQuery } from '@/components/workspace/fleet/use-fleet-query';

interface VisitOptions {
    replace: boolean;
    onStart: () => void;
    onFinish: (visit: { completed: boolean }) => void;
}

const { get, push, replace } = vi.hoisted(() => ({
    get: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
}));

vi.mock('@inertiajs/react', () => ({
    router: { get, push, replace },
    usePage: () => ({
        url: `${window.location.pathname}${window.location.search}`,
    }),
}));

function Harness() {
    const query = useFleetQuery();

    return (
        <>
            <p data-testid="state">{JSON.stringify(query.state)}</p>
            <button onClick={() => query.setCategory('mobile_cranes')}>
                Filter
            </button>
            <button onClick={() => query.setScope('fleet')}>Vehicles</button>
            <button onClick={() => query.showView('map')}>Map</button>
            <button onClick={() => query.openAsset(7)}>Open</button>
        </>
    );
}

const click = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));

function lastVisit(): { url: string; options: VisitOptions } {
    const [url, , options] = get.mock.lastCall as [
        string,
        unknown,
        VisitOptions,
    ];

    return { url, options };
}

describe('acting on a list while a filter is still loading', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        window.history.replaceState({}, '', '/?view=assets');
        get.mockImplementation(
            (_url: string, _data: unknown, options: VisitOptions) =>
                options.onStart(),
        );
        render(<Harness />);
    });

    it('asks the server again with the filter and the new view together', () => {
        click('Filter');
        click('Map');

        // The first answer still carries the address without the map.
        expect(replace).not.toHaveBeenCalled();
        expect(get).toHaveBeenCalledTimes(2);
        expect(lastVisit().url).toContain('asset_category=mobile_cranes');
        expect(lastVisit().url).toContain('asset_view=map');
        expect(lastVisit().options.replace).toBe(false);
    });

    it('only rewrites the address once the filter has loaded', () => {
        click('Filter');
        act(() => lastVisit().options.onFinish({ completed: true }));
        click('Map');

        expect(get).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledTimes(1);
        expect(replace.mock.lastCall?.[0].url).toContain('asset_view=map');
    });

    it('opens a unit as its own step after the filter has loaded', () => {
        click('Filter');
        click('Open');
        expect(push).not.toHaveBeenCalled();

        act(() => lastVisit().options.onFinish({ completed: true }));

        expect(push).toHaveBeenCalledTimes(1);
        expect(push.mock.lastCall?.[0].url).toContain('asset=7');
        expect(push.mock.lastCall?.[0].url).toContain(
            'asset_category=mobile_cranes',
        );
    });

    it('does not open the unit when another page or filter takes over', () => {
        click('Filter');
        const first = lastVisit().options;
        click('Open');
        act(() => first.onFinish({ completed: false }));
        expect(push).not.toHaveBeenCalled();

        click('Filter');
        click('Open');
        click('Vehicles');
        act(() => lastVisit().options.onFinish({ completed: true }));
        expect(push).not.toHaveBeenCalled();
    });
});
