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
    } = state;

    return (
        <DigitalSignatureModal
            clientName={effectiveClientName}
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
