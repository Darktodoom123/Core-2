import { act, fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useEscapeClose } from '@/hooks/use-escape-close';

function Harness({
    active,
    onClose,
    ignoreInsideDialog,
    withDialog = false,
    withMenu = false,
}: {
    active: boolean;
    onClose: () => void;
    ignoreInsideDialog?: boolean;
    withDialog?: boolean;
    withMenu?: boolean;
}) {
    useEscapeClose(active, onClose, { ignoreInsideDialog });

    return (
        <div>
            {withDialog && (
                <div role="dialog" aria-label="Confirmation">
                    Dialog
                </div>
            )}
            {withMenu && <div role="menu">Menu</div>}
        </div>
    );
}

describe('useEscapeClose', () => {
    it('calls onClose on Escape only when active', () => {
        const onClose = vi.fn();
        const { rerender } = render(
            <Harness active={false} onClose={onClose} />,
        );

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();

        rerender(<Harness active onClose={onClose} />);
        fireEvent.keyDown(window, { key: 'Enter' });
        expect(onClose).not.toHaveBeenCalled();

        act(() => {
            fireEvent.keyDown(window, { key: 'Escape' });
        });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('ignores Escape when a dialog or menu is open unless disabled', () => {
        const onClose = vi.fn();
        const { rerender } = render(
            <Harness active onClose={onClose} withDialog />,
        );

        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();

        rerender(<Harness active onClose={onClose} withMenu />);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();

        rerender(
            <Harness
                active
                onClose={onClose}
                withDialog
                ignoreInsideDialog={false}
            />,
        );
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
