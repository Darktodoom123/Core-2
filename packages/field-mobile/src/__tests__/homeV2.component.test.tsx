import { cleanup, render, within } from '@testing-library/react-native/pure';
import '@testing-library/react-native/matchers';
import React from 'react';
import { StyleSheet } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { AssignedJobsListScreen } from '../screens/AssignedJobsListScreen';
import { lightThemeColors as theme } from '../theme/tokens';
import type { DispatchJob, WeatherTelemetry } from '../types/index';

jest.mock('../auth/AuthContext', () => ({
    useAuth: () => ({ apiClient: {}, user: { id: 1, name: 'Alex Rivera' } }),
}));

const job: DispatchJob = {
    id: 101,
    reference: 'DSP-2026-0104',
    title: 'Steel truss installation',
    status: { value: 'arrived', label: 'Arrived at Site' },
    priority: { value: 'priority', label: 'Priority' },
    scheduled_start: '2026-08-31T08:00:00Z',
    site: 'Fabrication shed',
    client: 'DMCI',
    version: 1,
    capabilities: {
        can_respond: true,
        can_update_status: true,
        can_share_location: true,
    },
    asset_assignments: [
        {
            id: 1,
            operational_asset_id: 50,
            asset_name: 'Zoomlion 25T Truck Crane',
            asset_code: 'CRN-2504',
            asset_kind: 'mobile_crane',
        },
    ],
};

const style = (node: { props: { style?: unknown } }): TextStyle => {
    const raw = node.props.style;
    const resolved = typeof raw === 'function' ? raw({ pressed: false }) : raw;

    return (
        StyleSheet.flatten(resolved as StyleProp<ViewStyle & TextStyle>) ?? {}
    );
};

const renderHome = (
    props: Partial<React.ComponentProps<typeof AssignedJobsListScreen>> = {},
) =>
    render(
        <AssignedJobsListScreen
            isLoading={false}
            isOnline
            jobs={[job]}
            onRefresh={jest.fn()}
            onSelectJob={jest.fn()}
            onSosHoldComplete={jest.fn()}
            outboxCommands={[]}
            shiftInfo={{
                status: 'on_shift',
                dutyStatus: 'operating',
                hoursElapsed: 4,
                limitCounterMinutes: 180,
                startedAt: '6:30 AM',
            }}
            {...props}
        />,
    );

describe('Home v2 layout', () => {
    afterEach(async () => {
        await cleanup();
    });

    it('opens on a Today app bar and a context strip with the unit, job and sync state', async () => {
        const view = await renderHome();

        expect(
            within(view.getByTestId('home-app-bar')).getByText('Today'),
        ).toBeTruthy();
        expect(view.getByTestId('notification-button')).toBeTruthy();
        expect(view.getByTestId('home-context-label')).toHaveTextContent(
            'CRN-2504 · DSP-2026-0104',
        );
        // The chip stays on Home even when everything is synced.
        expect(
            within(view.getByTestId('sync-chip')).getByText('Synced'),
        ).toBeTruthy();
        expect(style(view.getByTestId('sync-chip-body')).height).toBe(28);
        expect(view.queryByTestId('profile-summary')).toBeNull();
    });

    it('groups Home into Your unit, Shift, Your assignments and Tools', async () => {
        const view = await renderHome();

        for (const heading of [
            'Your unit',
            'Shift',
            'Your assignments',
            'Tools',
        ]) {
            expect(view.getByText(heading)).toBeTruthy();
        }
    });

    it("shows today's hours against the 10h cap, with the shift start time", async () => {
        const view = await renderHome();
        const card = within(view.getByTestId('shift-card'));

        expect(card.getByText('On duty · Crane operating')).toBeTruthy();
        expect(card.getByText('Since 6:30 AM')).toBeTruthy();
        expect(card.getByTestId('shift-hours')).toHaveTextContent('3h 00m');
        expect(card.getByText('of 10h operating + driving')).toBeTruthy();
        expect(style(card.getByTestId('shift-hours')).color).toBe(
            theme.textPrimary,
        );
        expect(style(card.getByTestId('shift-progress-fill')).width).toBe(
            '30%',
        );
    });

    it('shows the 9h warning as a full-width orange band with a neutral Relief handover button', async () => {
        const view = await renderHome({
            shiftInfo: {
                status: 'on_shift',
                dutyStatus: 'operating',
                hoursElapsed: 9.2,
                limitCounterMinutes: 552,
                doleWarning: true,
            },
        });
        const band = view.getByTestId('dole-shift-limit-banner');

        expect(
            within(band).getByText('Close to the 10-hour limit'),
        ).toBeTruthy();
        expect(
            within(band).getByText(
                'Plan a relief handover or end your shift before 10h.',
            ),
        ).toBeTruthy();
        expect(style(band).backgroundColor).toBe(theme.warningOrangeLight);
        expect(style(band).borderRadius ?? 0).toBe(0);
        expect(
            style(view.getByTestId('dole-handover-trigger-btn'))
                .backgroundColor,
        ).toBe(theme.surface);
        expect(style(view.getByTestId('shift-hours')).color).toBe(
            theme.warningOrangeText,
        );
    });

    it('shows the 10h cap as a red band with white text', async () => {
        const view = await renderHome({
            shiftInfo: {
                status: 'on_shift',
                dutyStatus: 'standby',
                hoursElapsed: 10.1,
                limitCounterMinutes: 602,
            },
        });
        const band = view.getByTestId('dole-shift-limit-banner');

        expect(within(band).getByText('10-hour limit reached')).toBeTruthy();
        expect(
            within(band).getByText(
                "You can't switch to Operating or Driving this shift. Hand over the unit or end your shift.",
            ),
        ).toBeTruthy();
        expect(style(band).backgroundColor).toBe(theme.hazardRedText);
        expect(
            style(within(band).getByText('10-hour limit reached')).color,
        ).toBe(theme.textOnDark);
        expect(style(view.getByTestId('shift-hours')).color).toBe(
            theme.hazardRedText,
        );
    });

    it('says plainly when no unit or job is assigned', async () => {
        const view = await renderHome({ jobs: [] });

        expect(view.getByTestId('home-context-label')).toHaveTextContent(
            'No unit · No job',
        );
        const card = within(view.getByTestId('no-unit-card'));
        expect(card.getByText('No unit assigned')).toBeTruthy();
        expect(
            card.getByText('Waiting for dispatch to assign a unit or work.'),
        ).toBeTruthy();
        expect(card.getByText('Pull down to refresh.')).toBeTruthy();
    });
});

const liveWeather: WeatherTelemetry = {
    latitude: 14.2,
    longitude: 121.1,
    location_name: 'Calamba',
    temperature_celsius: 29,
    wind_speed_kmh: 12,
    wind_gusts_kmh: 18,
    rain_intensity_mmh: 0,
    humidity_percent: 70,
    weather_description: 'Partly cloudy',
    safety_level: 'safe_normal',
    safety_message: 'Safe to lift',
    source: 'test',
    fetched_at: '2026-11-04T08:00:00Z',
};

describe('Home v2 second pass', () => {
    afterEach(async () => {
        await cleanup();
    });

    it('puts site weather in a compact 52dp strip inside the Shift card', async () => {
        const view = await renderHome({
            isUnitLinked: true,
            dvirStatus: 'cleared',
            weather: liveWeather,
        });
        const card = within(view.getByTestId('shift-card'));

        expect(card.getByText('Wind 12 km/h')).toBeTruthy();
        expect(card.getByText('· 29°C')).toBeTruthy();
        expect(
            card.getByText('Calamba · gusts 18 km/h · Tap to refresh'),
        ).toBeTruthy();
        expect(card.getByText('Safe lift')).toBeTruthy();
        expect(view.queryByTestId('location-weather-card')).toBeNull();
    });

    it('tells the operator in one compact line that weather comes after starting the unit', async () => {
        const view = await renderHome();
        const card = within(view.getByTestId('shift-card'));

        expect(
            card.getByText('Site weather shows after you start your unit.'),
        ).toBeTruthy();
    });

    it('offers a retry in the weather row when weather fails', async () => {
        const onRefreshWeather = jest.fn();
        const view = await renderHome({
            isUnitLinked: true,
            dvirStatus: 'cleared',
            weatherError: 'Network request failed',
            onRefreshWeather,
        });
        const card = within(view.getByTestId('shift-card'));

        expect(card.getByText('Connection Needed')).toBeTruthy();
        expect(card.getByTestId('weather-retry-btn')).toBeTruthy();
    });

    it('keeps the unit, status chip and start CTA in one compact card with Relief handover in the section header', async () => {
        const view = await renderHome();
        const section = within(view.getByTestId('home-unit-section'));
        const card = within(view.getByTestId('hero-vehicle-card'));

        expect(card.getByTestId('vehicle-card-code')).toHaveTextContent(
            'CRN-2504',
        );
        expect(card.getByText('Pre-trip due')).toBeTruthy();
        expect(card.getByText('Meter: no reading yet')).toBeTruthy();
        expect(card.getByText("I'm at CRN-2504 — start unit")).toBeTruthy();
        expect(section.getByText('Relief handover')).toBeTruthy();
        expect(
            style(card.getByTestId('start-unit-on-site-btn')).minHeight,
        ).toBe(56);
    });

    it('asks for the pre-trip inside the unit card once the unit is started', async () => {
        const view = await renderHome({ isUnitLinked: true });
        const card = within(view.getByTestId('hero-vehicle-card'));

        expect(
            card.getByText('Do the walkaround inspection before you operate.'),
        ).toBeTruthy();
        expect(card.getByText('Start pre-trip inspection')).toBeTruthy();
        expect(card.getByText('Pause location sharing')).toBeTruthy();
    });

    it('shows In service with post-trip and release once the pre-trip is done', async () => {
        const view = await renderHome({
            isUnitLinked: true,
            dvirStatus: 'cleared',
        });
        const card = within(view.getByTestId('hero-vehicle-card'));

        expect(card.getByText('In service')).toBeTruthy();
        expect(card.getByText('Sharing location with dispatch')).toBeTruthy();
        expect(card.getByText('Post-trip inspection')).toBeTruthy();
        expect(style(card.getByText('Release unit')).color).toBe(
            theme.hazardRedText,
        );
    });

    it('lists the next job under Your assignments with a View orders row', async () => {
        const view = await renderHome();
        const section = within(view.getByTestId('home-assignments-section'));

        expect(section.getByText('Your assignments')).toBeTruthy();
        expect(section.getByText('Steel truss installation')).toBeTruthy();
        expect(section.getByTestId('home-active-job-pill')).toHaveTextContent(
            /DSP-2026-0104 · 1 active/,
        );
        expect(section.getByText('View orders (1)')).toBeTruthy();
    });

    it('draws Tools as plain tiles: icon and title, with the detail kept for screen readers', async () => {
        const view = await renderHome();
        const tile = view.getByTestId('tile-hos');

        expect(within(tile).queryByText('Shift & Hours')).toBeNull();
        expect(tile.props.accessibilityLabel).toContain('Shift & Hours');
        expect(
            style(
                within(tile).getByText(
                    'Hours of' + String.fromCharCode(10) + 'Service',
                ),
            ).fontSize,
        ).toBe(14);
        expect(
            within(view.getByTestId('tile-fuel')).queryByText(
                'Requests & Logs',
            ),
        ).toBeNull();
    });

    it.each([
        ['warning_caution', 'Caution', theme.warningOrangeText],
        ['critical_stop_work', 'Stop work', theme.hazardRedText],
    ] as const)(
        'marks %s wind with its own chip and color',
        async (level, label, color) => {
            const view = await renderHome({
                isUnitLinked: true,
                dvirStatus: 'cleared',
                weather: { ...liveWeather, safety_level: level },
            });
            const chip = within(view.getByTestId('weather-safety-chip'));

            expect(style(chip.getByText(label)).color).toBe(color);
        },
    );

    it('shows a loading line while site weather is fetched', async () => {
        const view = await renderHome({
            isUnitLinked: true,
            dvirStatus: 'cleared',
            isLoadingWeather: true,
        });

        expect(
            within(view.getByTestId('shift-card')).getByText(
                'Checking site weather…',
            ),
        ).toBeTruthy();
    });

    it('displays the selected job unit and reference instead of falling back to the first job', async () => {
        const secondJob: DispatchJob = {
            ...job,
            id: 202,
            reference: 'SESSION1-DRIVER-001',
            title: 'Tower erection support',
            status: { value: 'dispatched', label: 'Dispatched' },
            asset_assignments: [
                {
                    id: 2,
                    operational_asset_id: 32,
                    asset_name: 'XCMG XCT25L5_S1 Truck Crane',
                    asset_code: 'MOB-CRN-401',
                    asset_kind: 'mobile_crane',
                },
            ],
        };

        const selectedView = await renderHome({
            jobs: [job, secondJob],
            selectedJobId: secondJob.id,
        });

        expect(
            selectedView.getByTestId('home-context-label'),
        ).toHaveTextContent('MOB-CRN-401 · SESSION1-DRIVER-001');
        expect(selectedView.getByTestId('vehicle-card-code')).toHaveTextContent(
            'MOB-CRN-401',
        );

        await cleanup();

        const defaultView = await renderHome({
            jobs: [job, secondJob],
        });

        expect(defaultView.getByTestId('home-context-label')).toHaveTextContent(
            'CRN-2504 · DSP-2026-0104',
        );
        expect(defaultView.getByTestId('vehicle-card-code')).toHaveTextContent(
            'CRN-2504',
        );
    });
});
