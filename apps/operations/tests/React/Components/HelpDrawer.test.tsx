import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HelpDrawer } from '@/components/workspace/help-drawer';
import type { WorkspaceSection } from '@/types/workspace';

const TITLE = 'How dispatches progress';

/** Every key of the WorkspaceSection union, read from its declaration. */
function sectionKeys(): WorkspaceSection[] {
    const source = readFileSync(
        resolve(__dirname, '../../../resources/js/types/workspace-shell.ts'),
        'utf8',
    );
    const union = source
        .split('export type WorkspaceSection =')[1]
        .split(';')[0];

    return [...union.matchAll(/'([^']+)'/g)].map(
        (match) => match[1] as WorkspaceSection,
    );
}

function pageHelp(section: WorkspaceSection | 'account'): string {
    const { unmount } = render(
        <HelpDrawer open onClose={vi.fn()} pageTitle="x" section={section} />,
    );
    const heading = screen.getByRole('heading', { name: 'On this page' });
    const text = heading.parentElement?.querySelector('p')?.textContent ?? '';
    unmount();

    return text;
}

describe('HelpDrawer', () => {
    it('explains how dispatches progress on the Dispatch page only', () => {
        const props = { open: true, onClose: vi.fn(), pageTitle: 'Dispatch' };
        const { rerender } = render(
            <HelpDrawer {...props} section="dispatch" />,
        );

        const heading = screen.getByRole('heading', { name: TITLE });
        expect(
            within(heading.parentElement!).getAllByRole('listitem').length,
        ).toBeGreaterThan(2);

        rerender(<HelpDrawer {...props} section="fuel" />);
        expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    });

    it('has its own text for every section of the workspace', () => {
        const keys = sectionKeys();
        expect(keys).toContain('tracking');
        expect(keys).toContain('approvals');

        for (const section of [...keys, 'account' as const]) {
            const text = pageHelp(section);
            expect(text, section).not.toBe('');
            expect(text, section).not.toMatch(/Ctrl K/);
        }
    });

    it('describes a job page, not the dispatch list, on a job', () => {
        render(
            <HelpDrawer
                open
                onClose={vi.fn()}
                pageTitle="DSP-1"
                section="dispatch"
                page="job"
            />,
        );

        const heading = screen.getByRole('heading', { name: 'On this page' });
        const text = heading.parentElement!.textContent ?? '';
        expect(text).not.toContain('Each row is one dispatch');

        for (const part of [
            'Assign crew & equipment',
            'Readiness',
            'Activate dispatch',
            'Timeline & audit',
            'Cancel dispatch',
        ]) {
            expect(text).toContain(part);
        }
    });

    it('names the fuel states and steps the buttons use', () => {
        const text = pageHelp('fuel');

        expect(text).toContain('Submitted, Forwarded, Approved, Released');
        expect(text).toContain('Approve & release');
        expect(text).toContain('Release fuel');
    });
});
