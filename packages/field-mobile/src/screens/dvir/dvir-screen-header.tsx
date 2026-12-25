import { TileScreenHeader } from '../../components/layout/tile-screen-header';
import { DvirHistoryToggle } from './dvir-history-toggle';
import { dvirSubtitle } from './dvir-readings';
import type { DvirScreenState } from './use-dvir-screen';

export function DvirScreenHeader({ screen }: { screen: DvirScreenState }) {
    const {
        activeJobReference,
        onBack,
        localAssetCode,
        mode,
        setMode,
        setIsSaved,
        history,
        modeBeforeHistoryRef,
    } = screen;

    return (
        <>
            {/* Header: Unified Minimalist Header matching other tiles */}
            <TileScreenHeader
                backAccessibilityLabel="Back to dashboard"
                backTestID="dvir-back-button"
                onBack={onBack}
                rightElement={
                    <DvirHistoryToggle
                        historyCount={history.length}
                        isHistoryMode={mode === 'history'}
                        onToggle={() => {
                            if (mode === 'history') {
                                setMode(modeBeforeHistoryRef.current);
                            } else {
                                modeBeforeHistoryRef.current = mode;
                                setMode('history');
                            }

                            setIsSaved(false);
                        }}
                    />
                }
                context={dvirSubtitle(activeJobReference, localAssetCode)}
                title={
                    mode === 'history'
                        ? 'Inspection history'
                        : 'Vehicle inspection'
                }
            />
        </>
    );
}
