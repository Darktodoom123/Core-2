import {
    fireEvent,
    render,
    screen,
    within,
    waitFor,
} from '@testing-library/react';
import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FleetDocumentsSection } from '@/components/workspace/fleet/fleet-documents-section';
import { PersonnelWorkspaceSection } from '@/components/workspace/personnel/personnel-workspace-section';
import type {
    AssetViewModel,
    PersonnelCredentialViewModel,
    WorkspaceCapabilities,
    WorkspaceUserViewModel,
} from '@/types/workspace';
import { rosterLoaded, stubRosterFetch } from '../support/roster-fetch';

const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockRouterDelete = vi.fn();

vi.mock('@inertiajs/react', () => {
    return {
        router: {
            delete: (url: string, options?: any) => {
                mockRouterDelete(url, options);
                options?.onSuccess?.();
            },
        },
        useForm: (initialValues: any) => {
            const [data, setDataState] = useState(initialValues);
            const [errors, setErrors] = useState<Record<string, string>>({});
            const [processing, setProcessing] = useState(false);

            return {
                data,
                setData: (keyOrFn: any, val?: any) => {
                    if (typeof keyOrFn === 'function') {
                        setDataState(keyOrFn);
                    } else if (typeof keyOrFn === 'string') {
                        setDataState((prev: any) => ({
                            ...prev,
                            [keyOrFn]: val,
                        }));
                    } else {
                        setDataState(keyOrFn);
                    }
                },
                post: (url: string, options?: any) => {
                    mockPost(url, { data, options });
                    options?.onSuccess?.();
                },
                patch: (url: string, options?: any) => {
                    mockPatch(url, { data, options });
                    options?.onSuccess?.();
                },
                errors,
                setErrors,
                processing,
                setProcessing,
                reset: vi.fn(),
                clearErrors: vi.fn(),
                setError: (key: string, message: string) => {
                    setErrors((prev) => ({ ...prev, [key]: message }));
                },
                transform: (cb: any) => cb,
            };
        },
    };
});

const defaultCapabilities: WorkspaceCapabilities = {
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

const sampleCredential: PersonnelCredentialViewModel = {
    id: 10,
    kind: 'driver_license',
    credential_type: 'Driver License (LTO Professional)',
    credential_number: 'N01-12-345678',
    issuing_authority: 'LTO',
    issued_at: '2025-01-15',
    expires_at: '2028-01-15',
    notes: 'Restriction codes 1, 2, 3',
    status: 'active',
    attachment: {
        id: 501,
        original_filename: 'license_scan.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1048576,
        download_url: '/operations/attachments/501/download',
    },
};

const sampleUser: WorkspaceUserViewModel = {
    id: 101,
    name: 'Juan Dela Cruz',
    email: 'juan@example.com',
    role: 'operator',
    role_label: 'Operator',
    is_active: true,
    credentials: [sampleCredential],
};

const sampleAsset: AssetViewModel = {
    id: 201,
    code: 'ALB-CRN-050',
    name: 'Liebherr LTM 1050',
    kind: 'crane',
    subtype: 'mobile_crane',
    registration_number: null,
    manufacturer: 'Liebherr',
    model: 'LTM 1050',
    rated_capacity: 50,
    capacity_unit: 'tonnes',
    meter_type: 'hours',
    meter_value: 0,
    location: 'Alibaton yard',
    status: {
        value: 'available',
        label: 'Available',
    },
    specifications: {},
    blocking_work_orders_count: 0,
    is_dispatchable: true,
    inspections: [],
    maintenance_work_orders: [],
    documents: [
        {
            id: 301,
            category: 'road_permits',
            category_label: 'Road permits',
            title: 'DPWH Special Heavy Transit Permit',
            document_number: 'DPWH-2026-001',
            issuing_authority: 'DPWH',
            issued_at: '2026-01-01',
            expires_at: null,
            status: 'active',
            validity_status: 'no_expiration',
            is_expired: false,
            expires_soon: false,
            notes: 'Daytime travel prohibited on major highways',
            attachment: {
                id: 601,
                original_filename: 'transit_permit.pdf',
                mime_type: 'application/pdf',
                size_bytes: 2048576,
                download_url: '/operations/attachments/601/download',
            },
        },
    ],
};

describe('Compliance Document Management & RBAC Gating', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('PersonnelWorkspaceSection', () => {
        it('names the status filter when a search finds nothing under it', async () => {
            stubRosterFetch([sampleUser]);
            render(
                <PersonnelWorkspaceSection
                    users={[sampleUser]}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            fireEvent.click(
                screen.getByRole('button', { name: /Expiring soon/i }),
            );
            fireEvent.change(
                screen.getByPlaceholderText('Search personnel...'),
                { target: { value: 'nobody' } },
            );

            expect(
                await screen.findByText('No match under Expiring soon'),
            ).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
            // Until the new answer is in, nothing is claimed about everyone.
            expect(
                screen.queryByText('No matching personnel or credentials'),
            ).not.toBeInTheDocument();
            expect(
                screen.getByText('Loading credentials…'),
            ).toBeInTheDocument();
            await waitFor(() =>
                expect(
                    screen.getByRole('button', { name: /^All/ }),
                ).toHaveAttribute('aria-pressed', 'true'),
            );
            expect(
                screen.getByPlaceholderText('Search personnel...'),
            ).toHaveValue('nobody');
        });

        it('shows leave status and lets an administrator change availability', async () => {
            const users: WorkspaceUserViewModel[] = [
                {
                    ...sampleUser,
                    profile: {
                        employee_number: 'EMP-7',
                        availability_status: 'on_leave',
                        emergency_contact_name: null,
                        emergency_contact_phone: null,
                    },
                },
            ];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            expect(screen.getAllByText('On leave').length).toBeGreaterThan(0);

            fireEvent.click(
                screen.getAllByRole('button', {
                    name: 'Edit personnel profile for Juan Dela Cruz',
                })[0],
            );
            const dialog = screen.getByRole('dialog', {
                name: /edit personnel profile/i,
            });
            expect(
                within(dialog).getByRole('radio', { name: 'On leave' }),
            ).toBeChecked();

            fireEvent.click(
                within(dialog).getByRole('radio', { name: 'Available' }),
            );
            fireEvent.click(
                within(dialog).getByRole('button', { name: 'Save profile' }),
            );

            expect(mockPatch).toHaveBeenCalledWith(
                '/operations/users/101/personnel-profile',
                expect.objectContaining({
                    data: expect.objectContaining({
                        availability_status: 'available',
                        employee_number: 'EMP-7',
                    }),
                }),
            );
        });

        it('hides the profile editor from users who cannot manage personnel', async () => {
            const users: WorkspaceUserViewModel[] = [sampleUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={defaultCapabilities}
                />,
            );
            await rosterLoaded();

            expect(
                screen.queryByRole('button', {
                    name: /edit personnel profile/i,
                }),
            ).not.toBeInTheDocument();
        });
        it('restricts mutating management actions for view-only users', async () => {
            const users: WorkspaceUserViewModel[] = [sampleUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: false,
                    }}
                />,
            );
            await rosterLoaded();

            expect(
                screen.getAllByText('Juan Dela Cruz').length,
            ).toBeGreaterThan(0);
            expect(screen.getByText('N01-12-345678')).toBeInTheDocument();

            // Mutating management actions must NOT be present
            expect(
                screen.queryByText('Add Credential'),
            ).not.toBeInTheDocument();
            expect(screen.queryByText('Edit')).not.toBeInTheDocument();
            expect(screen.queryByText('Replace file')).not.toBeInTheDocument();
            expect(screen.queryByText('Delete')).not.toBeInTheDocument();

            // View-only preview button MUST be present
            expect(
                screen.getByTestId('preview-credential-10'),
            ).toBeInTheDocument();
        });

        it('allows credential management actions when user has manage_users capability', async () => {
            const users: WorkspaceUserViewModel[] = [sampleUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            // Mutating management actions MUST be visible
            expect(screen.getByText('Add Credential')).toBeInTheDocument();
            expect(screen.getByText('Edit')).toBeInTheDocument();
            expect(screen.getByText('Replace file')).toBeInTheDocument();
            const moreTrigger = screen.getByTestId(
                'more-credential-actions-10',
            );
            expect(moreTrigger).toBeInTheDocument();
            fireEvent.click(moreTrigger);
            expect(screen.getByText('Remove credential')).toBeInTheDocument();
        });

        it('opens Add Credential modal when clicking Add Credential button', async () => {
            const users: WorkspaceUserViewModel[] = [sampleUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            fireEvent.click(screen.getByText('Add Credential'));
            expect(
                screen.getByRole('dialog', {
                    name: 'Add Credential for Juan Dela Cruz',
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByLabelText('Credential Kind'),
            ).toBeInTheDocument();
            expect(
                screen.getByText(/Credential Type \/ Title/i),
            ).toBeInTheDocument();
        });

        it('groups expired/missing credentials first and filters by status and search', async () => {
            const secondUser: WorkspaceUserViewModel = {
                id: 102,
                name: 'Maria Santos',
                email: 'maria@example.com',
                role: 'operator',
                role_label: 'Operator',
                is_active: true,
                credentials: [],
            };
            const validSample: PersonnelCredentialViewModel = {
                ...sampleCredential,
                id: 10,
                validity_status: 'valid',
            };

            const users: WorkspaceUserViewModel[] = [
                { ...sampleUser, credentials: [validSample] },
                secondUser,
            ];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            const attentionGroup = screen.getByRole('region', {
                name: 'Needs attention (Expired or missing)',
            });
            const currentGroup = screen.getByRole('region', {
                name: 'Current & expiring soon',
            });

            expect(
                within(attentionGroup).getByText('Maria Santos'),
            ).toBeInTheDocument();
            expect(
                within(currentGroup).getByText('Juan Dela Cruz'),
            ).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', { name: /Needs attention/i }),
            );
            await waitFor(() =>
                expect(
                    screen.queryByText('Juan Dela Cruz'),
                ).not.toBeInTheDocument(),
            );
            expect(screen.getByText('Maria Santos')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: /^All/i }));
            fireEvent.change(
                screen.getByRole('textbox', { name: /search personnel/i }),
                {
                    target: { value: 'N01-12-345678' },
                },
            );

            await waitFor(() =>
                expect(
                    screen.queryByText('Maria Santos'),
                ).not.toBeInTheDocument(),
            );
            expect(screen.getByText('Juan Dela Cruz')).toBeInTheDocument();

            fireEvent.click(screen.getByTestId('edit-credential-10'));
            expect(
                screen.getByRole('dialog', {
                    name: 'Edit Credential Metadata',
                }),
            ).toBeInTheDocument();
        });

        it('summarizes personnel and credentials across the full directory', async () => {
            const reviewUser: WorkspaceUserViewModel = {
                id: 102,
                name: 'Maria Santos',
                email: 'maria@example.com',
                role: 'operator',
                role_label: 'Operator',
                is_active: true,
                credentials: [
                    { ...sampleCredential, id: 11, validity_status: 'expired' },
                    {
                        ...sampleCredential,
                        id: 12,
                        validity_status: 'expiring_soon',
                    },
                ],
            };

            const users: WorkspaceUserViewModel[] = [sampleUser, reviewUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={defaultCapabilities}
                />,
            );
            await rosterLoaded();

            expect(
                screen.getByTestId('personnel-overview-people'),
            ).toHaveTextContent('2');
            expect(
                screen.getByTestId('personnel-overview-credentials'),
            ).toHaveTextContent('3');
            expect(
                screen.getByTestId('personnel-overview-review'),
            ).toHaveTextContent(/1 expired\s*·\s*1 expiring soon/);
            expect(
                screen.getByRole('region', { name: 'Personnel overview' }),
            ).toHaveTextContent(/1 expired\s*·\s*1 expiring soon/);
        });

        it('keeps the first-credential action available in the compact empty state', async () => {
            const users: WorkspaceUserViewModel[] = [
                { ...sampleUser, credentials: [] },
            ];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            expect(
                screen.getByText('No credentials on file'),
            ).toBeInTheDocument();
            expect(
                screen.getByRole('button', {
                    name: 'Add compliance credential for Juan Dela Cruz',
                }),
            ).toBeInTheDocument();
        });

        it('filters the compliance matrix by personnel search query and opens row upload directly', async () => {
            const secondUser: WorkspaceUserViewModel = {
                id: 102,
                name: 'Maria Santos',
                email: 'maria@example.com',
                role: 'driver',
                role_label: 'Driver',
                is_active: true,
                credentials: [],
            };

            const users: WorkspaceUserViewModel[] = [sampleUser, secondUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            expect(screen.getByText('Juan Dela Cruz')).toBeInTheDocument();
            expect(screen.getByText('Maria Santos')).toBeInTheDocument();

            const searchInput = screen.getByPlaceholderText(
                'Search personnel...',
            );
            fireEvent.change(searchInput, { target: { value: 'Maria' } });

            await waitFor(() =>
                expect(
                    screen.queryByText('Juan Dela Cruz'),
                ).not.toBeInTheDocument(),
            );
            expect(screen.getByText('Maria Santos')).toBeInTheDocument();

            fireEvent.click(
                screen.getByRole('button', {
                    name: 'Add compliance credential for Maria Santos',
                }),
            );
            expect(
                screen.getByRole('dialog', {
                    name: 'Add Credential for Maria Santos',
                }),
            ).toBeInTheDocument();
        });

        it('displays the Core HR ownership note and removes credentials via Class B DestructiveDialog without window.confirm', async () => {
            const users: WorkspaceUserViewModel[] = [sampleUser];
            stubRosterFetch(users);
            render(
                <PersonnelWorkspaceSection
                    users={users}
                    capabilities={{
                        ...defaultCapabilities,
                        manage_users: true,
                    }}
                />,
            );
            await rosterLoaded();

            expect(
                screen.getByText(
                    'Core HR is meant to own these records. They are maintained in Core-2 for now.',
                ),
            ).toBeInTheDocument();

            fireEvent.click(screen.getByTestId('more-credential-actions-10'));
            fireEvent.click(screen.getByTestId('delete-credential-10'));

            const dialog = screen.getByRole('dialog', {
                name: 'Remove credential?',
            });
            expect(
                within(dialog).getByRole('button', { name: 'Keep credential' }),
            ).toHaveFocus();

            fireEvent.click(
                within(dialog).getByRole('button', {
                    name: 'Remove credential',
                }),
            );
            expect(mockRouterDelete).toHaveBeenCalledWith(
                '/operations/users/101/credentials/10',
                expect.objectContaining({ preserveScroll: true }),
            );
        });
    });

    describe('FleetDocumentsSection', () => {
        it('restricts mutating actions when canManage is false', () => {
            render(
                <FleetDocumentsSection asset={sampleAsset} canManage={false} />,
            );

            expect(
                screen.getByText('DPWH Special Heavy Transit Permit'),
            ).toBeInTheDocument();
            expect(screen.getByText('DPWH-2026-001')).toBeInTheDocument();

            // Missing expiration date is displayed as "No expiration date", not "Permanent"
            expect(
                screen.getAllByText('No expiration date').length,
            ).toBeGreaterThan(0);
            expect(screen.queryByText('Permanent')).not.toBeInTheDocument();

            // Mutating actions must NOT be present
            expect(screen.queryByText('Add Document')).not.toBeInTheDocument();
            expect(
                screen.queryByTitle('Edit Document Metadata'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByTitle('Replace Document File'),
            ).not.toBeInTheDocument();
            expect(
                screen.queryByTitle('Delete Document'),
            ).not.toBeInTheDocument();

            // Preview and download remain available for compliance inspection
            expect(screen.getByText('Preview')).toBeInTheDocument();
            expect(screen.getByText('Download')).toBeInTheDocument();
        });

        it('shows management actions when canManage is true', () => {
            render(
                <FleetDocumentsSection asset={sampleAsset} canManage={true} />,
            );

            expect(screen.getByText('Add Document')).toBeInTheDocument();
            expect(
                screen.getByTitle('Edit Document Metadata'),
            ).toBeInTheDocument();
            expect(
                screen.getByTitle('Replace Document File'),
            ).toBeInTheDocument();
            expect(screen.getByTitle('Delete Document')).toBeInTheDocument();
        });

        it('opens Add Document in a modal and submits the selected file', () => {
            render(
                <FleetDocumentsSection asset={sampleAsset} canManage={true} />,
            );

            fireEvent.click(
                screen.getByRole('button', { name: /add document/i }),
            );

            expect(
                screen.getByRole('dialog', {
                    name: /add compliance document/i,
                }),
            ).toBeInTheDocument();
            expect(
                screen.getByText('Upload Authorized Permit / Certificate'),
            ).toBeInTheDocument();

            const uploadButton = screen.getByRole('button', {
                name: /upload document/i,
            });
            expect(uploadButton).toBeDisabled();

            fireEvent.change(
                screen.getByLabelText(
                    /document attachment \(pdf or image, max 10mb\)/i,
                ),
                {
                    target: {
                        files: [
                            new File(['permit'], 'permit.pdf', {
                                type: 'application/pdf',
                            }),
                        ],
                    },
                },
            );

            expect(uploadButton).not.toBeDisabled();
            fireEvent.click(uploadButton);

            expect(mockPost).toHaveBeenCalledWith(
                '/operations/assets/201/documents',
                expect.objectContaining({
                    data: expect.objectContaining({
                        file: expect.any(File),
                    }),
                }),
            );
            expect(screen.getByText('Document uploaded.')).toBeInTheDocument();
        });

        it('makes the shared no-expiration state explicit in the upload form', () => {
            render(
                <FleetDocumentsSection asset={sampleAsset} canManage={true} />,
            );

            fireEvent.click(
                screen.getByRole('button', { name: /add document/i }),
            );

            const expiryInput = screen.getByLabelText('Expiry Date');
            const noExpiration = screen.getByRole('checkbox', {
                name: 'No expiration date',
            });

            expect(noExpiration).toBeChecked();
            expect(expiryInput).toBeDisabled();

            fireEvent.click(noExpiration);

            expect(noExpiration).not.toBeChecked();
            expect(expiryInput).not.toBeDisabled();
        });

        it('removes a document via Class B DestructiveDialog without window.confirm', () => {
            render(
                <FleetDocumentsSection asset={sampleAsset} canManage={true} />,
            );

            fireEvent.click(screen.getByTitle('Delete Document'));

            const dialog = screen.getByRole('dialog', {
                name: 'Remove document?',
            });
            expect(
                within(dialog).getByRole('button', { name: 'Keep document' }),
            ).toHaveFocus();

            fireEvent.click(
                within(dialog).getByRole('button', { name: 'Remove document' }),
            );

            expect(mockRouterDelete).toHaveBeenCalledWith(
                '/operations/assets/201/documents/301',
                expect.objectContaining({
                    preserveScroll: true,
                    preserveState: true,
                }),
            );
        });

        it('hides Replace file action on non-active documents', () => {
            render(
                <FleetDocumentsSection
                    asset={{
                        ...sampleAsset,
                        documents: [
                            {
                                ...sampleAsset.documents![0],
                                id: 302,
                                title: 'Superseded Permit',
                                status: 'superseded',
                                validity_status: 'superseded',
                            },
                        ],
                    }}
                    canManage={true}
                />,
            );

            expect(
                screen.queryByRole('button', {
                    name: 'Replace file for Superseded Permit',
                }),
            ).not.toBeInTheDocument();
        });
    });
});
