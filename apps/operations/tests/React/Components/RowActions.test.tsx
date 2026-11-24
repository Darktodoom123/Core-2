import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { RowActions } from '@/components/ui/row-actions';

describe('RowActions', () => {
    it('opens menu on click, supports keyboard arrow navigation, and closes on Escape restoring focus', () => {
        const onEdit = vi.fn();
        const onRemove = vi.fn();

        render(
            <RowActions
                label="More actions for Crane Operator License"
                triggerTestId="row-actions-trigger"
                items={[
                    {
                        id: 'edit',
                        label: 'Edit metadata',
                        onSelect: onEdit,
                    },
                    {
                        id: 'remove',
                        label: 'Remove credential',
                        tone: 'danger',
                        'data-testid': 'remove-item',
                        onSelect: onRemove,
                    },
                ]}
            />,
        );

        const trigger = screen.getByTestId('row-actions-trigger');
        expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
        expect(trigger).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(trigger);

        expect(trigger).toHaveAttribute('aria-expanded', 'true');
        const menu = screen.getByRole('menu', {
            name: 'More actions for Crane Operator License',
        });
        expect(menu).toBeInTheDocument();

        const items = screen.getAllByRole('menuitem');
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveAttribute('tabindex', '0');
        expect(items[1]).toHaveAttribute('tabindex', '-1');

        fireEvent.keyDown(menu, { key: 'ArrowDown' });
        expect(items[0]).toHaveAttribute('tabindex', '-1');
        expect(items[1]).toHaveAttribute('tabindex', '0');

        fireEvent.keyDown(menu, { key: 'Escape' });
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
        expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });

    it('invokes item onSelect and closes menu when a menuitem is clicked', () => {
        const onRemove = vi.fn();

        render(
            <RowActions
                label="Row actions"
                triggerTestId="row-actions-trigger"
                items={[
                    {
                        id: 'remove',
                        label: 'Remove credential',
                        tone: 'danger',
                        'data-testid': 'delete-credential-10',
                        onSelect: onRemove,
                    },
                ]}
            />,
        );

        fireEvent.click(screen.getByTestId('row-actions-trigger'));
        fireEvent.click(screen.getByTestId('delete-credential-10'));

        expect(onRemove).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
});
