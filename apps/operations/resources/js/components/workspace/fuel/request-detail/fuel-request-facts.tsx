import { formatWhen, humanize } from '@/lib/formatters';
import { formatLitres, isOpenRequest } from '../fuel-helpers';
import { Fact } from './fuel-request-fact';
import type { FuelRequestDetailState } from './use-fuel-request-detail';

export function FuelRequestFacts({ state }: { state: FuelRequestDetailState }) {
    const {
        request,
        logs,
        dispensed,
        status,
        isRejected,
        isCancelled,
        hasTank,
    } = state;

    return (
        <>
            <dl>
                <Fact label="Requested">
                    {formatLitres(request.quantity_litres)}{' '}
                    {humanize(request.fuel_type)}
                </Fact>
                <Fact label="Dispensed">
                    {logs.length > 0
                        ? formatLitres(dispensed)
                        : 'Not logged yet'}
                </Fact>
                <Fact label="Requested by">
                    {request.requester.name},{' '}
                    {formatWhen(request.created_at ?? request.submitted_at)}
                </Fact>
                {request.job && (
                    <Fact label="Job">
                        {request.job.reference} · {request.job.title}
                    </Fact>
                )}
                {request.needed_by && isOpenRequest(request) && (
                    <Fact label="Needed by">
                        {formatWhen(request.needed_by)}
                    </Fact>
                )}
                {hasTank && (
                    <Fact label="Tank">
                        {`${request.current_fuel_level_percent}%`}
                    </Fact>
                )}
                {request.purpose && (
                    <Fact label="Purpose">{request.purpose}</Fact>
                )}
                {request.decision_reason && !isRejected && (
                    <Fact label="Reviewer note">
                        “{request.decision_reason}”
                    </Fact>
                )}
            </dl>
            {isRejected && (
                <div
                    data-testid="rejection-callout"
                    className="rounded-md border border-danger/40 bg-danger-soft/30 p-3"
                >
                    <p className="font-semibold text-danger-strong">
                        Declined by the office
                    </p>
                    <p className="mt-1 text-ink">
                        {request.decision_reason
                            ? `“${request.decision_reason}”`
                            : 'No reason was recorded.'}
                    </p>
                </div>
            )}
            {status === 'withdrawn' && (
                <div
                    data-testid="withdrawn-callout"
                    className="rounded-md border border-line-strong bg-surface-subtle p-3"
                >
                    <p className="font-semibold text-ink">
                        Withdrawn by {request.requester.name}
                        {request.withdrawn_at &&
                            `, ${formatWhen(request.withdrawn_at)}`}
                    </p>
                    <p className="mt-1 text-ink-soft">
                        {request.withdrawal_reason
                            ? `“${request.withdrawal_reason}”`
                            : 'No reason given.'}
                    </p>
                </div>
            )}
            {isCancelled && (
                <div
                    data-testid="cancelled-callout"
                    className="rounded-md border border-line-strong bg-surface-subtle p-3"
                >
                    <p className="font-semibold text-ink">
                        Authorization cancelled
                        {request.cancelled_at &&
                            `, ${formatWhen(request.cancelled_at)}`}
                    </p>
                    <p className="mt-1 text-ink-soft">
                        {request.cancellation_reason
                            ? `“${request.cancellation_reason}”`
                            : 'No reason was recorded.'}
                    </p>
                </div>
            )}
        </>
    );
}
