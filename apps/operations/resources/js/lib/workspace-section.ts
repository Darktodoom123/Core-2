/**
 * The section to show for a requested `view`, matching the server's
 * OperationsWorkspaceController::initialSection: `exports` opens Job reports
 * when the user has it, otherwise the audit trail (where administrators
 * collect their exports); anything the user cannot see falls back to the
 * first section.
 */
export function resolveRequestedSection(
    requested: string | null,
    navigation: ReadonlyArray<{ id: string }>,
): string | null {
    const has = (id: string) => navigation.some((item) => item.id === id);
    const section =
        requested === 'exports'
            ? has('reports')
                ? 'reports'
                : 'audit'
            : requested;

    return section !== null && has(section)
        ? section
        : (navigation[0]?.id ?? null);
}
