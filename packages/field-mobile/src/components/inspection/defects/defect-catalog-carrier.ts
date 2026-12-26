import type { DefectCategoryGroup } from './defect-types';

// Carrier, chassis and general roadability groups. Part of DVIR_DEFECT_CATEGORIES in defect-catalog.ts; ids are stable.
export const CARRIER_DEFECT_CATEGORIES: DefectCategoryGroup[] = [
    // ==========================================
    // 5. Carrier, Chassis & General Roadability (Screenshot 3)
    // ==========================================
    {
        key: 'exterior_front',
        title: 'Exterior - Front',
        applicableTo: ['carrier', 'mobile_crane'],
        items: [
            {
                id: 'front_battery',
                label: 'Battery',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_belts_hoses',
                label: 'Belts & Hoses',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_defroster_heater',
                label: 'Defroster Heater',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_fluid_levels',
                label: 'Fluid Levels',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_frame_assembly',
                label: 'Frame Assembly',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
                critical: true,
            },
            {
                id: 'front_front_axle',
                label: 'Front Axle',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
                critical: true,
            },
            {
                id: 'front_lights_front',
                label: 'Lights, Front',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_oil_pressure',
                label: 'Oil Pressure',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_radiator',
                label: 'Radiator',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_starter',
                label: 'Starter',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
            },
            {
                id: 'front_transmission',
                label: 'Transmission',
                categoryKey: 'exterior_front',
                categoryTitle: 'Exterior - Front',
                critical: true,
            },
        ],
    },
    {
        key: 'exterior_sides',
        title: 'Exterior - Sides & Cab',
        applicableTo: ['carrier', 'mobile_crane'],
        items: [
            {
                id: 'side_doors_steps',
                label: 'Doors & Entry Steps',
                categoryKey: 'exterior_sides',
                categoryTitle: 'Exterior - Sides & Cab',
            },
            {
                id: 'side_fuel_tank_cap',
                label: 'Fuel Tank & Cap',
                categoryKey: 'exterior_sides',
                categoryTitle: 'Exterior - Sides & Cab',
            },
            {
                id: 'side_mirrors_windshield',
                label: 'Mirrors & Windshield',
                categoryKey: 'exterior_sides',
                categoryTitle: 'Exterior - Sides & Cab',
            },
            {
                id: 'side_exhaust_system',
                label: 'Exhaust System',
                categoryKey: 'exterior_sides',
                categoryTitle: 'Exterior - Sides & Cab',
            },
            {
                id: 'side_marker_lights',
                label: 'Side Marker Lights & Reflectors',
                categoryKey: 'exterior_sides',
                categoryTitle: 'Exterior - Sides & Cab',
            },
        ],
    },
    {
        key: 'exterior_rear',
        title: 'Exterior - Rear',
        applicableTo: ['carrier', 'mobile_crane'],
        items: [
            {
                id: 'rear_brake_lights',
                label: 'Brake Lights & Turn Signals',
                categoryKey: 'exterior_rear',
                categoryTitle: 'Exterior - Rear',
                critical: true,
            },
            {
                id: 'rear_coupling_hitch',
                label: 'Coupling / Pintle Hitch',
                categoryKey: 'exterior_rear',
                categoryTitle: 'Exterior - Rear',
                critical: true,
            },
            {
                id: 'rear_license_plate_light',
                label: 'License Plate & Rear Lights',
                categoryKey: 'exterior_rear',
                categoryTitle: 'Exterior - Rear',
            },
            {
                id: 'rear_mud_flaps',
                label: 'Mud Flaps & Splash Guards',
                categoryKey: 'exterior_rear',
                categoryTitle: 'Exterior - Rear',
            },
            {
                id: 'rear_bumper',
                label: 'Rear Bumper & Underride Guard',
                categoryKey: 'exterior_rear',
                categoryTitle: 'Exterior - Rear',
            },
        ],
    },
    {
        key: 'in_cab_controls',
        title: 'In-Cab / Controls',
        applicableTo: ['carrier', 'mobile_crane'],
        items: [
            {
                id: 'cab_steering',
                label: 'Steering Mechanism & Free Play',
                categoryKey: 'in_cab_controls',
                categoryTitle: 'In-Cab / Controls',
                critical: true,
            },
            {
                id: 'cab_horn_alarm',
                label: 'Horn & Backup Alarm',
                categoryKey: 'in_cab_controls',
                categoryTitle: 'In-Cab / Controls',
            },
            {
                id: 'cab_wipers_washer',
                label: 'Windshield Wipers & Washer',
                categoryKey: 'in_cab_controls',
                categoryTitle: 'In-Cab / Controls',
            },
            {
                id: 'cab_gauges_indicators',
                label: 'Gauges & Warning Indicators',
                categoryKey: 'in_cab_controls',
                categoryTitle: 'In-Cab / Controls',
            },
            {
                id: 'cab_seatbelts',
                label: 'Seatbelts & Cab Seating',
                categoryKey: 'in_cab_controls',
                categoryTitle: 'In-Cab / Controls',
            },
            {
                id: 'cab_emergency_gear',
                label: 'Emergency Gear (Fire Extinguisher, Triangles)',
                categoryKey: 'in_cab_controls',
                categoryTitle: 'In-Cab / Controls',
            },
        ],
    },
    {
        key: 'brakes_suspension',
        title: 'Brakes & Suspension',
        applicableTo: ['carrier', 'mobile_crane'],
        items: [
            {
                id: 'brake_service_brakes',
                label: 'Service Brakes / Foot Pedal',
                categoryKey: 'brakes_suspension',
                categoryTitle: 'Brakes & Suspension',
                critical: true,
            },
            {
                id: 'brake_parking_brake',
                label: 'Parking Brake / Spring Brake',
                categoryKey: 'brakes_suspension',
                categoryTitle: 'Brakes & Suspension',
                critical: true,
            },
            {
                id: 'brake_lines_hoses',
                label: 'Brake Lines & Air Hoses',
                categoryKey: 'brakes_suspension',
                categoryTitle: 'Brakes & Suspension',
                critical: true,
            },
            {
                id: 'brake_air_compressor',
                label: 'Air Compressor & Pressure Build',
                categoryKey: 'brakes_suspension',
                categoryTitle: 'Brakes & Suspension',
                critical: true,
            },
            {
                id: 'brake_suspension_springs',
                label: 'Suspension Springs & Shock Absorbers',
                categoryKey: 'brakes_suspension',
                categoryTitle: 'Brakes & Suspension',
            },
        ],
    },
    {
        key: 'tires_wheels',
        title: 'Tires & Wheels',
        applicableTo: ['carrier', 'mobile_crane'],
        items: [
            {
                id: 'tire_tread_depth',
                label: 'Tire Tread Depth & Condition',
                categoryKey: 'tires_wheels',
                categoryTitle: 'Tires & Wheels',
            },
            {
                id: 'tire_pressure',
                label: 'Tire Inflation Pressure (Baseline 120 PSI)',
                categoryKey: 'tires_wheels',
                categoryTitle: 'Tires & Wheels',
            },
            {
                id: 'tire_wheel_rims_lugs',
                label: 'Wheel Rims & Lug Nut Torque',
                categoryKey: 'tires_wheels',
                categoryTitle: 'Tires & Wheels',
                critical: true,
            },
            {
                id: 'tire_hub_oil_seals',
                label: 'Hub Seals & Bearings',
                categoryKey: 'tires_wheels',
                categoryTitle: 'Tires & Wheels',
            },
        ],
    },
];
