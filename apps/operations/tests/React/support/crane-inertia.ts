import React from 'react';
import { vi } from 'vitest';

/** An Inertia stand-in that records what a form would send and lets a test refuse it. */
export const inertia = {
    post: vi.fn(),
    routerPost: vi.fn(),
    pageProps: {} as Record<string, unknown>,
};

export type PostOptions = {
    onStart?: () => void;
    onSuccess?: () => void;
    onError?: (errors: Record<string, string>) => void;
    onFinish?: () => void;
};

export function refuseWith(errors: Record<string, string>) {
    return (
        _url: string,
        _payload: unknown,
        options: PostOptions,
        setErrors: (errors: Record<string, string>) => void,
    ) => {
        inertia.pageProps.errors = errors;
        options.onStart?.();
        setErrors(errors);
        options.onError?.(errors);
        options.onFinish?.();
    };
}

export function inertiaMock() {
    return {
        usePage: () => ({
            props: {
                auth: { user: { id: 1 } },
                flash: null,
                errors: {},
                ...inertia.pageProps,
            },
            url: `${window.location.pathname}${window.location.hash}`,
        }),
        router: {
            reload: vi.fn(),
            post: inertia.routerPost,
            visit: vi.fn(),
            replace: vi.fn(),
            on: vi.fn(() => () => undefined),
        },
        Link: ({
            children,
            href,
            ...props
        }: {
            children: React.ReactNode;
            href?: string;
        }) => React.createElement('a', { href, ...props }, children),
        Head: () => null,
        useForm: (initial: Record<string, unknown> = {}) => {
            const [data, setState] = React.useState(initial);
            const [errors, setErrors] = React.useState<Record<string, string>>(
                {},
            );
            const shape = React.useRef(
                (current: Record<string, unknown>) => current,
            );
            const setData = React.useCallback(
                (key: unknown, value?: unknown) => {
                    setState((current) =>
                        typeof key === 'string'
                            ? { ...current, [key]: value }
                            : (key as Record<string, unknown>),
                    );
                },
                [],
            );

            return {
                data,
                setData,
                errors,
                processing: false,
                clearErrors: () => setErrors({}),
                transform: (callback: typeof shape.current) => {
                    shape.current = callback;
                },
                post: (url: string, options: PostOptions) =>
                    inertia.post(url, shape.current(data), options, setErrors),
            };
        },
    };
}
