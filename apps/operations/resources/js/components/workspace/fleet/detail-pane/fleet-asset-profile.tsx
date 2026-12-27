import { ExternalLink } from 'lucide-react';
import { FleetSectionHeader } from '@/components/workspace/fleet/fleet-detail-primitives';
import { formatDate } from '@/lib/formatters';
import type { FleetDetailPaneState } from './use-fleet-detail-pane';

export function FleetAssetProfile({ state }: { state: FleetDetailPaneState }) {
    const { asset, assetCategoryLabel, specificationPresentation } = state;

    return (
        <>
            <section className="space-y-3 border-t border-line pt-6">
                <FleetSectionHeader
                    title="Asset profile"
                    description="Registered identity, serial number, purchase date, asset type, capacity, and current readings."
                />

                <dl className="grid grid-cols-2 gap-x-5 @2xl:grid-cols-3">
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Asset type
                        </dt>
                        <dd className="mt-1">
                            <span className="block text-base font-semibold text-ink">
                                {assetCategoryLabel}
                            </span>
                            <p className="mt-1 text-xs text-ink-soft">
                                {asset.subtype ?? 'Subtype not recorded'}
                            </p>
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Registration number
                        </dt>
                        <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                            {asset.registration_number ?? 'N/A'}
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Serial number
                        </dt>
                        <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                            {asset.serial_number ?? 'Not recorded'}
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Purchase date
                        </dt>
                        <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                            {formatDate(
                                asset.purchase_date
                                    ? `${asset.purchase_date}T00:00:00`
                                    : null,
                                'Not recorded',
                            )}
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Manufacturer &amp; model
                        </dt>
                        <dd className="mt-1 text-base font-semibold text-ink">
                            {asset.manufacturer ?? 'N/A'}
                            {asset.model ? ` ${asset.model}` : ''}
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Rated capacity / bucket
                        </dt>
                        <dd className="mt-1 text-base font-semibold text-ink tabular-nums">
                            {asset.rated_capacity
                                ? `${asset.rated_capacity}${asset.capacity_unit ? ` ${asset.capacity_unit.replace('m3', 'm³')}` : ''}`
                                : 'Not recorded'}
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Official equipment meter
                        </dt>
                        <dd className="mt-1">
                            <span className="block text-base font-semibold text-ink tabular-nums">
                                {asset.meter_value !== null &&
                                asset.meter_value !== undefined &&
                                asset.meter_value !== ''
                                    ? `${asset.meter_value} (${asset.meter_type ?? 'units'})`
                                    : 'N/A'}
                            </span>
                            <p className="mt-1 text-xs text-ink-soft">
                                Authorized meter or telemetry workflow
                            </p>
                        </dd>
                    </div>
                    <div className="border-b border-line py-4">
                        <dt className="text-xs font-semibold text-ink-soft">
                            Blocking work orders
                        </dt>
                        <dd className="mt-1 text-base font-semibold">
                            {asset.blocking_work_orders_count > 0 ? (
                                <span className="text-danger">
                                    <span className="tabular-nums">
                                        {asset.blocking_work_orders_count}
                                    </span>{' '}
                                    {asset.blocking_work_orders_count === 1
                                        ? 'open order'
                                        : 'open orders'}
                                </span>
                            ) : (
                                <span className="text-success-strong">
                                    None
                                </span>
                            )}
                        </dd>
                    </div>
                </dl>
            </section>
            {(specificationPresentation.groups.length > 0 ||
                specificationPresentation.sources.length > 0 ||
                specificationPresentation.notes.length > 0) && (
                <section className="space-y-5 border-t border-line pt-6">
                    <FleetSectionHeader
                        title="Specifications & references"
                        description="Operator-facing values are grouped below; source and availability notes are kept in the reference panel."
                    />

                    {specificationPresentation.groups.length > 0 && (
                        <div className="space-y-5">
                            {specificationPresentation.groups.map((group) => (
                                <div key={group.key}>
                                    <h4 className="text-sm font-semibold text-ink">
                                        {group.label}
                                    </h4>
                                    <dl className="mt-2 grid gap-x-6 @xl:grid-cols-2">
                                        {group.items.map((item) => (
                                            <div
                                                key={item.key}
                                                className="flex min-h-12 items-center justify-between gap-4 border-b border-line py-3"
                                            >
                                                <dt className="text-sm font-medium text-ink">
                                                    {item.label}
                                                </dt>
                                                <dd className="max-w-[60%] text-right text-sm font-medium text-ink-soft tabular-nums">
                                                    {item.value}
                                                </dd>
                                            </div>
                                        ))}
                                    </dl>
                                </div>
                            ))}
                        </div>
                    )}

                    {specificationPresentation.notes.length > 0 && (
                        <div className="rounded-lg border border-warning/30 bg-warning-soft/50 p-4">
                            <h4 className="text-sm font-semibold text-ink">
                                Reference notes
                            </h4>
                            <ul className="mt-2 space-y-1.5 text-xs leading-5 text-ink-soft">
                                {specificationPresentation.notes.map((note) => (
                                    <li key={note}>{note}</li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {specificationPresentation.sources.length > 0 && (
                        <div className="border-t border-line pt-4">
                            <h4 className="text-sm font-semibold text-ink">
                                Source references
                            </h4>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                {specificationPresentation.sources.map(
                                    (source) => (
                                        <a
                                            key={source.url}
                                            href={source.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="group flex min-w-0 items-start justify-between gap-3 rounded-lg border border-line bg-surface-subtle/50 px-3 py-2.5 text-sm transition-colors hover:border-line-strong hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                        >
                                            <span className="min-w-0">
                                                <span className="block truncate font-semibold text-ink">
                                                    {source.label}
                                                </span>
                                                <span className="mt-0.5 block text-xs text-ink-soft">
                                                    {source.reviewedOn
                                                        ? `Reviewed ${source.reviewedOn}`
                                                        : 'Open reference'}
                                                </span>
                                            </span>
                                            <ExternalLink
                                                className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft transition-colors group-hover:text-ink"
                                                aria-hidden="true"
                                            />
                                        </a>
                                    ),
                                )}
                            </div>
                            <p className="mt-3 text-xs leading-5 text-ink-soft">
                                These links are public catalogue or manufacturer
                                references. They describe the model and
                                published capacity; they do not by themselves
                                confirm current physical inventory or safe lift
                                configuration.
                            </p>
                        </div>
                    )}
                </section>
            )}
        </>
    );
}
