import { DigitalSignatureModal } from '../../components/signature/DigitalSignatureModal';
import { signaturePngDataUri } from '../../components/signature/signature-png';
import type { RentalHandoverScreenState } from './use-rental-handover-screen';

export function HandoverSignatureModal({
    state,
}: {
    state: RentalHandoverScreenState;
}) {
    const {
        setSigneeName,
        signatureModalVisible,
        setSignatureModalVisible,
        setSignatureCaptured,
        setSignatureData,
        setSigneeRole,
        effectiveReservationReference,
        effectiveClientName,
        effectiveReservationId,
        selectedAssetId,
    } = state;

    return (
        <DigitalSignatureModal
            clientName={effectiveClientName}
            // An unconfirmed signature stays inside the modal, so a different
            // reservation or machine starts with an empty one.
            key={`${effectiveReservationId ?? 'none'}-${selectedAssetId ?? 'none'}`}
            jobReference={effectiveReservationReference}
            onClose={() => setSignatureModalVisible(false)}
            onConfirmSignature={(data) => {
                setSignatureCaptured(true);

                if (data?.signerName) {
                    setSigneeName(data.signerName);
                }

                if (data?.signerRole) {
                    setSigneeRole(data.signerRole);
                }

                setSignatureData(
                    signaturePngDataUri(data?.strokes ?? []) ?? undefined,
                );
                setSignatureModalVisible(false);
            }}
            visible={signatureModalVisible}
        />
    );
}
