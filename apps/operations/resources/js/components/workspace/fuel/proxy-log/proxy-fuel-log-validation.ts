export function validatePositiveQuantity(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return 'Enter the actual fuel quantity dispensed in litres.';
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric <= 0) {
        return 'Fuel quantity must be greater than zero.';
    }

    if (numeric > 100000) {
        return 'Fuel quantity must not exceed 100,000 L.';
    }

    return null;
}

export function validateOptionalMeter(
    value: string,
    isHourMeter: boolean,
): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric < 0) {
        return isHourMeter
            ? 'Engine hours must be zero or higher.'
            : 'Odometer reading must be zero or higher.';
    }

    if (!isHourMeter && !Number.isInteger(numeric)) {
        return 'Enter whole kilometres for the odometer reading.';
    }

    return null;
}

export function validateOptionalCost(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const numeric = Number(trimmed);

    if (!Number.isFinite(numeric) || numeric < 0) {
        return 'Total cost must be zero or higher.';
    }

    return null;
}

export function validateOptionalDispensedAt(value: string): string | null {
    const trimmed = value.trim();

    if (trimmed === '') {
        return null;
    }

    const parsed = new Date(trimmed);

    if (Number.isNaN(parsed.getTime())) {
        return 'Enter a valid date and time.';
    }

    return null;
}
