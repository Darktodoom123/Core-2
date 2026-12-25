import type { PersonnelWorkspaceSectionProps } from './personnel-credential-types';

// The page props as the hook body sees them: renamed bindings, defaults applied.
export interface PersonnelWorkspaceInputs {
    users: PersonnelWorkspaceSectionProps['users'];
    capabilities: PersonnelWorkspaceSectionProps['capabilities'];
    embedded: Exclude<PersonnelWorkspaceSectionProps['embedded'], undefined>;
}
