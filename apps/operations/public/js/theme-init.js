(() => {
    const themeKey = 'core2-theme-preference';
    const root = document.documentElement;
    let preference = 'light';

    try {
        const stored = window.localStorage.getItem(themeKey);

        if (stored === 'light' || stored === 'dark' || stored === 'system') {
            preference = stored;
        }
    } catch {
        // Fall back to light mode when browser storage is unavailable.
    }

    const resolved =
        preference === 'system'
            ? typeof window.matchMedia === 'function' &&
              window.matchMedia('(prefers-color-scheme: dark)').matches
                ? 'dark'
                : 'light'
            : preference;

    root.classList.toggle('dark', resolved === 'dark');
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-preference', preference);
})();
