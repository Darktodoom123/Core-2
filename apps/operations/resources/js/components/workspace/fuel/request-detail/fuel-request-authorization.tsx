import { Ban, Clock } from 'lucide-react';
import { formatWhen } from '@/lib/formatters';
import { FuelPoCopyButton } from '../fuel-authorization-dialogs';
import { Fact } from './fuel-request-fact';
import type { FuelRequestDetailState } from './use-fuel-request-detail';

export function FuelRequestAuthorization({
    state,
}: {
    state: FuelRequestDetailState;
}) {
    const {
        request,
        onSelectRequest,
        status,
        isCancelled,
        isPoExpired,
        hasAuthorization,
    } = state;

    return (
        <>
            {hasAuthorization && (
                <section
                    data-testid="fuel-authorization-inset"
                    aria-label="Fuel authorization"
                    className="rounded-lg border border-line bg-surface-subtle/50 p-3"
                >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink-soft">
                            Authorization
                        </span>
                        {isCancelled ? (
                            <span
                                data-testid="po-voided-cue"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-danger-strong"
                            >
                                <Ban
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                />
                                Voided
                            </span>
                        ) : isPoExpired && status === 'verified' ? (
                            <span
                                data-testid="po-expired-cue"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-warning-strong"
                            >
                                <Clock
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                />
                                Expired
                            </span>
                        ) : null}
                    </div>
                    <dl>
                        {request.fuel_source && (
                            <Fact label="Source">
                                {request.fuel_source.label}
                            </Fact>
                        )}
                        {request.authorized_station_name && (
                            <Fact label="Station">
                                {request.authorized_station_name}
                            </Fact>
                        )}
                        {request.po_number && (
                            <Fact label="PO number">
                                <span className="inline-flex items-center gap-1">
                                    <span className="font-mono font-semibold">
                                        {request.po_number}
                                    </span>
                                    <FuelPoCopyButton
                                        value={request.po_number}
                                    />
                                </span>
                            </Fact>
                        )}
                        {request.external_po_number && (
                            <Fact label="External PO">
                                <span className="font-mono">
                                    {request.external_po_number}
                                </span>
                            </Fact>
                        )}
                        {request.po_expires_at && (
                            <Fact label="Validity">
                                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                    <span>
                                        {isCancelled
                                            ? `Voided (was valid until ${formatWhen(request.po_expires_at)})`
                                            : isPoExpired
                                              ? `Expired ${formatWhen(request.po_expires_at)}`
                                              : `Valid until ${formatWhen(request.po_expires_at)}`}
                                    </span>
                                </span>
                            </Fact>
                        )}
                        {request.superseded_from_po_number && (
                            <Fact label="Supersedes">
                                <span>
                                    Replaces{' '}
                                    <span className="font-mono font-medium">
                                        {request.superseded_from_po_number}
                                    </span>
                                </span>
                            </Fact>
                        )}
                        {request.superseded_by_request_id && (
                            <Fact label="Replaced by">
                                <button
                                    type="button"
                                    onClick={() =>
                                        onSelectRequest?.(
                                            request.superseded_by_request_id as number,
                                            request.superseded_by_po_number ??
                                                request.superseded_by_reference ??
                                                undefined,
                                        )
                                    }
                                    className="inline-flex items-center gap-1 rounded-sm font-mono font-medium text-ink underline underline-offset-2 hover:text-brand-strong focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    {request.superseded_by_po_number ??
                                        request.superseded_by_reference ??
                                        `Request #${request.superseded_by_request_id}`}
                                </button>
                            </Fact>
                        )}
                    </dl>
                </section>
            )}
        </>
    );
}
