import assert from 'node:assert/strict';
import test from 'node:test';
import { lightThemeColors, darkHudThemeColors } from '../theme/tokens.js';
import { formatPHT } from '../utils/formatters.js';

test('formatPHT formats timestamps in Asia/Manila PHT timezone', () => {
    const isoDate = '2026-08-15T16:00:00.000Z'; // 00:00 PHT next day
    const timeFormatted = formatPHT(isoDate, 'time');
    assert.match(timeFormatted, /00:00:00 PHT/);

    const dateFormatted = formatPHT(isoDate, 'date');
    assert.match(dateFormatted, /Aug 16, 2026/);
});

test('Dual-mode theme tokens satisfy contrast and color assignments', () => {
    // Light Mode
    assert.equal(lightThemeColors.mode, 'light');
    assert.equal(lightThemeColors.canvas, '#F1F5F9');
    assert.equal(lightThemeColors.surface, '#FFFFFF');
    assert.equal(lightThemeColors.textPrimary, '#0F172A');
    assert.equal(lightThemeColors.textSecondary, '#475569');
    assert.equal(lightThemeColors.border, '#E2E8F0');
    assert.equal(lightThemeColors.brandAmber, '#FFBF00');

    // Dark Mode
    assert.equal(darkHudThemeColors.mode, 'dark_hud');
    assert.equal(darkHudThemeColors.canvas, '#090D16');
    assert.equal(darkHudThemeColors.surface, '#1E293B');
    assert.equal(darkHudThemeColors.textPrimary, '#F8FAFC');
    assert.equal(darkHudThemeColors.textSecondary, '#94A3B8');
    assert.equal(darkHudThemeColors.border, '#334155');
    assert.equal(darkHudThemeColors.hudGlowAmber, '#FFBF00');
    assert.equal(darkHudThemeColors.brandAmber, '#FFBF00');
});

test('Selection is an ink fill in light mode and its mirror in dark HUD', () => {
    assert.equal(lightThemeColors.selectionFill, '#0F172A');
    assert.equal(lightThemeColors.selectionText, '#FFFFFF');
    assert.equal(darkHudThemeColors.selectionFill, '#F8FAFC');
    assert.equal(darkHudThemeColors.selectionText, '#0F172A');

    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        assert.ok(
            contrastRatio(theme.selectionText, theme.selectionFill) >= 4.5,
            `${theme.mode}: selection text on selection fill`,
        );
    }
});

const relativeLuminance = (hex: string): number => {
    const channels = [1, 3, 5].map((start) => {
        const value = parseInt(hex.slice(start, start + 2), 16) / 255;

        return value <= 0.03928
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

const contrastRatio = (foreground: string, background: string): number => {
    const [lighter, darker] = [
        relativeLuminance(foreground),
        relativeLuminance(background),
    ].sort((a, b) => b - a);

    return (lighter + 0.05) / (darker + 0.05);
};

test('Warning tokens match the light nativeStyles warning family', () => {
    // Same values as colors.warning / warningLight / warningDark in
    // components/nativeStyles.ts, so migrating a screen is visually identical.
    assert.equal(lightThemeColors.warningOrange, '#EA580C');
    assert.equal(lightThemeColors.warningOrangeLight, '#FFF7ED');
    assert.equal(lightThemeColors.warningOrangeText, '#9A3412');
});

test('Status text tokens match the light nativeStyles ink values', () => {
    // Same values as colors.primaryDark / greenDark / redDark in
    // components/nativeStyles.ts.
    assert.equal(lightThemeColors.brandAmberText, '#806000');
    assert.equal(lightThemeColors.successEmeraldText, '#047857');
    assert.equal(lightThemeColors.hazardRedText, '#B91C1C');
});

test('Status text tokens meet WCAG AA on their soft surfaces in both modes', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        const pairs: Array<[string, string, string]> = [
            ['brand', theme.brandAmberText, theme.brandAmberLight],
            ['success', theme.successEmeraldText, theme.successEmeraldLight],
            ['hazard', theme.hazardRedText, theme.hazardRedLight],
            ['warning', theme.warningOrangeText, theme.warningOrangeLight],
        ];

        for (const [role, text, softSurface] of pairs) {
            assert.match(text, /^#[0-9A-F]{6}$/);
            assert.ok(
                contrastRatio(text, softSurface) >= 4.5,
                `${theme.mode}: ${role} text on ${role} surface`,
            );
            assert.ok(
                contrastRatio(text, theme.surface) >= 4.5,
                `${theme.mode}: ${role} text on surface`,
            );
        }
    }
});

test('Warning tokens stay distinct from brand gold and meet WCAG AA in both modes', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        const warningTokens = [
            theme.warningOrange,
            theme.warningOrangeLight,
            theme.warningOrangeText,
        ];

        for (const token of warningTokens) {
            assert.match(token, /^#[0-9A-F]{6}$/);
            assert.notEqual(token, theme.brandAmber);
            assert.notEqual(token, theme.hudGlowAmber);
        }

        // Warning text on its own surface and on the default panel surface.
        assert.ok(
            contrastRatio(theme.warningOrangeText, theme.warningOrangeLight) >=
                4.5,
            `${theme.mode}: warning text on warning surface`,
        );
        assert.ok(
            contrastRatio(theme.warningOrangeText, theme.surface) >= 4.5,
            `${theme.mode}: warning text on surface`,
        );
        // Icons and borders are non-text UI and need 3:1.
        assert.ok(
            contrastRatio(theme.warningOrange, theme.surface) >= 3,
            `${theme.mode}: warning icon on surface`,
        );
    }
});

// CIEDE2000 colour difference. Contrast ratio only compares lightness, so two
// hues of similar lightness (teal and emerald) pass contrast yet look the same
// as small graph dots; this measures what the eye actually separates.
const toLab = (hex: string): [number, number, number] => {
    const [r, g, b] = [1, 3, 5].map((start) => {
        const value = parseInt(hex.slice(start, start + 2), 16) / 255;

        return value <= 0.04045
            ? value / 12.92
            : ((value + 0.055) / 1.055) ** 2.4;
    });
    const pivot = (value: number) =>
        value > 0.008856 ? Math.cbrt(value) : 7.787 * value + 16 / 116;
    const x = pivot((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
    const y = pivot(r * 0.2126 + g * 0.7152 + b * 0.0722);
    const z = pivot((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);

    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

const deltaE2000 = (first: string, second: string): number => {
    const rad = Math.PI / 180;
    const [l1, a1, b1] = toLab(first);
    const [l2, a2, b2] = toLab(second);
    const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
    const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
    const c1 = Math.hypot(a1 * (1 + g), b1);
    const c2 = Math.hypot(a2 * (1 + g), b2);
    const h1 = (Math.atan2(b1, a1 * (1 + g)) / rad + 360) % 360;
    const h2 = (Math.atan2(b2, a2 * (1 + g)) / rad + 360) % 360;
    let dh = h2 - h1;

    if (c1 * c2 === 0) {
        dh = 0;
    } else if (dh > 180) {
        dh -= 360;
    } else if (dh < -180) {
        dh += 360;
    }

    const dL = l2 - l1;
    const dC = c2 - c1;
    const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad);
    const lBar = (l1 + l2) / 2;
    const cBarPrime = (c1 + c2) / 2;
    const hBar = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + 360) / 2;
    const t =
        1 -
        0.17 * Math.cos((hBar - 30) * rad) +
        0.24 * Math.cos(2 * hBar * rad) +
        0.32 * Math.cos((3 * hBar + 6) * rad) -
        0.2 * Math.cos((4 * hBar - 63) * rad);
    const sL =
        1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2);
    const sC = 1 + 0.045 * cBarPrime;
    const sH = 1 + 0.015 * cBarPrime * t;
    const dTheta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2));
    const rT =
        -Math.sin(2 * dTheta * rad) *
        2 *
        Math.sqrt(cBarPrime ** 7 / (cBarPrime ** 7 + 25 ** 7));

    return Math.sqrt(
        (dL / sL) ** 2 +
            (dC / sC) ** 2 +
            (dH / sH) ** 2 +
            rT * (dC / sC) * (dH / sH),
    );
};

// Below this CIEDE2000 distance two ELD graph dots read as the same colour.
const MIN_DUTY_COLOR_DISTANCE = 17;

test('Duty graph colors stay visually distinct from each other and from warnings', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        const categories = {
            break: theme.successEmerald,
            driving: theme.dutyDriving,
            onDuty: theme.dutyOnDuty,
            standby: theme.dutyStandby,
        };
        const entries = Object.entries(categories);

        for (const [index, [name, color]] of entries.entries()) {
            for (const [otherName, other] of entries.slice(index + 1)) {
                const distance = deltaE2000(color, other);

                assert.ok(
                    distance >= MIN_DUTY_COLOR_DISTANCE,
                    `${theme.mode}: ${name} and ${otherName} look alike (dE ${distance.toFixed(1)})`,
                );
            }

            for (const reserved of [
                theme.brandAmber,
                theme.warningOrange,
                theme.hazardRed,
            ]) {
                assert.ok(
                    deltaE2000(color, reserved) >= MIN_DUTY_COLOR_DISTANCE,
                    `${theme.mode}: ${name} looks like reserved ${reserved}`,
                );
            }
        }
    }
});

test('Duty category tokens are distinct from action and state colors and readable in both modes', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        const duty = [theme.dutyOnDuty, theme.dutyDriving, theme.dutyStandby];
        const reserved = [
            theme.brandAmber,
            theme.warningOrange,
            theme.hazardRed,
            theme.successEmerald,
        ];

        assert.equal(
            new Set(duty).size,
            3,
            `${theme.mode}: duty colors repeat`,
        );

        for (const color of duty) {
            assert.ok(
                !reserved.includes(color),
                `${theme.mode}: ${color} reuses an action or state color`,
            );
            assert.ok(
                contrastRatio(color, theme.surface) >= 3,
                `${theme.mode}: ${color} below 3:1 on surface`,
            );
            assert.ok(
                contrastRatio(theme.textInverse, color) >= 4.5,
                `${theme.mode}: text on ${color} below 4.5:1`,
            );
        }
    }
});

test('Secondary text passes AA on the canvas and on panels in both modes', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        for (const text of [theme.textSecondary, theme.textMuted]) {
            for (const background of [theme.canvas, theme.surface]) {
                assert.ok(
                    contrastRatio(text, background) >= 4.5,
                    `${theme.mode} ${text} on ${background}`,
                );
            }
        }
    }
});

test('Green text and filled green buttons use the AA emerald', () => {
    assert.equal(lightThemeColors.successEmeraldText, '#047857');
    assert.ok(contrastRatio('#FFFFFF', '#047857') >= 4.5);
    assert.ok(
        contrastRatio(lightThemeColors.successEmeraldText, '#FFFFFF') >= 4.5,
    );
    // Dark HUD filled green keeps dark slate text.
    assert.ok(
        contrastRatio('#0F172A', darkHudThemeColors.successEmerald) >= 4.5,
    );
    assert.ok(contrastRatio('#FFFFFF', '#059669') < 4.5, 'the old fill fails');
});

test('Warning surfaces never use brand gold', () => {
    // SOS sending/retrying banners and the Pre-Trip Due badge use these.
    assert.ok(contrastRatio('#FFFFFF', '#9A3412') >= 4.5);
    assert.ok(contrastRatio('#9A3412', '#FFF7ED') >= 4.5);
    assert.ok(contrastRatio('#FDBA74', '#7C2D12') >= 4.5);
});

test('Filled hazard/cobalt actions and dark HUD bands meet WCAG AA contrast', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        assert.ok(
            contrastRatio(theme.textInverse, theme.hazardRed) >= 4.5,
            `${theme.mode}: textInverse on hazardRed`,
        );
        assert.ok(
            contrastRatio(theme.textInverse, theme.actionCobalt) >= 4.5,
            `${theme.mode}: textInverse on actionCobalt`,
        );
        assert.ok(
            contrastRatio(theme.hazardRed, theme.surface) >= 3.0,
            `${theme.mode}: hazardRed icon/border on surface`,
        );
        assert.ok(
            contrastRatio(theme.actionCobalt, theme.surface) >= 3.0,
            `${theme.mode}: actionCobalt icon/border on surface`,
        );
    }

    assert.ok(
        contrastRatio(
            darkHudThemeColors.textOnDark,
            darkHudThemeColors.hazardRedLight,
        ) >= 4.5,
        'dark_hud: textOnDark on hazardRedLight',
    );
    assert.ok(
        contrastRatio(
            darkHudThemeColors.textOnDark,
            darkHudThemeColors.actionCobaltLight,
        ) >= 4.5,
        'dark_hud: textOnDark on actionCobaltLight',
    );
    assert.ok(
        contrastRatio(lightThemeColors.brandAmber, lightThemeColors.surface) <
            4.5,
        'light brandAmber fails text contrast on surface; use brandAmberText',
    );
});

test('Control borders meet WCAG 1.4.11 >= 3:1 non-text contrast and Dark HUD elevation stays monotonic', () => {
    for (const theme of [lightThemeColors, darkHudThemeColors]) {
        assert.ok(
            contrastRatio(theme.borderStrong, theme.surface) >= 3.0,
            `${theme.mode}: borderStrong on surface must be >= 3:1`,
        );
        assert.ok(
            contrastRatio(theme.borderStrong, theme.canvas) >= 3.0,
            `${theme.mode}: borderStrong on canvas must be >= 3:1`,
        );
        assert.match(theme.brandAmberLip, /^#[0-9A-F]{6}$/);
        assert.match(theme.hazardRedLip, /^#[0-9A-F]{6}$/);
        assert.match(theme.surfaceDock, /^#[0-9A-F]{6}$/);
    }

    // Dark HUD elevation climbs monotonically: canvas < surface < surfaceElevated < surfaceDock.
    const lCanvas = relativeLuminance(darkHudThemeColors.canvas);
    const lSurface = relativeLuminance(darkHudThemeColors.surface);
    const lElevated = relativeLuminance(darkHudThemeColors.surfaceElevated);
    const lDock = relativeLuminance(darkHudThemeColors.surfaceDock);
    assert.ok(lCanvas < lSurface, 'dark_hud: canvas < surface');
    assert.ok(lSurface < lElevated, 'dark_hud: surface < surfaceElevated');
    assert.ok(lElevated < lDock, 'dark_hud: surfaceElevated < surfaceDock');
});
