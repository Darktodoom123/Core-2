/**
 * Remembers the server's ETag for the exact job list it came with.
 *
 * The ETag is bound to that array object, not to "the current jobs". The app
 * replaces the list on a push refresh, a local change or a sign-out; a new
 * array then has no ETag, so the next fetch asks for the full list instead of
 * trusting a "not modified" that describes a list the app no longer shows.
 */
export class JobsEtagTracker {
    private readonly etags = new WeakMap<object, string>();

    public remember(jobs: object, etag: string | null): void {
        if (etag) {
            this.etags.set(jobs, etag);
        }
    }

    public etagFor(jobs: object): string | null {
        return this.etags.get(jobs) ?? null;
    }
}
