import { PersonnelProfileModal } from '@/components/workspace/personnel/personnel-profile-modal';
import { CredentialEditModal } from './personnel-workspace/credential-edit-modal';
import { CredentialPreviewDialogs } from './personnel-workspace/credential-preview-dialogs';
import { CredentialReplaceModal } from './personnel-workspace/credential-replace-modal';
import { CredentialRosterCard } from './personnel-workspace/credential-roster-card';
import { CredentialUploadModal } from './personnel-workspace/credential-upload-modal';
import type { PersonnelWorkspaceSectionProps } from './personnel-workspace/personnel-credential-types';
import { PersonnelOverview } from './personnel-workspace/personnel-overview';
import { usePersonnelWorkspace } from './personnel-workspace/use-personnel-workspace';

export type { PersonnelWorkspaceSectionProps } from './personnel-workspace/personnel-credential-types';

export function PersonnelWorkspaceSection(
    props: PersonnelWorkspaceSectionProps,
) {
    const state = usePersonnelWorkspace(props);
    const { embedded, modalTrigger, profileTarget, setProfileTarget } = state;

    return (
        <div className={embedded ? 'space-y-4' : 'space-y-4 p-4 md:p-6'}>
            {!embedded && (
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-xl font-bold tracking-tight text-ink">
                            Personnel Registry &amp; Compliance Credentials
                        </h2>
                        <p className="text-sm text-ink-soft">
                            Maintain driver licenses, heavy equipment operator
                            certifications, and regulatory qualification
                            documents.
                        </p>
                    </div>
                </div>
            )}

            <PersonnelOverview state={state} />

            <CredentialRosterCard state={state} />

            <CredentialUploadModal state={state} />

            {profileTarget && (
                <PersonnelProfileModal
                    user={profileTarget}
                    returnFocusTo={modalTrigger}
                    onClose={() => setProfileTarget(null)}
                />
            )}

            <CredentialEditModal state={state} />

            <CredentialReplaceModal state={state} />

            <CredentialPreviewDialogs state={state} />
        </div>
    );
}
