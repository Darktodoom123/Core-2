import { Construction, Truck, User, Users } from 'lucide-react';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { getInitials } from './advisory-card-helpers';
import { Placeholder, ResourceGroup } from './advisory-card-parts';
import type { DispatchAdvisoryCardState } from './use-dispatch-advisory-card';

export function AdvisoryResources({
    state,
}: {
    state: DispatchAdvisoryCardState;
}) {
    const {
        rec,
        busy,
        canReview,
        processing,
        pending,
        selectedPersonnelIds,
        selectedAssetIds,
        togglePersonnel,
        toggleAsset,
        expired,
        stale,
        ready,
        personnel,
        assets,
        showResources,
    } = state;

    return (
        <>
            {showResources ? (
                <div
                    className={cn(
                        'space-y-3 divide-y divide-line/60 transition-all duration-200',
                        (expired || stale) && 'border-line',
                    )}
                >
                    <ResourceGroup
                        label="Suggested crew"
                        icon={
                            <Users
                                className="h-4 w-4 text-ink-soft"
                                aria-hidden="true"
                            />
                        }
                        empty="No crew proposed"
                    >
                        {personnel.map((person) => {
                            const hasName = Boolean(person.name);
                            const displayName =
                                person.name || `Crew member #${person.user_id}`;
                            const initials = getInitials(person.name);
                            const isSelected = selectedPersonnelIds.includes(
                                person.user_id,
                            );

                            return (
                                <li
                                    key={`${person.user_id}-${person.assignment_type}`}
                                    className={cn(
                                        'group relative flex items-center gap-2.5 rounded-lg border p-2 transition-all duration-150',
                                        expired || stale
                                            ? 'border-line bg-surface-subtle'
                                            : isSelected
                                              ? 'border-line-strong bg-surface shadow-2xs'
                                              : 'border-line bg-surface-subtle/30 hover:border-line-strong hover:bg-surface',
                                    )}
                                >
                                    {ready && canReview && (
                                        <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-surface-subtle/60">
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() =>
                                                    togglePersonnel(
                                                        person.user_id,
                                                    )
                                                }
                                                aria-label={`Select ${displayName}`}
                                                className="h-4 w-4 cursor-pointer rounded border-line-strong text-brand-strong accent-brand transition-shadow focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                                disabled={busy}
                                            />
                                        </label>
                                    )}
                                    <div
                                        className={cn(
                                            'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface-subtle text-[11px] font-semibold text-ink transition-colors',
                                            !(expired || stale) &&
                                                'group-hover:border-line-strong group-hover:bg-surface',
                                        )}
                                        aria-hidden="true"
                                    >
                                        {initials || (
                                            <User
                                                className={cn(
                                                    'h-3.5 w-3.5 text-ink-soft transition-colors',
                                                    !(expired || stale) &&
                                                        'group-hover:text-ink',
                                                )}
                                            />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex min-w-0 items-center justify-between gap-1.5">
                                            <p
                                                className="truncate text-xs font-semibold text-ink"
                                                title={displayName}
                                            >
                                                {displayName}
                                            </p>
                                            {hasName && (
                                                <span className="inline-flex shrink-0 items-center rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-soft tabular-nums">
                                                    #{person.user_id}
                                                </span>
                                            )}
                                            {person.optional && (
                                                <span className="text-[10px] font-medium text-ink-soft">
                                                    Optional support
                                                </span>
                                            )}
                                        </div>
                                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
                                            <span className="inline-flex shrink-0 items-center rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-soft">
                                                {humanize(
                                                    person.assignment_type,
                                                )}
                                            </span>
                                            {person.role &&
                                                humanize(person.role) !==
                                                    humanize(
                                                        person.assignment_type,
                                                    ) && (
                                                    <span className="truncate text-[11px] text-ink-soft">
                                                        ·{' '}
                                                        {humanize(person.role)}
                                                    </span>
                                                )}
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ResourceGroup>
                    <div className="pt-3">
                        <ResourceGroup
                            label="Suggested equipment"
                            icon={
                                <Truck
                                    className="h-4 w-4 text-ink-soft"
                                    aria-hidden="true"
                                />
                            }
                            empty="No equipment proposed"
                        >
                            {assets.map((asset) => {
                                const hasName = Boolean(asset.name);
                                const hasCode = Boolean(asset.asset_code);
                                const isCodeSameAsName =
                                    hasName &&
                                    hasCode &&
                                    asset.name === asset.asset_code;
                                const displayName =
                                    asset.name ||
                                    (!hasCode
                                        ? `Equipment #${asset.operational_asset_id}`
                                        : null);
                                const showName =
                                    displayName &&
                                    (!hasCode || !isCodeSameAsName);
                                const isCrane =
                                    asset.kind
                                        ?.toLowerCase()
                                        .includes('crane') ||
                                    asset.assignment_type
                                        ?.toLowerCase()
                                        .includes('crane');
                                const IconComponent = isCrane
                                    ? Construction
                                    : Truck;
                                const isSelected = selectedAssetIds.includes(
                                    asset.operational_asset_id,
                                );
                                const assetLabel = asset.name
                                    ? asset.asset_code &&
                                      asset.asset_code !== asset.name
                                        ? `${asset.asset_code} · ${asset.name}`
                                        : asset.name
                                    : asset.asset_code ||
                                      `Equipment #${asset.operational_asset_id}`;

                                return (
                                    <li
                                        key={`${asset.operational_asset_id}-${asset.assignment_type}`}
                                        className={cn(
                                            'group relative flex items-center gap-2.5 rounded-lg border p-2 transition-all duration-150',
                                            expired || stale
                                                ? 'border-line bg-surface-subtle'
                                                : isSelected
                                                  ? 'border-line-strong bg-surface shadow-2xs'
                                                  : 'border-line bg-surface-subtle/30 hover:border-line-strong hover:bg-surface',
                                        )}
                                    >
                                        {ready && canReview && (
                                            <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-surface-subtle/60">
                                                <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() =>
                                                        toggleAsset(
                                                            asset.operational_asset_id,
                                                        )
                                                    }
                                                    aria-label={`Select ${assetLabel}`}
                                                    className="h-4 w-4 cursor-pointer rounded border-line-strong text-brand-strong accent-brand transition-shadow focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                                    disabled={busy}
                                                />
                                            </label>
                                        )}
                                        <div
                                            className={cn(
                                                'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-subtle text-ink transition-colors',
                                                !(expired || stale) &&
                                                    'group-hover:border-line-strong',
                                            )}
                                            aria-hidden="true"
                                        >
                                            <IconComponent
                                                className={cn(
                                                    'h-3.5 w-3.5 text-ink-soft transition-colors',
                                                    !(expired || stale) &&
                                                        'group-hover:text-ink',
                                                )}
                                            />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex min-w-0 items-center justify-between gap-1.5">
                                                <div className="flex min-w-0 items-center gap-1.5">
                                                    {hasCode && (
                                                        <span className="shrink-0 font-mono text-xs font-semibold text-ink">
                                                            {asset.asset_code}
                                                        </span>
                                                    )}
                                                    {showName && (
                                                        <p
                                                            className="truncate text-xs font-semibold text-ink"
                                                            title={
                                                                displayName ??
                                                                undefined
                                                            }
                                                        >
                                                            {displayName}
                                                        </p>
                                                    )}
                                                </div>
                                                {(hasName || hasCode) && (
                                                    <span className="inline-flex shrink-0 items-center rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-soft tabular-nums">
                                                        #
                                                        {
                                                            asset.operational_asset_id
                                                        }
                                                    </span>
                                                )}
                                                {asset.optional && (
                                                    <span className="text-[10px] font-medium text-ink-soft">
                                                        Optional support
                                                    </span>
                                                )}
                                            </div>
                                            <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs">
                                                <span className="inline-flex shrink-0 items-center rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-soft">
                                                    {humanize(
                                                        asset.assignment_type,
                                                    )}
                                                </span>
                                                {asset.capacity && (
                                                    <span className="inline-flex shrink-0 items-center rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-soft tabular-nums">
                                                        {asset.capacity}
                                                    </span>
                                                )}
                                                {asset.kind &&
                                                    humanize(asset.kind) !==
                                                        humanize(
                                                            asset.assignment_type,
                                                        ) && (
                                                        <span className="truncate text-[11px] text-ink-soft">
                                                            ·{' '}
                                                            {humanize(
                                                                asset.kind,
                                                            )}
                                                        </span>
                                                    )}
                                            </div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ResourceGroup>
                    </div>
                </div>
            ) : !rec || pending ? (
                <div className="divide-y divide-line rounded-lg bg-surface-subtle/60 px-3">
                    <Placeholder
                        label="Crew"
                        icon={<Users className="h-4 w-4" aria-hidden="true" />}
                        subtitle={
                            pending
                                ? processing
                                    ? 'Checking driver & operator qualifications'
                                    : 'Queued for crew eligibility check'
                                : 'Suggestions will appear here'
                        }
                    />
                    <Placeholder
                        label="Equipment"
                        icon={<Truck className="h-4 w-4" aria-hidden="true" />}
                        subtitle={
                            pending
                                ? processing
                                    ? 'Matching cranes, transport trucks & flatbeds'
                                    : 'Queued for asset capacity & schedule fit'
                                : 'Suggestions will appear here'
                        }
                    />
                </div>
            ) : null}
        </>
    );
}
