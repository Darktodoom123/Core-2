/*
 * The request decided on this screen. Kept outside the surface because a
 * decision reloads the section, which mounts a new one.
 */
const JUST_MS = 60_000;

let decided: { id: number; owner: string; at: number } | null = null;

export function rememberDecided(id: number, owner: string): void {
    decided = { id, owner, at: Date.now() };
}

export function forgetDecided(): void {
    decided = null;
}

/** Whether this person decided this request within the last minute. */
export function wasJustDecided(id: number, owner: string): boolean {
    return (
        decided !== null &&
        decided.id === id &&
        decided.owner === owner &&
        Date.now() - decided.at < JUST_MS
    );
}
