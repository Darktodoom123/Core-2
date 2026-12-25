import type { PersonnelWorkspaceSectionProps } from './personnel-credential-types';
import { usePersonnelCredentialActions } from './use-personnel-credential-actions';
import { usePersonnelCredentialRendering } from './use-personnel-credential-rendering';
import { usePersonnelCredentialState } from './use-personnel-credential-state';

export function usePersonnelWorkspace({
    users,
    capabilities,
    embedded = false,
}: PersonnelWorkspaceSectionProps) {
    const props = {
        users,
        capabilities,
        embedded,
    };
    const personnelCredentialState = usePersonnelCredentialState(props);
    const personnelCredentialActions = usePersonnelCredentialActions({
        ...props,
        ...personnelCredentialState,
    });
    const personnelCredentialRendering = usePersonnelCredentialRendering({
        ...props,
        ...personnelCredentialState,
        ...personnelCredentialActions,
    });

    return {
        ...props,
        ...personnelCredentialState,
        ...personnelCredentialActions,
        ...personnelCredentialRendering,
    };
}

export type PersonnelWorkspaceState = ReturnType<typeof usePersonnelWorkspace>;
