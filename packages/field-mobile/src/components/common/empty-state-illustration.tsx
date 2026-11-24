import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import emptyBayDark from '../../../assets/illustrations/empty-bay-dark.png';
import emptyBayLight from '../../../assets/illustrations/empty-bay-light.png';
import emptyDispatchDark from '../../../assets/illustrations/empty-dispatch-dark.png';
import emptyDispatchLight from '../../../assets/illustrations/empty-dispatch-light.png';
import emptyFuelDark from '../../../assets/illustrations/empty-fuel-dark.png';
import emptyFuelLight from '../../../assets/illustrations/empty-fuel-light.png';
import syncedOutboxDark from '../../../assets/illustrations/synced-outbox-dark.png';
import syncedOutboxLight from '../../../assets/illustrations/synced-outbox-light.png';
import { useTheme } from '../../theme';

export type EmptyIllustrationVariant =
    'empty-bay' | 'empty-dispatch' | 'synced-outbox' | 'empty-fuel';

const SOURCES: Record<
    EmptyIllustrationVariant,
    { light: ImageSourcePropType; dark: ImageSourcePropType }
> = {
    'empty-bay': { light: emptyBayLight, dark: emptyBayDark },
    'empty-dispatch': { light: emptyDispatchLight, dark: emptyDispatchDark },
    'synced-outbox': { light: syncedOutboxLight, dark: syncedOutboxDark },
    'empty-fuel': { light: emptyFuelLight, dark: emptyFuelDark },
};

export interface EmptyStateIllustrationProps {
    variant: EmptyIllustrationVariant;
    width?: number;
    height?: number;
    testID?: string;
}

/**
 * Seamless 30-degree isometric architectural empty-state illustration.
 * Sits directly on the card or canvas surface with no container box.
 */
export const EmptyStateIllustration: React.FC<EmptyStateIllustrationProps> = ({
    variant,
    width = 160,
    height = 106,
    testID,
}) => {
    const { isDarkHud } = useTheme();
    const pair = SOURCES[variant];

    return (
        <View
            accessible={false}
            style={styles.wrap}
            testID={testID ?? `illustration-${variant}`}
        >
            <Image
                accessible={false}
                importantForAccessibility="no-hide-descendants"
                resizeMode="contain"
                source={isDarkHud ? pair.dark : pair.light}
                style={{ width, height }}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    wrap: {
        alignItems: 'center',
        justifyContent: 'center',
    },
});
