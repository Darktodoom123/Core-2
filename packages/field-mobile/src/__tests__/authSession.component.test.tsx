import { act, cleanup, render } from '@testing-library/react-native/pure';
import React from 'react';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import type { AuthContextType } from '../auth/AuthContext';
import { SecureTokenStorage } from '../auth/tokenStorage';
import type { SecureStoreProvider } from '../auth/tokenStorage';
import { WalletService } from '../services/walletService';

const KEY = 'core2_field_bearer_token';
const operator = {
    id: 11,
    name: 'Jane Operator',
    username: 'operator',
    email: 'operator@example.test',
    role: 'crane_operator',
    is_active: true,
};
const offlineSession = () =>
    JSON.stringify({
        user: operator,
        verifiedAt: Date.now() - 1_000,
        allowanceHours: 24,
        lastObservedTime: Date.now() - 1_000,
    });

class FakeSecureStore implements SecureStoreProvider {
    public failDelete = new Set<string>();
    public failSet = new Set<string>();

    public constructor(public items: Record<string, string> = {}) {}

    public async getItemAsync(key: string) {
        return this.items[key] ?? null;
    }

    public async setItemAsync(key: string, value: string) {
        if (this.failSet.has(key)) {
            throw new Error('Keystore unavailable.');
        }

        this.items = { ...this.items, [key]: value };
    }

    public async deleteItemAsync(key: string) {
        if (this.failDelete.has(key)) {
            throw new Error('Keystore unavailable.');
        }

        this.items = Object.fromEntries(
            Object.entries(this.items).filter(([name]) => name !== key),
        );
    }
}

type Reply = { status?: number; body?: unknown } | 'offline';

function api(replies: Record<string, Reply[]>) {
    const calls: Array<{
        path: string;
        headers: Record<string, string>;
        body: Record<string, unknown>;
    }> = [];
    const fetchFn = jest.fn(async (input: RequestInfo | URL, init) => {
        const path = input.toString().replace(/^.*\/api\/v1\//, '');
        calls.push({
            path,
            headers: (init?.headers ?? {}) as Record<string, string>,
            body: init?.body ? JSON.parse(String(init.body)) : {},
        });
        const reply = replies[path]?.shift() ?? { body: {} };

        if (reply === 'offline') {
            throw new TypeError('Network request failed');
        }

        const status = reply.status ?? 200;

        return {
            ok: status < 300,
            status,
            text: async () => JSON.stringify(reply.body ?? {}),
        } as Response;
    });

    return { calls, fetchFn: fetchFn as unknown as typeof fetch };
}

async function mount(store: FakeSecureStore, fetchFn: typeof fetch) {
    const auth: { current: AuthContextType | null } = { current: null };
    const Probe = () => {
        const value = useAuth();

        React.useEffect(() => {
            auth.current = value;
        });

        return null;
    };
    await render(
        <AuthProvider
            baseUrl="https://field.example.test"
            fetchFn={fetchFn}
            tokenStorage={new SecureTokenStorage(KEY, store)}
        >
            <Probe />
        </AuthProvider>,
    );
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
    });

    return auth as { current: AuthContextType };
}

describe('a refused account has no way back in', () => {
    afterEach(async () => {
        await cleanup();
        jest.restoreAllMocks();
    });

    it.each([
        [
            'the profile says inactive',
            { body: { data: { ...operator, is_active: false } } },
        ],
        [
            'the server answers 403',
            { status: 403, body: { message: 'This account is suspended.' } },
        ],
    ])('stays out when %s and storage fails', async (_name, reply) => {
        const store = new FakeSecureStore({
            [KEY]: 'tok',
            [`${KEY}_offline_session`]: offlineSession(),
        });
        store.failDelete.add(KEY);
        const { fetchFn } = api({ 'auth/me': [reply, 'offline'] });

        const auth = await mount(store, fetchFn);

        expect(auth.current.status).toBe('suspended');
        expect(auth.current.user).toBeNull();
        // The offline pass goes even though deleting the token failed.
        expect(store.items[`${KEY}_offline_session`]).toBeUndefined();

        await act(async () => {
            await auth.current.bootstrap();
        });
        expect(auth.current.status).toBe('unauthenticated');
    });

    it('drops the kept session and documents when sign-in finds the suspension', async () => {
        const clearWallet = jest
            .spyOn(WalletService, 'clearWalletCache')
            .mockResolvedValue(undefined);
        const store = new FakeSecureStore({
            [KEY]: 'tok',
            [`${KEY}_offline_session`]: offlineSession(),
        });
        const { fetchFn } = api({
            'auth/me': [{ status: 426, body: { message: 'Update the app.' } }],
            'auth/login': [
                {
                    status: 403,
                    body: { message: 'This account is suspended.' },
                },
            ],
        });
        const auth = await mount(store, fetchFn);
        expect(store.items[KEY]).toBe('tok');

        await act(async () => {
            await auth.current.login('operator', 'password');
        });

        expect(auth.current.status).toBe('suspended');
        expect(store.items).toEqual({});
        expect(clearWallet).toHaveBeenCalledWith(operator.id);
    });

    it('keeps the session of someone else when a suspended person tries to sign in', async () => {
        const clearWallet = jest
            .spyOn(WalletService, 'clearWalletCache')
            .mockClear()
            .mockResolvedValue(undefined);
        const store = new FakeSecureStore({
            [KEY]: 'tok',
            [`${KEY}_offline_session`]: offlineSession(),
        });
        const { fetchFn } = api({
            'auth/me': [{ status: 426, body: { message: 'Update the app.' } }],
            'auth/login': [
                {
                    status: 403,
                    body: { message: 'This account is suspended.' },
                },
            ],
        });
        const auth = await mount(store, fetchFn);

        await act(async () => {
            await auth.current.login('someone.else', 'password');
        });

        expect(auth.current.status).toBe('suspended');
        expect(store.items[KEY]).toBe('tok');
        expect(clearWallet).not.toHaveBeenCalled();
    });

    it('signs in online even when the offline pass cannot be cached', async () => {
        const store = new FakeSecureStore({ [KEY]: 'tok' });
        store.failSet.add(`${KEY}_offline_session`);
        const { fetchFn } = api({ 'auth/me': [{ body: { data: operator } }] });

        const auth = await mount(store, fetchFn);

        expect(auth.current.status).toBe('authenticated');
        expect(auth.current.isOffline).toBe(false);
    });
});

describe('forget this device', () => {
    afterEach(cleanup);

    it('reaches the server on the retry when the first sign-out fails', async () => {
        const store = new FakeSecureStore({
            [KEY]: 'tok',
            [`${KEY}_device_trust`]: 'trust-1',
        });
        const { calls, fetchFn } = api({
            'auth/me': [{ body: { data: operator } }],
            'auth/logout': ['offline', { body: { message: 'ok' } }],
        });
        const auth = await mount(store, fetchFn);

        await act(async () => {
            await auth.current.logout({ forgetDevice: true });
        });
        expect(auth.current.hasPendingRevocation).toBe(true);
        expect(store.items[`${KEY}_device_trust`]).toBeUndefined();

        await act(async () => {
            await auth.current.bootstrap();
        });

        const retry = calls.filter((call) => call.path === 'auth/logout')[1];
        expect(retry.headers['X-Forget-Device']).toBe('true');
        expect(retry.body.device_trust_token).toBe('trust-1');
        expect(store.items).toEqual({});
    });

    it('is not sent by an ordinary sign-out', async () => {
        const store = new FakeSecureStore({
            [KEY]: 'tok',
            [`${KEY}_device_trust`]: 'trust-1',
        });
        const { calls, fetchFn } = api({
            'auth/me': [{ body: { data: operator } }],
        });
        const auth = await mount(store, fetchFn);

        await act(async () => {
            await auth.current.logout();
        });

        const sent = calls.find((call) => call.path === 'auth/logout');
        expect(sent?.headers['X-Forget-Device']).toBeUndefined();
        expect(store.items[`${KEY}_device_trust`]).toBe('trust-1');
    });
});

describe('a role this app does not serve', () => {
    afterEach(cleanup);

    it('gets its token revoked and a reason, even when storage fails', async () => {
        const store = new FakeSecureStore();
        store.failSet.add(`${KEY}_pending_revocation`);
        const { calls, fetchFn } = api({
            'auth/login': [
                {
                    body: {
                        data: {
                            requires_verification: true,
                            challenge_id: 'c-1',
                            expires_in_seconds: 300,
                            cooldown_seconds: 30,
                        },
                    },
                },
            ],
            'auth/challenge/verify': [
                {
                    body: {
                        data: {
                            token: 'issued',
                            user: { ...operator, role: 'operations_manager' },
                        },
                    },
                },
            ],
        });
        const auth = await mount(store, fetchFn);
        await act(async () => {
            await auth.current.login('manager', 'password');
        });
        expect(auth.current.isChallenging).toBe(true);

        await act(async () => {
            await auth.current.verifyChallenge('123456');
        });

        expect(auth.current.isChallenging).toBe(false);
        expect(auth.current.error).toMatch(/role cannot use/);
        expect(
            calls.find((call) => call.path === 'auth/logout')?.headers
                .Authorization,
        ).toBe('Bearer issued');
    });
});
