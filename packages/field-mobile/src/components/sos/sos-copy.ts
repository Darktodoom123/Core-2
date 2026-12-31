import type { SosRepeatPress } from '../../navigation/sosDeliveryState';
import { formatTimeShort } from '../../services/outboxProjection';
import type { SosDeliveryState } from '../../types/index';
import type { IconName } from '../common/Icon';

export type SosBandTone = 'critical' | 'pending' | 'success' | 'neutral';

export interface SosBandCopy {
    eyebrow: string;
    title: string;
    body: string;
    tone: SosBandTone;
    icon: IconName;
}

export type SosSentState = Exclude<SosDeliveryState, 'preparing'>;

/**
 * One entry per state the server can report after sending. The copy states
 * only what Alibaton does: operations managers get the alert, escalation is
 * recorded, and nobody else is contacted for the operator.
 */
export const SOS_BAND_COPY: Record<SosSentState, SosBandCopy> = {
    sending: {
        eyebrow: 'Sending emergency alert',
        title: 'Sending to your operations managers…',
        body: 'Sending your location, unit and job to the operations desk.',
        tone: 'pending',
        icon: 'sync',
    },
    delivered: {
        eyebrow: 'Emergency alert active',
        title: 'Alert sent',
        body: 'Operations managers on shift have your alert and location. Move somewhere safe if you can.',
        tone: 'critical',
        icon: 'check-circle',
    },
    acknowledged: {
        eyebrow: 'Alert acknowledged',
        title: 'A manager is responding',
        body: 'An operations manager has acknowledged your alert and is coordinating help.',
        tone: 'success',
        icon: 'shield-check',
    },
    escalated: {
        eyebrow: 'Not acknowledged yet',
        title: 'No one has acknowledged your alert',
        body: 'Your alert is still active and has been marked for escalation. Get help directly if you can.',
        tone: 'critical',
        icon: 'alert',
    },
    retrying: {
        eyebrow: 'Not sent yet · retrying',
        title: 'Retrying to send your alert',
        body: 'Your alert is saved on this phone and retrying. Get help directly if you can.',
        tone: 'pending',
        icon: 'sync',
    },
    not_delivered_offline: {
        eyebrow: 'Emergency saved offline',
        title: 'Alert saved on this phone',
        body: 'It will send automatically when signal returns. Get help directly if you can.',
        tone: 'critical',
        icon: 'cloud',
    },
    failed: {
        eyebrow: 'Emergency alert failed',
        title: 'Alert could not be delivered',
        body: 'The server rejected this emergency alert. Retry or contact emergency help directly.',
        tone: 'critical',
        icon: 'alert',
    },
    expired: {
        eyebrow: 'Emergency not delivered',
        title: 'Alert could not be confirmed',
        body: 'The server did not confirm this alert in time. Get help directly now.',
        tone: 'critical',
        icon: 'alert',
    },
    unresolved: {
        eyebrow: 'Emergency not confirmed',
        title: 'Your alert may not have arrived',
        body: 'The connection was lost before the server answered. Get help directly now.',
        tone: 'critical',
        icon: 'alert',
    },
    resolved: {
        eyebrow: 'Incident resolved',
        title: 'Emergency resolved',
        body: 'An operations manager marked this incident resolved. Follow the standard stand-down procedure.',
        tone: 'success',
        icon: 'check-circle',
    },
    cancelled: {
        eyebrow: 'Incident cancelled',
        title: 'Emergency alert cancelled',
        body: 'This distress alert has been cancelled.',
        tone: 'neutral',
        icon: 'close',
    },
};

export interface SosStepRow {
    key: string;
    icon: IconName;
    title: string;
    subtitle: string;
}

export const ESCALATION_RULE =
    'If no manager acknowledges in 3 min, your alert is marked for escalation.';

export function formatEscalationSubtitle(
    escalationDueAt?: string | null,
    nowMs: number = Date.now(),
): string {
    if (!escalationDueAt) {
        return ESCALATION_RULE;
    }

    const dueMs = Date.parse(escalationDueAt);

    if (!Number.isFinite(dueMs)) {
        return ESCALATION_RULE;
    }

    const remainingSec = Math.max(0, Math.ceil((dueMs - nowMs) / 1000));

    if (remainingSec <= 0) {
        return ESCALATION_RULE;
    }

    const mins = Math.floor(remainingSec / 60);
    const secs = String(remainingSec % 60).padStart(2, '0');

    return `Escalates in ${mins}:${secs} if no manager acknowledges.`;
}

const ESCALATION: SosStepRow = {
    key: 'escalation',
    icon: 'clock',
    title: 'Escalation',
    subtitle: ESCALATION_RULE,
};

const SAVED_HERE: SosStepRow = {
    key: 'saved',
    icon: 'cloud',
    title: 'Saved on this phone',
    subtitle: 'Sends by itself when signal returns',
};

const managers = (subtitle: string): SosStepRow => ({
    key: 'managers',
    icon: 'shield-check',
    title: 'Operations managers on shift',
    subtitle,
});

/** "What happens next" for each sent state; none once it is over. */
export function sosNextSteps(
    state: SosSentState,
    responderName: string | null,
    inCancelWindow: boolean,
    escalationDueAt?: string | null,
    nowMs?: number,
): SosStepRow[] {
    const escalationRow: SosStepRow = {
        ...ESCALATION,
        subtitle: formatEscalationSubtitle(escalationDueAt, nowMs),
    };

    switch (state) {
        case 'sending':
            return [
                managers('See it as soon as it arrives'),
                escalationRow,
                ...(inCancelWindow
                    ? [
                          {
                              key: 'public',
                              icon: 'phone' as const,
                              title: 'Police, fire or ambulance',
                              subtitle: 'Alibaton never calls them for you',
                          },
                      ]
                    : []),
            ];
        case 'delivered':
            return [managers('Have your alert · no reply yet'), escalationRow];
        case 'acknowledged':
            return [
                {
                    key: 'desk',
                    icon: 'shield-check',
                    title: 'Operations desk',
                    subtitle: responderName
                        ? `Assigned responder: ${responderName}`
                        : 'Operations managers on shift see this alert.',
                },
            ];
        case 'escalated':
            return [managers('Have your alert · no reply yet')];
        case 'retrying':
            return [
                SAVED_HERE,
                managers('See it once it arrives'),
                {
                    ...ESCALATION,
                    subtitle:
                        'After it reaches the server: if no manager acknowledges in 3 min, it is marked for escalation.',
                },
            ];
        case 'not_delivered_offline':
            return [SAVED_HERE, managers('See it once it arrives'), ESCALATION];
        default:
            return [];
    }
}

/** The operator pressed SOS again while the alert was already out. */
export function sosRepeatRow({ pressedAt, state }: SosRepeatPress): SosStepRow {
    const [icon, outcome, subtitle] = {
        saved: ['cloud', 'saved here', 'Sends by itself when signal returns'],
        sending: ['sync', 'sending', 'Adding it to your alert'],
        sent: ['check-circle', 'sent', 'Added to your alert'],
        unconfirmed: [
            'alert',
            'not confirmed',
            'Your first alert is still active. Hold again or call for help.',
        ],
    }[state] as [IconName, string, string];

    return {
        key: 'repeat',
        icon,
        title: `Pressed again ${formatTimeShort(pressedAt)} · ${outcome}`,
        subtitle,
    };
}

/** How details added now travel, as the "Add details" row says it. */
export function sosDetailsRoute(state: SosDeliveryState): string {
    if (state === 'acknowledged') {
        return 'Sent to them as an update';
    }

    if (state === 'retrying' || state === 'not_delivered_offline') {
        return 'Sent with the alert';
    }

    return 'Sent as an update';
}
