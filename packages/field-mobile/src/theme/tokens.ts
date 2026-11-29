export type ThemeMode = 'light' | 'dark_hud';

export interface ThemeColors {
    mode: ThemeMode;
    // Canvas & Surfaces
    canvas: string;
    surface: string;
    surfaceElevated: string;
    surfaceDock: string;
    surfaceHighlight: string;
    surfaceDark: string;
    surfaceShadow: string;
    // Borders
    border: string;
    borderSubtle: string;
    borderStrong: string;
    // Typography
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    textOnDark: string;
    textInverse: string;
    // Functional Brands
    brandAmber: string;
    brandAmberLight: string;
    brandAmberText: string;
    brandAmberLip: string;
    actionCobalt: string;
    actionCobaltLight: string;
    successEmerald: string;
    successEmeraldLight: string;
    successEmeraldText: string;
    hazardRed: string;
    hazardRedLight: string;
    hazardRedText: string;
    hazardRedLip: string;
    // Warning & conflict (distinct from brand gold)
    warningOrange: string;
    warningOrangeLight: string;
    warningOrangeText: string;
    // Selected segment, chip or filter: a filled choice with a check.
    selectionFill: string;
    selectionText: string;
    // Duty category colors for HoS graphs and badges only (see mobile.md).
    dutyOnDuty: string;
    dutyDriving: string;
    dutyStandby: string;
    // Cockpit Instrument
    hudBezel: string;
    hudGlowAmber: string;
    hudGlowEmerald: string;
}

export const lightThemeColors: ThemeColors = {
    mode: 'light',
    canvas: '#F1F5F9',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceDock: '#FFFFFF',
    surfaceHighlight: '#F8FAFC',
    surfaceDark: '#0F172A',
    surfaceShadow: '#0F172A',
    border: '#E2E8F0',
    borderSubtle: '#F1F5F9',
    // #64748B meets WCAG 1.4.11 >= 3.0:1 non-text contrast on #FFFFFF and #F1F5F9.
    borderStrong: '#64748B',
    textPrimary: '#0F172A',
    // #475569 keeps secondary text at 4.5:1+ on the canvas as well as on white.
    textSecondary: '#475569',
    textMuted: '#475569',
    textOnDark: '#FFFFFF',
    textInverse: '#FFFFFF',
    brandAmber: '#FFBF00',
    brandAmberLight: '#FFF3C4',
    brandAmberText: '#806000',
    brandAmberLip: '#B48300',
    actionCobalt: '#2563EB',
    actionCobaltLight: '#EFF6FF',
    successEmerald: '#059669',
    successEmeraldLight: '#ECFDF5',
    successEmeraldText: '#047857',
    hazardRed: '#DC2626',
    hazardRedLight: '#FEF2F2',
    hazardRedText: '#B91C1C',
    hazardRedLip: '#991B1B',
    warningOrange: '#EA580C',
    warningOrangeLight: '#FFF7ED',
    warningOrangeText: '#9A3412',
    selectionFill: '#0F172A',
    selectionText: '#FFFFFF',
    dutyOnDuty: '#134E4A',
    dutyDriving: '#2563EB',
    dutyStandby: '#6D28D9',
    hudBezel: '#1E293B',
    hudGlowAmber: '#FFBF00',
    hudGlowEmerald: '#10B981',
};

export const darkHudThemeColors: ThemeColors = {
    mode: 'dark_hud',
    canvas: '#090D16',
    surface: '#1E293B',
    surfaceElevated: '#243247',
    surfaceDock: '#2A3950',
    surfaceHighlight: '#27354A',
    surfaceDark: '#090D16',
    surfaceShadow: '#000000',
    border: '#334155',
    borderSubtle: '#1E293B',
    // #64748B meets WCAG 1.4.11 >= 3.0:1 non-text contrast on #1E293B.
    borderStrong: '#64748B',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    textMuted: '#94A3B8',
    textOnDark: '#FFFFFF',
    textInverse: '#0F172A',
    brandAmber: '#FFBF00',
    brandAmberLight: '#332800',
    brandAmberText: '#FFBF00',
    brandAmberLip: '#B48300',
    actionCobalt: '#3B82F6',
    actionCobaltLight: '#1E3A8A',
    successEmerald: '#10B981',
    successEmeraldLight: '#064E3B',
    successEmeraldText: '#6EE7B7',
    hazardRed: '#EF4444',
    hazardRedLight: '#7F1D1D',
    hazardRedText: '#FCA5A5',
    hazardRedLip: '#991B1B',
    warningOrange: '#F97316',
    warningOrangeLight: '#7C2D12',
    warningOrangeText: '#FDBA74',
    selectionFill: '#F8FAFC',
    selectionText: '#0F172A',
    dutyOnDuty: '#67E8F9',
    dutyDriving: '#60A5FA',
    dutyStandby: '#A78BFA',
    hudBezel: '#1E293B',
    hudGlowAmber: '#FFBF00',
    hudGlowEmerald: '#34D399',
};
