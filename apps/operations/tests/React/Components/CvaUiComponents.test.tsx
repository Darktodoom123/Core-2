import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    Button,
    ActionLink,
    Card,
    CardHeader,
    CardTitle,
    CardDescription,
    CardContent,
    CardFooter,
    Panel,
    Badge,
    StatusBadge,
    PriorityBadge,
    ReadinessChip,
    FuelUrgencyBadge,
    SegmentedTabs,
    Stat,
    Table,
    TableHeader,
    TableBody,
    TableRow,
    TableHead,
    TableCell,
    Modal,
    Input,
    Textarea,
    Select,
    Label,
    FormField,
    SectionCard,
    SectionCardHeader,
    SectionCardBody,
    ContextBand,
    FilterBar,
} from '@/components/ui';
import { applyTheme } from '@/lib/use-theme';

describe('CVA UI Components & Design System', () => {
    describe('Button', () => {
        it('renders with default variant and size', () => {
            render(<Button>Click me</Button>);
            const button = screen.getByRole('button', { name: 'Click me' });
            expect(button).toBeInTheDocument();
            expect(button).toHaveClass('bg-surface', 'border-border-control');
            // v3 md = 36px with 14/600 label; coarse pointers still get 44px.
            expect(button).toHaveClass(
                'h-9',
                'text-sm',
                '[@media(pointer:coarse)]:min-h-11',
            );
        });

        it('renders primary variant with flat Penpot Gold brand styling', () => {
            render(<Button variant="primary">Confirm Order</Button>);
            const button = screen.getByRole('button', {
                name: 'Confirm Order',
            });
            expect(button).toHaveClass('bg-brand');
            expect(button).toHaveClass('text-brand-contrast');
            expect(button).toHaveClass('focus-visible:outline-focus-ring');
        });

        it('renders danger variant with solid crimson styling', () => {
            render(<Button variant="danger">Delete Dispatch</Button>);
            const button = screen.getByRole('button', {
                name: 'Delete Dispatch',
            });
            expect(button).toHaveClass(
                'bg-danger-solid',
                'text-danger-contrast',
            );
        });

        it('keeps locked buttons focusable with aria-disabled and blocks clicks', () => {
            const onClick = vi.fn();
            render(
                <Button locked onClick={onClick}>
                    Activate dispatch
                </Button>,
            );
            const button = screen.getByRole('button', {
                name: 'Activate dispatch',
            });
            expect(button).toHaveAttribute('aria-disabled', 'true');
            expect(button).not.toBeDisabled();
            fireEvent.click(button);
            expect(onClick).not.toHaveBeenCalled();
        });

        it('disables interactions when disabled', () => {
            render(<Button disabled>Disabled Action</Button>);
            const button = screen.getByRole('button', {
                name: 'Disabled Action',
            });
            expect(button).toBeDisabled();
            // v3 disabled is a flat grey control, not a faded one.
            expect(button).toHaveClass(
                'disabled:bg-disabled-bg',
                'disabled:text-disabled-fg',
                'disabled:border-disabled-border',
            );
            expect(button).not.toHaveClass('disabled:opacity-50');
        });
    });

    describe('Card & Panel', () => {
        it('renders card with header, title, and content', () => {
            render(
                <Card>
                    <CardHeader>
                        <CardTitle>Fleet Inspection</CardTitle>
                        <CardDescription>Daily checklist</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <p>All cranes operational</p>
                    </CardContent>
                    <CardFooter>
                        <span>Verified</span>
                    </CardFooter>
                </Card>,
            );

            expect(screen.getByText('Fleet Inspection')).toBeInTheDocument();
            expect(screen.getByText('Daily checklist')).toBeInTheDocument();
            expect(
                screen.getByText('All cranes operational'),
            ).toBeInTheDocument();
            expect(screen.getByText('Verified')).toBeInTheDocument();
        });

        it('supports Panel alias for backwards compatibility', () => {
            render(<Panel>Legacy Panel Content</Panel>);
            expect(
                screen.getByText('Legacy Panel Content'),
            ).toBeInTheDocument();
        });
    });

    describe('Badge & StatusBadge', () => {
        it('renders badge with variants', () => {
            render(<Badge variant="brand">Brand Badge</Badge>);
            const badge = screen.getByText('Brand Badge');
            expect(badge).toHaveClass('bg-brand-soft');
        });

        it('renders StatusBadge with dot indicator and Penpot gold soft Scheduled styling', () => {
            const { container } = render(<StatusBadge status="Scheduled" />);
            expect(screen.getByText('Scheduled')).toBeInTheDocument();
            expect(container.firstChild).toHaveClass(
                'bg-brand-soft',
                'text-brand-strong',
            );
            expect(container.firstChild).toHaveAttribute(
                'data-status-pill',
                'true',
            );
            expect(
                container.querySelector('.h-1\\.5.w-1\\.5'),
            ).toBeInTheDocument();
        });

        it('reserves solid crimson for SOS while styling commercial Emergency in warning tones', () => {
            const { rerender } = render(<StatusBadge status="Emergency" />);
            const emergencyPill = screen.getByText('Emergency');
            expect(emergencyPill).toHaveClass(
                'bg-warning-soft',
                'text-warning',
            );
            expect(emergencyPill).not.toHaveClass('bg-danger-solid');

            // v3 boards: an SOS status pill is soft red; solid crimson is the strip only.
            rerender(<StatusBadge status="SOS" />);
            const sosPill = screen.getByText('SOS');
            expect(sosPill).toHaveClass('bg-danger-soft', 'text-danger');
            expect(sosPill).not.toHaveClass('bg-danger-solid');

            // Telemetry Stale is critical/danger (distinct from amber Delayed warning).
            rerender(<StatusBadge status="Stale" />);
            expect(screen.getByText('Stale')).toHaveClass(
                'bg-danger-soft',
                'text-danger',
            );
            rerender(<StatusBadge status="stale" />);
            expect(screen.getByText('stale')).toHaveClass(
                'bg-danger-soft',
                'text-danger',
            );
            rerender(<StatusBadge status="Delayed" />);
            expect(screen.getByText('Delayed')).toHaveClass(
                'bg-warning-soft',
                'text-warning',
            );
        });
    });

    describe('Stat Card', () => {
        it('renders metric overview with title, value, and delta', () => {
            render(
                <Stat
                    title="Active Dispatches"
                    value={42}
                    description="Updated 2 mins ago"
                    delta={{ value: '+12%', trend: 'up' }}
                />,
            );

            expect(screen.getByText('Active Dispatches')).toBeInTheDocument();
            expect(screen.getByText('42')).toBeInTheDocument();
            expect(screen.getByText('Updated 2 mins ago')).toBeInTheDocument();
            expect(screen.getByText('↑ +12%')).toBeInTheDocument();
        });

        it('supports semantic tones and selection state', () => {
            const handleClick = vi.fn();
            render(
                <Stat
                    title="Pending Sign-Off"
                    value={5}
                    tone="warning"
                    selected={true}
                    onClick={handleClick}
                />,
            );

            const card = screen.getByRole('button', {
                name: /pending sign-off/i,
            });
            expect(card).toHaveAttribute('aria-pressed', 'true');
            expect(card).toHaveClass('border-warning');

            fireEvent.click(card);
            expect(handleClick).toHaveBeenCalledTimes(1);

            fireEvent.keyDown(card, { key: 'Enter' });
            expect(handleClick).toHaveBeenCalledTimes(2);
        });
    });

    describe('Table Primitives', () => {
        it('renders accessible responsive table structure', () => {
            render(
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Job ID</TableHead>
                            <TableHead>Status</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        <TableRow>
                            <TableCell>DSP-101</TableCell>
                            <TableCell>En route</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>,
            );

            expect(screen.getByText('Job ID')).toBeInTheDocument();
            expect(screen.getByText('DSP-101')).toBeInTheDocument();
            expect(screen.getByText('En route')).toBeInTheDocument();
        });

        it('supports containerClassName override and row selection', () => {
            render(
                <Table containerClassName="border-0 rounded-none shadow-none">
                    <TableBody>
                        <TableRow selected={true}>
                            <TableCell>Active Crane</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>,
            );

            const row = screen.getByText('Active Crane').closest('tr');
            expect(row).toHaveAttribute('data-state', 'selected');
            expect(row).toHaveAttribute('data-selected-row', 'true');
            expect(row).toHaveAttribute('aria-selected', 'true');
            expect(row).toHaveClass('bg-row-selected', 'ui-table-row-selected');
            expect(row?.className).not.toContain('inset_3px');

            const container = row?.closest('div');
            expect(container).toHaveClass('border-0');
            expect(container).toHaveClass('rounded-none');
        });
    });

    describe('Compact surfaces (Phase 0)', () => {
        it('renders a compact section card labelled by its title', () => {
            render(
                <SectionCard>
                    <SectionCardHeader
                        title="Crew"
                        actions={<Button size="sm">Add</Button>}
                    />
                    <SectionCardBody>
                        <p>Alex Reyes</p>
                    </SectionCardBody>
                </SectionCard>,
            );
            const section = screen.getByRole('region', { name: 'Crew' });
            const heading = screen.getByRole('heading', { name: 'Crew' });

            expect(section.tagName).toBe('SECTION');
            expect(section).toHaveClass('rounded-xl', 'border', 'bg-surface');
            expect(section.className).not.toMatch(/rounded-2xl|p-5|p-6/);
            expect(heading).toHaveClass('text-[0.9375rem]', 'font-semibold');
            expect(heading.parentElement?.parentElement).toHaveClass(
                'px-4',
                'py-3',
            );
            expect(
                screen.getByRole('button', { name: 'Add' }),
            ).toBeInTheDocument();
        });

        it('uses sentence case, never uppercase tracking, in section headers', () => {
            render(
                <SectionCard>
                    <SectionCardHeader
                        title="Recent jobs"
                        description="Today"
                    />
                </SectionCard>,
            );
            const header = screen
                .getByRole('heading', { name: 'Recent jobs' })
                .closest('header');

            expect(header?.innerHTML).not.toMatch(/uppercase|tracking-wider/);
            expect(screen.getByText('Today')).toBeInTheDocument();
        });

        it('warns when a card is placed inside a card', () => {
            const error = vi
                .spyOn(console, 'error')
                .mockImplementation(() => undefined);

            render(
                <SectionCard aria-label="Outer">
                    <SectionCard aria-label="Inner">Nested</SectionCard>
                </SectionCard>,
            );

            expect(error).toHaveBeenCalledWith(
                expect.stringContaining('SectionCard cannot be nested'),
            );
            error.mockRestore();
        });

        it('never points aria-labelledby at a missing title', () => {
            const { container } = render(<SectionCard>Body only</SectionCard>);

            expect(container.querySelector('section')).not.toHaveAttribute(
                'aria-labelledby',
            );
        });

        it('does not warn for sibling cards', () => {
            const error = vi
                .spyOn(console, 'error')
                .mockImplementation(() => undefined);

            render(
                <>
                    <SectionCard aria-label="First">One</SectionCard>
                    <SectionCard aria-label="Second">Two</SectionCard>
                </>,
            );

            expect(error).not.toHaveBeenCalled();
            error.mockRestore();
        });

        it('renders a full-width context band as a labelled region', () => {
            render(
                <ContextBand label="Job context">
                    <h1>R6-BROWSER-001</h1>
                </ContextBand>,
            );
            const band = screen.getByRole('region', { name: 'Job context' });

            expect(band).toHaveClass('w-full', 'border-b', 'bg-surface');
            expect(band.className).not.toMatch(/rounded/);
        });

        it('groups list filters in a recessed well filter bar', () => {
            render(
                <FilterBar label="Filter candidates">
                    <Input aria-label="Search candidates" />
                </FilterBar>,
            );
            const bar = screen.getByRole('group', {
                name: 'Filter candidates',
            });

            expect(bar).toHaveClass('ui-filter-well', 'min-h-row');
            expect(bar).toHaveAttribute('data-surface-well', 'true');
            expect(
                screen.getByRole('textbox', { name: 'Search candidates' }),
            ).toBeInTheDocument();
        });

        it('renders SectionCard elevation, tone, accent and header variants via data attributes and overflow-clip', () => {
            render(
                <SectionCard
                    aria-label="Focus card"
                    elevation={2}
                    tone="default"
                    accent="brand-top"
                >
                    <SectionCardHeader title="Next decision" variant="band" />
                    <SectionCardBody>Body</SectionCardBody>
                </SectionCard>,
            );
            const card = screen.getByRole('region', { name: 'Focus card' });
            expect(card).toHaveClass('overflow-clip', 'elevation-2');
            expect(card).toHaveAttribute('data-elevation', '2');
            expect(card).toHaveAttribute('data-tone', 'default');
            expect(card).toHaveAttribute('data-accent', 'brand-top');
            expect(card.querySelector('header')).toHaveAttribute(
                'data-variant',
                'band',
            );
        });

        it('renders StatusBadge unknown tone with neutral dashed border and Not recorded label', () => {
            render(<StatusBadge status="unknown" />);
            const pill = screen.getByText('Not recorded');
            expect(pill).toHaveAttribute('data-status-tone', 'unknown');
            expect(pill).toHaveClass('border-dashed');
        });

        it('uses sentence-case headers in default and compact tables and supports sticky stacked rows', () => {
            const view = render(
                <Table stickyHeader>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Job</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        <TableRow>
                            <TableCell>R6-1</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>,
            );
            const defaultHead = screen.getByRole('columnheader', {
                name: 'Job',
            });
            expect(defaultHead).toHaveClass('h-11', 'normal-case');
            expect(defaultHead.className).not.toMatch(/\buppercase\b/);
            expect(screen.getByRole('cell', { name: 'R6-1' })).toHaveClass(
                'p-4',
            );
            view.unmount();

            render(
                <Table density="compact" stack>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Job</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        <TableRow>
                            <TableCell label="Job">R6-1</TableCell>
                        </TableRow>
                    </TableBody>
                </Table>,
            );
            const head = screen.getByRole('columnheader', { name: 'Job' });
            const cell = screen.getByRole('cell', { name: 'R6-1' });

            expect(head).toHaveClass('h-row', 'normal-case');
            expect(head.className).not.toMatch(/\buppercase\b/);
            expect(cell).toHaveClass('px-3', 'py-2');
            expect(cell).toHaveAttribute('data-label', 'Job');
            expect(screen.getByRole('table')).toHaveClass('ui-table-stack');
            // Stacking changes `display`, so the roles are set explicitly.
            expect(screen.getByRole('table')).toHaveAttribute('role', 'table');
            expect(cell).toHaveAttribute('role', 'cell');
            expect(head).toHaveAttribute('role', 'columnheader');
        });
    });

    describe('Modal & Dialog', () => {
        it('renders modal dialog when open is true', () => {
            const onClose = vi.fn();
            render(
                <Modal
                    open={true}
                    onClose={onClose}
                    title="Assign Operator"
                    description="Select a qualified crane operator"
                >
                    <p>Modal body content</p>
                </Modal>,
            );

            expect(screen.getByText('Assign Operator')).toBeInTheDocument();
            expect(
                screen.getByText('Select a qualified crane operator'),
            ).toBeInTheDocument();
            expect(screen.getByText('Modal body content')).toBeInTheDocument();

            const closeButton = screen.getByRole('button', {
                name: 'Close dialog',
            });
            fireEvent.click(closeButton);
            expect(onClose).toHaveBeenCalledTimes(1);
        });

        it('does not render dialog when open is false', () => {
            render(
                <Modal open={false} onClose={() => {}} title="Hidden Dialog">
                    <p>Hidden body</p>
                </Modal>,
            );

            expect(screen.queryByText('Hidden Dialog')).toBeNull();
        });
    });

    describe('Form Primitives', () => {
        it('renders standalone Label with required asterisk', () => {
            render(<Label required>Operator Name</Label>);
            expect(screen.getByText('Operator Name')).toBeInTheDocument();
            expect(screen.getByText('*')).toBeInTheDocument();
        });

        it('renders FormField with label, input, description, and error', () => {
            render(
                <FormField
                    label="Crane Serial"
                    description="Enter 6-digit asset code"
                    error="Asset code is required"
                    required
                >
                    <Input placeholder="CR-0000" error />
                </FormField>,
            );

            expect(screen.getByText('Crane Serial')).toBeInTheDocument();
            expect(screen.getByText('*')).toBeInTheDocument();
            expect(
                screen.getByText('Asset code is required'),
            ).toBeInTheDocument();
            expect(screen.getByPlaceholderText('CR-0000')).toHaveAttribute(
                'aria-invalid',
                'true',
            );
        });

        it('uses neutral focus-ring styling without gold borders on Input, Textarea, and Select', () => {
            render(
                <>
                    <Input aria-label="Unit code" />
                    <Textarea aria-label="Notes" />
                    <Select aria-label="Fuel source">
                        <option value="petron_partner">Petron PO</option>
                    </Select>
                </>,
            );

            for (const control of [
                screen.getByRole('textbox', { name: 'Unit code' }),
                screen.getByRole('textbox', { name: 'Notes' }),
                screen.getByRole('combobox', { name: 'Fuel source' }),
            ]) {
                expect(control).toHaveClass(
                    'focus-visible:outline-focus-ring',
                    'focus-visible:border-focus-ring',
                );
                expect(control.className).not.toContain('focus:border-brand');
            }
        });
    });

    describe('Theming Engine', () => {
        beforeEach(() => {
            document.documentElement.classList.remove('dark');
            document.documentElement.removeAttribute('data-theme');
        });

        it('applies dark theme to document root', () => {
            const resolved = applyTheme('dark');
            expect(resolved).toBe('dark');
            expect(document.documentElement.classList.contains('dark')).toBe(
                true,
            );
            expect(document.documentElement.getAttribute('data-theme')).toBe(
                'dark',
            );
        });

        it('applies light theme to document root', () => {
            const resolved = applyTheme('light');
            expect(resolved).toBe('light');
            expect(document.documentElement.classList.contains('dark')).toBe(
                false,
            );
            expect(document.documentElement.getAttribute('data-theme')).toBe(
                'light',
            );
        });
    });

    describe('Phase 3 Accessibility & Visual Hygiene Primitives', () => {
        it('renders non-color-only PriorityBadge, ReadinessChip, FuelUrgencyBadge, and lowercase offline StatusBadge', () => {
            const { container } = render(
                <div>
                    <PriorityBadge priority="emergency" />
                    <PriorityBadge priority="priority" />
                    <PriorityBadge priority="routine" />
                    <ReadinessChip tone="ready" label="Ready" />
                    <ReadinessChip tone="warning" label="Overlap" />
                    <FuelUrgencyBadge urgency="normal" />
                    <FuelUrgencyBadge urgency="urgent" />
                    <FuelUrgencyBadge urgency="critical" />
                    <StatusBadge status="offline" />
                </div>,
            );

            expect(screen.getByText('Emergency')).toHaveClass(
                'bg-warning-soft',
                'border-danger',
            );
            expect(screen.getByText('Priority')).toHaveClass('bg-warning-soft');
            expect(screen.getByText('Ready').querySelector('svg')).not.toBeNull();
            expect(
                screen.getByText('Overlap').querySelector('svg'),
            ).not.toBeNull();
            expect(screen.queryByText('Normal')).not.toBeInTheDocument();
            expect(screen.getByText('Urgent')).toHaveClass('bg-warning-soft');
            expect(screen.getByText('Critical')).toHaveClass('bg-danger-soft');
            const offlinePill = screen.getByText('offline');
            expect(
                offlinePill.querySelector('.rounded-none'),
            ).toBeInTheDocument();
            expect(container.querySelector('.text-\\[\\#9a3412\\]')).toBeNull();
        });

        it('enforces coarse pointer sizing on icon buttons, Cobalt ActionLink, and symmetric SegmentedTabs padding', () => {
            render(
                <div>
                    <Button size="iconSm" aria-label="Close">
                        ×
                    </Button>
                    <ActionLink onClick={vi.fn()}>Review →</ActionLink>
                    <SegmentedTabs
                        label="Views"
                        value="a"
                        onChange={vi.fn()}
                        options={[
                            { value: 'a', label: 'Alpha', count: 3 },
                            { value: 'b', label: 'Beta' },
                        ]}
                    />
                </div>,
            );

            const closeBtn = screen.getByRole('button', { name: 'Close' });
            expect(closeBtn.className).toContain(
                '[@media(pointer:coarse)]:min-w-11',
            );
            const actionLink = screen.getByRole('button', { name: 'Review →' });
            expect(actionLink.className).toContain('text-brand-link');
            expect(actionLink.className).toContain('min-h-7');
            const alphaTab = screen.getByRole('tab', { name: /Alpha/ });
            expect(alphaTab.className).toContain('px-3.5');
            expect(alphaTab.className).not.toContain('pr-[21px]');
            expect(alphaTab.className).toContain(
                '[@media(pointer:coarse)]:min-w-11',
            );
        });
    });
});
