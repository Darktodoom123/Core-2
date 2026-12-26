import type { DefectCategoryGroup } from './defect-types';

// Draft tower crane groups: cab, electrics and slewing ring. Part of DVIR_DEFECT_CATEGORIES in defect-catalog.ts; ids are stable.
export const TOWER_CRANE_DRAFT_DEFECT_CATEGORIES: DefectCategoryGroup[] = [
    // ==========================================
    // Tower crane: cab, electrics and slewing ring.
    // DRAFT (2026-09-27): drafted to close gaps in the tower crane list.
    // Needs review by someone who inspects the company's tower cranes.
    // ==========================================
    {
        key: 'tower_crane_slewing',
        title: 'Tower Crane: Slewing Ring & Brakes',
        applicableTo: ['tower_crane'],
        items: [
            {
                id: 'tower_slewing_ring_bolts',
                label: 'Slewing Ring Bearing & Pre-Torqued Bolts',
                categoryKey: 'tower_crane_slewing',
                categoryTitle: 'Tower Crane: Slewing Ring & Brakes',
                critical: true,
            },
            {
                id: 'tower_slewing_brake',
                label: 'Slewing Brake Holding & Release',
                categoryKey: 'tower_crane_slewing',
                categoryTitle: 'Tower Crane: Slewing Ring & Brakes',
                critical: true,
            },
            {
                id: 'tower_slewing_gear_lube',
                label: 'Slewing Gear Teeth & Lubrication',
                categoryKey: 'tower_crane_slewing',
                categoryTitle: 'Tower Crane: Slewing Ring & Brakes',
            },
        ],
    },
    {
        key: 'tower_crane_cab',
        title: 'Tower Crane: Operator Cab & Controls',
        applicableTo: ['tower_crane'],
        items: [
            {
                id: 'tower_cab_joysticks_deadman',
                label: 'Joysticks, Deadman Switch & Control Response',
                categoryKey: 'tower_crane_cab',
                categoryTitle: 'Tower Crane: Operator Cab & Controls',
                critical: true,
            },
            {
                id: 'tower_cab_glass_wipers',
                label: 'Cab Glass, Wipers & Visibility',
                categoryKey: 'tower_crane_cab',
                categoryTitle: 'Tower Crane: Operator Cab & Controls',
            },
            {
                id: 'tower_cab_seat_restraint',
                label: 'Operator Seat & Cab Door Latch',
                categoryKey: 'tower_crane_cab',
                categoryTitle: 'Tower Crane: Operator Cab & Controls',
            },
            {
                id: 'tower_cab_radio_comms',
                label: 'Radio / Intercom to Signaller',
                categoryKey: 'tower_crane_cab',
                categoryTitle: 'Tower Crane: Operator Cab & Controls',
                critical: true,
            },
            {
                id: 'tower_cab_fire_extinguisher',
                label: 'Cab Fire Extinguisher',
                categoryKey: 'tower_crane_cab',
                categoryTitle: 'Tower Crane: Operator Cab & Controls',
            },
        ],
    },
    {
        key: 'tower_crane_electrical',
        title: 'Tower Crane: Electrical & Power Supply',
        applicableTo: ['tower_crane'],
        items: [
            {
                id: 'tower_main_power_cable',
                label: 'Main Power Cable, Plugs & Cable Drum',
                categoryKey: 'tower_crane_electrical',
                categoryTitle: 'Tower Crane: Electrical & Power Supply',
                critical: true,
            },
            {
                id: 'tower_isolator_panel',
                label: 'Main Isolator & Control Panel Enclosure',
                categoryKey: 'tower_crane_electrical',
                categoryTitle: 'Tower Crane: Electrical & Power Supply',
                critical: true,
            },
            {
                id: 'tower_earth_leakage',
                label: 'Earth Leakage / RCD Protection Test',
                categoryKey: 'tower_crane_electrical',
                categoryTitle: 'Tower Crane: Electrical & Power Supply',
                critical: true,
            },
            {
                id: 'tower_panel_warning_lights',
                label: 'Control Panel Fault & Warning Lights',
                categoryKey: 'tower_crane_electrical',
                categoryTitle: 'Tower Crane: Electrical & Power Supply',
            },
        ],
    },
];
