import React, { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/auth/AuthContext';
import type { TokenStorageProvider } from './src/auth/tokenStorage';
import { LaunchScreen } from './src/components/launch/launch-screen';
import type { NetworkMonitor } from './src/connectivity/networkMonitor';
import type { LastServerViewStores } from './src/hooks/useLastServerView';
import { AppNavigator } from './src/navigation/AppNavigator';
import type { OutboxRepository } from './src/storage/outboxRepository';
import type { PayloadHasher } from './src/storage/outboxRepository';

export interface AppProps {
    baseUrl?: string;
    tokenStorage?: TokenStorageProvider;
    fetchFn?: typeof fetch;
    networkMonitor?: NetworkMonitor;
    outboxHasher?: PayloadHasher;
    outboxRepository?: OutboxRepository;
    lastServerViewStores?: LastServerViewStores;
    /** The brand launch plays over the app while it starts. */
    showLaunch?: boolean;
}

import { ThemeProvider } from './src/theme';

export const App: React.FC<AppProps> = ({
    baseUrl,
    tokenStorage,
    fetchFn,
    networkMonitor,
    outboxHasher,
    outboxRepository,
    lastServerViewStores,
    showLaunch = true,
}) => {
    const [isLaunching, setIsLaunching] = useState(showLaunch);
    const handleLaunchDone = useCallback(() => setIsLaunching(false), []);

    return (
        <SafeAreaProvider>
            <ThemeProvider initialMode="light">
                <AuthProvider
                    baseUrl={baseUrl}
                    tokenStorage={tokenStorage}
                    fetchFn={fetchFn}
                >
                    <AppNavigator
                        lastServerViewStores={lastServerViewStores}
                        networkMonitor={networkMonitor}
                        outboxHasher={outboxHasher}
                        outboxRepository={outboxRepository}
                    />
                </AuthProvider>
                {isLaunching ? (
                    <LaunchScreen onDone={handleLaunchDone} />
                ) : null}
            </ThemeProvider>
        </SafeAreaProvider>
    );
};

export default App;
