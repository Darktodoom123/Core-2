import { fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FleetDocumentsSection } from '@/components/workspace/fleet/fleet-documents-section';
import { FuelLogRecord } from '@/components/workspace/fuel/fuel-log-record';
import { PersonnelWorkspaceSection } from '@/components/workspace/personnel/personnel-workspace-section';
import {
    resolveSafeAttachmentUrl,
    resolveSafePreviewMediaUrl,
    resolveSafeSameOriginUrl,
} from '@/lib/safe-url';
import type {
    AssetViewModel,
    FuelLogViewModel,
    WorkspaceCapabilities,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import { rosterLoaded, stubRosterFetch } from './support/roster-fetch';

vi.mock('@inertiajs/react', () => ({
    router: {
        delete: vi.fn(),
    },
    useForm: (initialValues: Record<string, unknown>) => ({
        data: initialValues,
        setData: vi.fn(),
        post: vi.fn(),
        patch: vi.fn(),
        errors: {},
        processing: false,
        reset: vi.fn(),
        clearErrors: vi.fn(),
        setError: vi.fn(),
    }),
}));

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('safe-url origin validation', () => {
    it('allows same-origin paths and normalized same-origin URLs while rejecting unsafe URLs', () => {
        const origin = window.location.origin;

        expect(
            resolveSafeSameOriginUrl('/operations/attachments/55/download'),
        ).toBe('/operations/attachments/55/download');
        expect(
            resolveSafeSameOriginUrl(
                `${origin}/operations/attachments/55/download?v=1`,
            ),
        ).toBe('/operations/attachments/55/download?v=1');

        expect(
            resolveSafeSameOriginUrl('https://evil.example/payload.pdf'),
        ).toBeNull();
        expect(
            resolveSafeSameOriginUrl(`${origin}//evil.example/payload.pdf`),
        ).toBeNull();
        expect(
            resolveSafeSameOriginUrl('//evil.example/payload.pdf'),
        ).toBeNull();
        expect(
            resolveSafeSameOriginUrl('/\\evil.example/payload.pdf'),
        ).toBeNull();
        expect(resolveSafeSameOriginUrl('javascript:alert(1)')).toBeNull();
        expect(
            resolveSafeSameOriginUrl(
                'data:text/html,<script>alert(1)</script>',
            ),
        ).toBeNull();
        expect(resolveSafeSameOriginUrl(`blob:${origin}/1234-5678`)).toBeNull();
        expect(
            resolveSafeSameOriginUrl(
                'https://user:pass@localhost/operations/attachments/55/download',
            ),
        ).toBeNull();
        expect(
            resolveSafeSameOriginUrl('/operations/attachments/55\n/download'),
        ).toBeNull();
    });

    it('uses the Origin API when available in globalThis', () => {
        const origin = window.location.origin;
        const from = vi.fn((value: unknown) => {
            const resolved = value instanceof URL ? value.origin : origin;
            const opaque = resolved === 'null';

            return {
                opaque,
                isSameOrigin(other: { opaque: boolean; _origin?: string }) {
                    return (
                        !opaque && !other.opaque && resolved === other._origin
                    );
                },
                _origin: resolved,
            };
        });

        vi.stubGlobal(
            'Origin',
            Object.assign(function Origin() {}, { from }),
        );

        expect(
            resolveSafeSameOriginUrl('/operations/attachments/99/download'),
        ).toBe('/operations/attachments/99/download');
        expect(
            resolveSafeSameOriginUrl('https://evil.example/doc.pdf'),
        ).toBeNull();
        expect(from).toHaveBeenCalled();
    });

    it('enforces explicit attachment routes, rejects path traversal and temporary_url redirects', () => {
        const origin = window.location.origin;

        expect(
            resolveSafeAttachmentUrl('/operations/attachments/42/download'),
        ).toBe('/operations/attachments/42/download');
        expect(
            resolveSafeAttachmentUrl(
                `${origin}/operations/attachments/42/download?v=2`,
            ),
        ).toBe('/operations/attachments/42/download?v=2');
        expect(
            resolveSafeAttachmentUrl('/api/v1/attachments/42/download'),
        ).toBe('/api/v1/attachments/42/download');
        expect(resolveSafeAttachmentUrl('/storage/receipts/abc.pdf')).toBe(
            '/storage/receipts/abc.pdf',
        );
        expect(
            resolveSafeAttachmentUrl('/storage/receipts/100%25_ok.pdf'),
        ).toBe('/storage/receipts/100%25_ok.pdf');
        expect(
            resolveSafeAttachmentUrl(
                'https://ops.example.com/operations/attachments/42/download',
                { currentOrigin: 'https://ops.example.com' },
            ),
        ).toBe('/operations/attachments/42/download');

        // Rejects non-attachment same-origin HTML/app routes
        expect(resolveSafeAttachmentUrl('/account')).toBeNull();
        expect(resolveSafeAttachmentUrl('/operations')).toBeNull();
        expect(
            resolveSafeAttachmentUrl('/operations/attachments/abc/download'),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                '/operations/attachments/42/download/extra',
            ),
        ).toBeNull();
        expect(resolveSafeAttachmentUrl('/storage/')).toBeNull();

        // Rejects temporary_url redirect parameters (case-insensitive & PHP-normalized variants)
        expect(
            resolveSafeAttachmentUrl(
                '/operations/attachments/42/download?temporary_url=1',
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                '/operations/attachments/42/download?TEMPORARY_URL=true',
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                '/api/v1/attachments/42/download?v=1&Temporary_Url=0',
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                '/operations/attachments/42/download?temporary.url=1',
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                '/operations/attachments/42/download?temporary+url=1',
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                '/operations/attachments/42/download?temporary_url[]=1',
            ),
        ).toBeNull();

        // Rejects path traversal (raw, normalized, percent-encoded, double-encoded)
        expect(resolveSafeAttachmentUrl('/storage/../secret')).toBeNull();
        expect(
            resolveSafeAttachmentUrl('/storage/receipts/../secret.pdf'),
        ).toBeNull();
        expect(resolveSafeAttachmentUrl('/storage/./secret.pdf')).toBeNull();
        expect(resolveSafeAttachmentUrl('/storage/%2e%2e/secret')).toBeNull();
        expect(resolveSafeAttachmentUrl('/storage/%2e%2e%2fsecret')).toBeNull();
        expect(
            resolveSafeAttachmentUrl('/storage/%252e%252e/secret'),
        ).toBeNull();

        // Rejects cross-origin, unsafe schemes, non-strings, and invalid currentOrigin
        expect(
            resolveSafeAttachmentUrl(
                'https://evil.example/operations/attachments/42/download',
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                'https://other.example.com/operations/attachments/42/download',
                { currentOrigin: 'https://ops.example.com' },
            ),
        ).toBeNull();
        expect(
            resolveSafeAttachmentUrl('/operations/attachments/42/download', {
                currentOrigin: 'null',
            }),
        ).toBeNull();
        expect(resolveSafeAttachmentUrl('javascript:alert(1)')).toBeNull();
        expect(
            resolveSafeAttachmentUrl(
                'data:application/pdf;base64,JVBERi0xLjQK',
            ),
        ).toBeNull();
        expect(resolveSafeAttachmentUrl(null)).toBeNull();
        expect(resolveSafeAttachmentUrl(undefined)).toBeNull();
        expect(resolveSafeAttachmentUrl(42)).toBeNull();
    });

    it('allows same-origin or credential-free HTTPS URLs for image previews and rejects unsafe schemes', () => {
        expect(
            resolveSafePreviewMediaUrl('/operations/attachments/55/download'),
        ).toBe('/operations/attachments/55/download');
        expect(
            resolveSafePreviewMediaUrl('https://cdn.example.com/rec-1001.jpg'),
        ).toBe('https://cdn.example.com/rec-1001.jpg');

        expect(
            resolveSafePreviewMediaUrl('http://insecure.example.com/rec.jpg'),
        ).toBeNull();
        expect(
            resolveSafePreviewMediaUrl(
                'https://user:secret@cdn.example.com/a.jpg',
            ),
        ).toBeNull();
        expect(resolveSafePreviewMediaUrl('javascript:alert(1)')).toBeNull();
        expect(
            resolveSafePreviewMediaUrl('data:image/svg+xml,<svg/>'),
        ).toBeNull();
    });
});

describe('iframe attachment preview guards', () => {
    function makeAsset(downloadUrl: string): AssetViewModel {
        return {
            id: 77,
            code: 'CRN-77',
            name: 'Tadano 50T',
            kind: 'crane',
            type: 'mobile_crane',
            status: 'available',
            capacity_tons: '50',
            active_assignments: 0,
            documents: [
                {
                    id: 901,
                    category: 'crane_certification',
                    category_label: 'Crane Certification',
                    title: 'Crane Load Certificate',
                    document_number: 'CERT-901',
                    issuing_authority: 'DOLE',
                    issued_at: '2026-01-01',
                    expires_at: '2027-01-01',
                    status: 'active',
                    validity_status: 'valid',
                    is_expired: false,
                    expires_soon: false,
                    notes: null,
                    attachment: {
                        id: 901,
                        original_filename: 'certificate.pdf',
                        mime_type: 'application/pdf',
                        size_bytes: 1024,
                        download_url: downloadUrl,
                    },
                },
            ],
        } as unknown as AssetViewModel;
    }

    function makeFuelLog(
        receiptUrl: string,
        mimeType = 'application/pdf',
        receiptPath = 'receipts/slip.pdf',
    ): FuelLogViewModel {
        return {
            id: 501,
            quantity_litres: '100',
            total_cost: '6500',
            price_per_litre: '65.00',
            hour_meter: null,
            odometer_km: 12000,
            is_anomaly: false,
            effective_burn_rate: null,
            recorded_at: '2026-12-01T08:00:00Z',
            recorded_by: { id: 2, name: 'Operator One' },
            receipt_path: receiptPath,
            receipt_url: receiptUrl,
            receipt_mime_type: mimeType,
            fuel_station: 'Petron',
            remarks: null,
        } as unknown as FuelLogViewModel;
    }

    const baseCapabilities: WorkspaceCapabilities = {
        create_dispatch: false,
        convert_service_request: false,
        create_rental_dispatch: false,
        view_tracking: false,
        forward_fuel: false,
        approve_fuel: false,
        verify_fuel: false,
        decide_approval: false,
        update_asset_status: false,
        safety_lockdown_asset: false,
        inspect_asset: false,
        maintain_asset: false,
        request_gpt_assistance: false,
        decide_gpt_recommendation: false,
        retry_gpt_recommendation: false,
        export_reports: false,
        attachment_policy: {
            owner_type: 'job_report',
            max_bytes: 10 * 1024 * 1024,
            max_count: 5,
            accepted_mime_types: ['application/pdf', 'image/jpeg', 'image/png'],
        },
        view_asset_reports: false,
        manage_notifications: false,
        view_archive: false,
        restore_dispatch: false,
        view_sos: false,
        respond_sos: false,
    };

    function makePersonnelUser(
        downloadUrl: string,
        mimeType: string,
    ): WorkspaceUserViewModel {
        return {
            id: 101,
            name: 'Juan Dela Cruz',
            email: 'juan@example.com',
            role: 'operator',
            role_label: 'Operator',
            is_active: true,
            credentials: [
                {
                    id: 10,
                    kind: 'driver_license',
                    credential_type: 'Driver License',
                    credential_number: 'N01-12-345678',
                    issuing_authority: 'LTO',
                    issued_at: '2025-01-15',
                    expires_at: '2028-01-15',
                    notes: null,
                    status: 'active',
                    validity_status: 'valid',
                    attachment: {
                        id: 501,
                        original_filename: mimeType.startsWith('image/')
                            ? 'license.png'
                            : 'license.pdf',
                        mime_type: mimeType,
                        size_bytes: 2048,
                        download_url: downloadUrl,
                    },
                },
            ],
        };
    }

    it.each([
        'https://evil.example/evil.pdf',
        '/account',
        '/operations/attachments/901/download?temporary_url=1',
        '/storage/../secret.pdf',
        'javascript:alert(1)',
    ])(
        'blocks unsafe URL (%s) in FleetDocumentsSection preview iframe and download links',
        (unsafeUrl) => {
            render(
                <FleetDocumentsSection
                    asset={makeAsset(unsafeUrl)}
                    canManage={false}
                />,
            );

            // Unsafe row download link is omitted
            expect(
                screen.queryByRole('link', { name: /download/i }),
            ).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: /preview/i }));

            const dialog = screen.getByRole('dialog');
            expect(dialog.querySelector('iframe')).toBeNull();
            expect(within(dialog).getByRole('alert')).toHaveTextContent(
                /not from a verified same-origin source/i,
            );
            expect(
                within(dialog).queryByRole('link', { name: /download file/i }),
            ).not.toBeInTheDocument();
        },
    );

    it('renders verified FleetDocumentsSection preview iframe with no-referrer policy', () => {
        render(
            <FleetDocumentsSection
                asset={makeAsset('/operations/attachments/901/download')}
                canManage={false}
            />,
        );

        expect(screen.getByRole('link', { name: /download/i })).toHaveAttribute(
            'href',
            '/operations/attachments/901/download',
        );

        fireEvent.click(screen.getByRole('button', { name: /preview/i }));

        const dialog = screen.getByRole('dialog');
        const iframe = dialog.querySelector('iframe');
        expect(iframe).not.toBeNull();
        expect(iframe).toHaveAttribute(
            'src',
            '/operations/attachments/901/download?inline=1',
        );
        expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');
    });

    it.each([
        'https://evil.example/slip.pdf',
        '/account',
        '/operations/attachments/501/download?temporary_url=1',
        '/storage/../secret.pdf',
    ])(
        'blocks unsafe PDF URL (%s) in FuelLogRecord ReceiptViewer iframe',
        (unsafeUrl) => {
            render(
                <FuelLogRecord
                    log={makeFuelLog(unsafeUrl)}
                    reference="FUEL-REQ-501"
                    canReviewReceipt={false}
                    reviewPending={false}
                    busy={false}
                />,
            );

            fireEvent.click(
                screen.getByRole('button', { name: 'View receipt' }),
            );

            const dialog = screen.getByRole('dialog', {
                name: 'Receipt for FUEL-REQ-501',
            });
            expect(dialog.querySelector('iframe')).toBeNull();
            expect(within(dialog).getByRole('alert')).toHaveTextContent(
                /not from a verified same-origin source/i,
            );
            expect(
                within(dialog).queryByRole('link', { name: /open full size/i }),
            ).not.toBeInTheDocument();
        },
    );

    it('renders verified FuelLogRecord PDF iframe with no-referrer policy and preserves external HTTPS image previews', () => {
        const { unmount } = render(
            <FuelLogRecord
                log={makeFuelLog('/operations/attachments/55/download')}
                reference="FUEL-REQ-501"
                canReviewReceipt={false}
                reviewPending={false}
                busy={false}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'View receipt' }));

        const pdfDialog = screen.getByRole('dialog', {
            name: 'Receipt for FUEL-REQ-501',
        });
        const iframe = pdfDialog.querySelector('iframe');
        expect(iframe).not.toBeNull();
        expect(iframe).toHaveAttribute(
            'src',
            '/operations/attachments/55/download?inline=1',
        );
        expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');

        unmount();

        render(
            <FuelLogRecord
                log={makeFuelLog(
                    'https://cdn.example.com/rec-1001.jpg',
                    'image/jpeg',
                    'receipts/rec-1001.jpg',
                )}
                reference="FUEL-REQ-502"
                canReviewReceipt={false}
                reviewPending={false}
                busy={false}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'View receipt' }));

        const imageDialog = screen.getByRole('dialog', {
            name: 'Receipt for FUEL-REQ-502',
        });
        const image = within(imageDialog).getByRole('img', {
            name: 'Receipt for FUEL-REQ-502',
        });
        expect(image).toHaveAttribute(
            'src',
            'https://cdn.example.com/rec-1001.jpg',
        );
        expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
        expect(
            within(imageDialog).getByRole('link', { name: /open full size/i }),
        ).toHaveAttribute('href', 'https://cdn.example.com/rec-1001.jpg');
    });

    it.each([
        'https://evil.example/license.pdf',
        '/account',
        '/operations/attachments/501/download?temporary_url=1',
        'javascript:alert(1)',
    ])(
        'blocks unsafe attachment URL (%s) in PersonnelWorkspaceSection table and preview modals',
        async (unsafeUrl) => {
            const users = [makePersonnelUser(unsafeUrl, 'image/png')];
            stubRosterFetch(users);
            const { unmount } = render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={baseCapabilities}
                />,
            );
            await rosterLoaded();

            expect(
                screen.queryByTestId('download-credential-10'),
            ).not.toBeInTheDocument();
            expect(
                screen.getByTestId('download-credential-blocked-10'),
            ).toHaveTextContent('Download unavailable');

            fireEvent.click(screen.getByTestId('preview-credential-10'));
            const imageDialog = screen.getByRole('dialog');
            expect(imageDialog.querySelector('img')).toBeNull();
            expect(within(imageDialog).getByRole('alert')).toHaveTextContent(
                /not from a verified same-origin source/i,
            );

            unmount();

            const pdfUsers = [makePersonnelUser(unsafeUrl, 'application/pdf')];
            stubRosterFetch(pdfUsers);
            render(
                <PersonnelWorkspaceSection
                    users={pdfUsers}
                    capabilities={baseCapabilities}
                />,
            );
            await rosterLoaded();

            fireEvent.click(screen.getByTestId('preview-credential-10'));
            const pdfDialog = screen.getByRole('dialog');
            expect(
                within(pdfDialog).queryByRole('link', {
                    name: /download pdf document/i,
                }),
            ).not.toBeInTheDocument();
            expect(within(pdfDialog).getByRole('alert')).toHaveTextContent(
                /not from a verified same-origin source/i,
            );
        },
    );

    it('renders verified attachment URLs in PersonnelWorkspaceSection table and preview modals', async () => {
        const users = [
            makePersonnelUser(
                '/operations/attachments/501/download',
                'application/pdf',
            ),
        ];
        stubRosterFetch(users);
        render(
            <PersonnelWorkspaceSection
                users={users}
                capabilities={baseCapabilities}
            />,
        );
        await rosterLoaded();

        expect(screen.getByTestId('download-credential-10')).toHaveAttribute(
            'href',
            '/operations/attachments/501/download',
        );

        fireEvent.click(screen.getByTestId('preview-credential-10'));
        const dialog = screen.getByRole('dialog');
        expect(
            within(dialog).getByRole('link', {
                name: /download pdf document/i,
            }),
        ).toHaveAttribute('href', '/operations/attachments/501/download');
    });
});
