import React from 'react';
import { View } from 'react-native';
import { DvirAssetSelector } from './dvir/dvir-asset-selector';
import { DvirFooterAction } from './dvir/dvir-footer-action';
import { DvirNoticeBanner } from './dvir/dvir-notice-banner';
import { DvirScreenContent } from './dvir/dvir-screen-content';
import { DvirScreenHeader } from './dvir/dvir-screen-header';
import { DvirScreenSheets } from './dvir/dvir-screen-sheets';
import type { DvirScreenProps } from './dvir/dvir-screen-types';
import { useDvirScreen } from './dvir/use-dvir-screen';

export type { DvirScreenProps } from './dvir/dvir-screen-types';

export const DvirScreen: React.FC<DvirScreenProps> = (props) => {
    const screen = useDvirScreen(props);
    const {
        assetAssignments,
        onSelectAsset,
        returnLabel,
        styles,
        setUncontrolledAssetId,
        setUserSelectedAssetId,
        activeSelectedAssetId,
        isUnassigned,
        hasUnselectedMultiAsset,
        mode,
        isSaved,
        setIsSaved,
        isSaving,
        isSent,
        isRejected,
        syncError,
        missing,
        handleNextOrSubmit,
    } = screen;

    return (
        <View style={styles.screenRoot} testID="dvir-screen">
            <DvirScreenHeader screen={screen} />

            {/* Explicit Multi-Asset Selector Bar */}
            {assetAssignments && assetAssignments.length > 1 ? (
                <DvirAssetSelector
                    activeSelectedAssetId={activeSelectedAssetId}
                    assetAssignments={assetAssignments}
                    disabled={isSaving}
                    onSelectAsset={onSelectAsset}
                    setIsSaved={setIsSaved}
                    setUncontrolledAssetId={setUncontrolledAssetId}
                    setUserSelectedAssetId={setUserSelectedAssetId}
                />
            ) : null}
            {/* Prompt banner when multiple assets assigned but none explicitly selected */}
            {hasUnselectedMultiAsset ? (
                <DvirNoticeBanner
                    message="Multiple assets assigned. Select an asset above before completing inspection."
                    testID="dvir-no-asset-selected-banner"
                />
            ) : null}

            {/* Prompt banner when unassigned */}
            {isUnassigned ? (
                <DvirNoticeBanner
                    message="No operational equipment assigned to this shift or dispatch."
                    testID="dvir-unassigned-banner"
                />
            ) : null}

            <DvirScreenContent screen={screen} />

            {/* Bottom Sticky Action Button matching screenshot */}
            {mode !== 'history' ? (
                <DvirFooterAction
                    handleNextOrSubmit={handleNextOrSubmit}
                    hasUnselectedMultiAsset={hasUnselectedMultiAsset}
                    isSaved={isSaved}
                    isUnassigned={isUnassigned}
                    savedNote={
                        isSaved && isRejected
                            ? 'The server has not confirmed this inspection. Open the sync status on Home to see what to do.'
                            : isSaved && !isSent
                              ? mode === 'pre_trip'
                                  ? 'Saved on this phone — sends when online. Home shows Pre-trip due until the server has it.'
                                  : 'Saved on this phone — sends when online.'
                              : null
                    }
                    needsAttention={isRejected}
                    isSaving={isSaving}
                    saveError={syncError}
                    missing={missing}
                    returnLabel={returnLabel}
                />
            ) : null}
            <DvirScreenSheets screen={screen} />
        </View>
    );
};
