export interface ResolveRequestedSectionOptions {
    canViewSos?: boolean;
    canViewTracking?: boolean;
    canViewApprovals?: boolean;
    canViewNotifications?: boolean;
}

/**
 * The section to show for a requested `view`, matching the server's
 * OperationsWorkspaceController::initialSection: `exports` opens Job reports
 * when the user has it, otherwise the audit trail (where administrators
 * collect their exports); non-sidebar views (`sos`, `notifications`,
 * `tracking`, `approvals`) are permitted according to the user's capabilities;
 * anything the user cannot see falls back to the first section.
 */
export function resolveRequestedSection(
    requested: string | null,
    navigation: ReadonlyArray<{ id: string }>,
    options?: ResolveRequestedSectionOptions,
): string | null {
    const has = (id: string) => navigation.some((item) => item.id === id);
    const section =
        requested === 'exports'
            ? has('reports')
                ? 'reports'
                : 'audit'
            : requested;

    if (section === 'sos' && (options?.canViewSos || has('sos'))) {
        return 'sos';
    }

    if (
        section === 'notifications' &&
        (options?.canViewNotifications ?? navigation.length > 0)
    ) {
        return 'notifications';
    }

    if (section !== null && has(section)) {
        return section;
    }

    if (section === 'tracking' && options?.canViewTracking) {
        return 'tracking';
    }

    if (section === 'approvals' && options?.canViewApprovals) {
        return 'approvals';
    }

    return navigation[0]?.id ?? null;
}
