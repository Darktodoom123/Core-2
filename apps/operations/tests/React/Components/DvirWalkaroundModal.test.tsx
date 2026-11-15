import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
    DvirWalkaroundModal,
    resolveSafeServerPhotoUrl,
} from '@/components/workspace/fleet/dvir-walkaround-modal';
import type { AssetViewModel } from '@/types/workspace';

function buildDvir(
    photos: NonNullable<AssetViewModel['latest_dvir']>['photos'],
): NonNullable<AssetViewModel['latest_dvir']> {
    return {
        id: 101,
        type: 'pre_trip',
        status: 'passed',
        has_defects: false,
        critical_defects_count: 0,
        inspector_name: 'Operator One',
        completed_at: '2026-11-15T08:00:00Z',
        photos,
    };
}

describe('DvirWalkaroundModal URL allowlist', () => {
    it('allows only same-origin server DVIR photo routes', () => {
        expect(resolveSafeServerPhotoUrl('/operations/dvir-photos/42')).toBe(
            '/operations/dvir-photos/42',
        );
        expect(resolveSafeServerPhotoUrl('/api/v1/dvir/photos/42')).toBe(
            '/api/v1/dvir/photos/42',
        );
        expect(
            resolveSafeServerPhotoUrl('https://evil.example/payload.jpg'),
        ).toBeNull();
        expect(
            resolveSafeServerPhotoUrl('data:image/svg+xml,<svg/>'),
        ).toBeNull();
        expect(resolveSafeServerPhotoUrl('javascript:alert(1)')).toBeNull();
        expect(resolveSafeServerPhotoUrl('//evil.example/foo')).toBeNull();
    });

    it('renders server-provided photo URLs and blocks external/data URLs', () => {
        const { rerender } = render(
            <DvirWalkaroundModal
                isOpen
                onClose={vi.fn()}
                assetCode="CRN-101"
                assetName="Tadano Crane"
                dvir={buildDvir([
                    {
                        id: 10,
                        angle: 'front',
                        file_name: 'front.png',
                        file_size_bytes: 1024,
                        url: '/operations/dvir-photos/10',
                    },
                ])}
            />,
        );

        const imgs = screen.getAllByRole('img');
        expect(imgs[0]).toHaveAttribute('src', '/operations/dvir-photos/10');
        expect(
            screen.getByTitle('Open full resolution in new tab'),
        ).toHaveAttribute('href', '/operations/dvir-photos/10');

        rerender(
            <DvirWalkaroundModal
                isOpen
                onClose={vi.fn()}
                assetCode="CRN-101"
                assetName="Tadano Crane"
                dvir={buildDvir([
                    {
                        id: 11,
                        angle: 'front',
                        file_name: 'evil.svg',
                        file_size_bytes: 1024,
                        url: 'data:image/svg+xml,<svg onload=alert(1)/>',
                    },
                ])}
            />,
        );

        expect(screen.queryByRole('img')).not.toBeInTheDocument();
        expect(
            screen.queryByTitle('Open full resolution in new tab'),
        ).not.toBeInTheDocument();
        expect(
            screen.getByText(/unverified source blocked/i),
        ).toBeInTheDocument();
    });
});
