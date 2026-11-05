import React from 'react';
import { DoleLimitBanner } from '../../components/home/dole-limit-banner';

export interface HosShiftLimitBannerProps {
    isDoleCapExceeded: boolean;
    setReliefHandoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

/** The same DOLE-OSHC band as Home: light orange at 9h, red at 10h. */
export const HosShiftLimitBanner: React.FC<HosShiftLimitBannerProps> = ({
    isDoleCapExceeded,
    setReliefHandoverOpen,
}) => (
    <DoleLimitBanner
        handoverTestID="hos-relief-handover-btn"
        isCapReached={isDoleCapExceeded}
        onPressHandover={() => setReliefHandoverOpen(true)}
    />
);
