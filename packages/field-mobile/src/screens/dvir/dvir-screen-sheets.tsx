import { PreTripDefectFallbackModal } from '../../components/index';
import { DefectSheet } from '../../components/inspection';
import { ReplacementRequestSheet } from '../../components/sheets/replacement-request/replacement-request-sheet';
import type { DvirScreenState } from './use-dvir-screen';

export function DvirScreenSheets({ screen }: { screen: DvirScreenState }) {
    const {
        onBack,
        onRequestReplacement,
        canRequestReplacement,
        onSwitchToStandby,
        localAssetCode,
        defectFallbackModalOpen,
        setDefectFallbackModalOpen,
        replacementOpen,
        setReplacementOpen,
        setReplacementRequested,
        selectedDefectIds,
        isDefectsModalOpen,
        setIsDefectsModalOpen,
        setChosenUnitType,
        designatedEquipment,
        handleApplyDefects,
    } = screen;

    return (
        <>
            {/* Defects Modal (Screenshot 3) */}
            <DefectSheet
                assetCode={localAssetCode}
                onApplyDefects={handleApplyDefects}
                onChooseUnitType={setChosenUnitType}
                onClose={() => setIsDefectsModalOpen(false)}
                selectedDefectIds={selectedDefectIds}
                unitType={designatedEquipment}
                visible={isDefectsModalOpen}
            />
            {/* Pre-Trip Safety Lockout Fallback Modal */}
            <PreTripDefectFallbackModal
                assetCode={localAssetCode}
                onClose={() => setDefectFallbackModalOpen(false)}
                onStandby={() => {
                    setDefectFallbackModalOpen(false);
                    onSwitchToStandby?.();
                    onBack?.();
                }}
                onRequestReplacement={() => {
                    setDefectFallbackModalOpen(false);
                    setReplacementOpen(true);
                }}
                visible={defectFallbackModalOpen}
            />
            <ReplacementRequestSheet
                assetCode={localAssetCode}
                canSend={canRequestReplacement}
                onClose={() => setReplacementOpen(false)}
                onSend={(note) => {
                    setReplacementRequested(true);
                    onRequestReplacement?.(note);
                }}
                visible={replacementOpen}
            />
        </>
    );
}
