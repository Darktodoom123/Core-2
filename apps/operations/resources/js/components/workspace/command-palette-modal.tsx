import {
    Archive,
    Bell,
    CalendarCheck2,
    ChartColumn,
    ClipboardList,
    Construction,
    Cpu,
    FileText,
    Fuel,
    History,
    Loader2,
    MapPin,
    Plus,
    Search,
    ShieldAlert,
    Truck,
    UserCheck,
    UserCog,
    Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Modal } from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import {
    filterNavigation,
    NAV_GROUP_LABELS,
    navKey,
} from '@/lib/workspace-navigation';
import type { WorkspaceNavigationItem } from '@/types/workspace';

interface SearchDispatchItem {
    id: number;
    reference: string;
    title: string;
    client: string;
    site: string;
    status: {
        value: string;
        label: string;
    };
    url: string;
}

interface SearchAssetItem {
    id: number;
    code: string;
    name: string;
    kind: string;
    subtype: string | null;
    scope: string;
    status: {
        value: string;
        label: string;
    };
    url: string;
}

interface SearchPersonItem {
    id: number;
    name: string;
    role_label: string;
    url: string;
}

interface WorkspaceSearchResponse {
    dispatches: SearchDispatchItem[];
    assets: SearchAssetItem[];
    people: SearchPersonItem[];
}

interface SearchState {
    resolvedQuery: string;
    results: WorkspaceSearchResponse;
    error: string | null;
}

const EMPTY_SEARCH_RESPONSE: WorkspaceSearchResponse = {
    dispatches: [],
    assets: [],
    people: [],
};

const EMPTY_SEARCH_STATE: SearchState = {
    resolvedQuery: '',
    results: EMPTY_SEARCH_RESPONSE,
    error: null,
};

const PAGE_ICONS: Record<string, LucideIcon> = {
    overview: CalendarCheck2,
    dispatch: ClipboardList,
    assign: UserCheck,
    fleet: Truck,
    equipment: Construction,
    assets: Truck,
    tracking: MapPin,
    fuel: Fuel,
    reports: FileText,
    'asset-reports': ChartColumn,
    archive: Archive,
    sos: ShieldAlert,
    users: Users,
    'gpt-recommendations': Cpu,
    audit: History,
};

type PaletteGroup = 'Pages' | 'Actions' | 'Dispatches' | 'Assets' | 'People';

interface PaletteOption {
    key: string;
    group: PaletteGroup;
    label: string;
    subtitle: string | null;
    badge: string | null;
    icon: LucideIcon;
    onSelect: () => void;
}

export interface CommandPaletteModalProps {
    open: boolean;
    onClose: () => void;
    navigation: WorkspaceNavigationItem[];
    onNavigate: (item: WorkspaceNavigationItem) => void;
    onNavigateUrl: (url: string) => void;
    onOpenNotifications?: () => void;
    canOpenNotifications?: boolean;
    canViewTracking?: boolean;
    /** Given only to someone who may create a dispatch. */
    onNewDispatch?: () => void;
}

export function CommandPaletteModal({
    open,
    onClose,
    navigation,
    onNavigate,
    onNavigateUrl,
    onOpenNotifications,
    canOpenNotifications,
    canViewTracking = false,
    onNewDispatch,
}: CommandPaletteModalProps) {
    const inputId = useId();
    const listboxId = useId();
    const [prevOpen, setPrevOpen] = useState(open);
    const [query, setQuery] = useState('');
    const [searchState, setSearchState] =
        useState<SearchState>(EMPTY_SEARCH_STATE);
    const [activeIndex, setActiveIndex] = useState(0);

    if (open !== prevOpen) {
        setPrevOpen(open);

        if (!open) {
            setQuery('');
            setSearchState(EMPTY_SEARCH_STATE);
            setActiveIndex(0);
        }
    }

    const allowNotifications = canOpenNotifications ?? navigation.length > 0;
    const trimmedQuery = query.trim();
    const shouldFetch = open && trimmedQuery.length >= 2;
    const loading = shouldFetch && searchState.resolvedQuery !== trimmedQuery;
    const activeResults =
        trimmedQuery.length >= 2 ? searchState.results : EMPTY_SEARCH_RESPONSE;
    const activeError = trimmedQuery.length >= 2 ? searchState.error : null;

    useEffect(() => {
        if (!shouldFetch) {
            return;
        }

        const controller = new AbortController();

        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(
                    `/operations/search?q=${encodeURIComponent(trimmedQuery)}`,
                    {
                        method: 'GET',
                        signal: controller.signal,
                        credentials: 'same-origin',
                        headers: {
                            Accept: 'application/json',
                            'X-Requested-With': 'XMLHttpRequest',
                        },
                    },
                );

                if (!response.ok) {
                    throw new Error(`Search failed (${response.status})`);
                }

                const data = (await response.json()) as WorkspaceSearchResponse;

                if (!controller.signal.aborted) {
                    setSearchState({
                        resolvedQuery: trimmedQuery,
                        results: {
                            dispatches: Array.isArray(data.dispatches)
                                ? data.dispatches
                                : [],
                            assets: Array.isArray(data.assets)
                                ? data.assets
                                : [],
                            people: Array.isArray(data.people)
                                ? data.people
                                : [],
                        },
                        error: null,
                    });
                }
            } catch (err) {
                if (
                    controller.signal.aborted ||
                    (err instanceof DOMException && err.name === 'AbortError')
                ) {
                    return;
                }

                setSearchState({
                    resolvedQuery: trimmedQuery,
                    results: EMPTY_SEARCH_RESPONSE,
                    error: 'Unable to search records right now.',
                });
            }
        }, 200);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [shouldFetch, trimmedQuery]);

    const options = useMemo<PaletteOption[]>(() => {
        const list: PaletteOption[] = [];
        const needle = trimmedQuery.toLowerCase();

        for (const item of filterNavigation(navigation, query)) {
            const key = navKey(item);
            list.push({
                key: `page-${key}`,
                group: 'Pages',
                label: item.label,
                subtitle: item.group ? NAV_GROUP_LABELS[item.group] : null,
                badge: null,
                icon: PAGE_ICONS[key] ?? PAGE_ICONS[item.id] ?? FileText,
                onSelect: () => {
                    onNavigate(item);
                    onClose();
                },
            });
        }

        if (
            canViewTracking &&
            (needle === '' ||
                'live tracking map gps positions location real time monitoring'.includes(
                    needle,
                ))
        ) {
            list.push({
                key: 'page-tracking',
                group: 'Pages',
                label: 'Live tracking',
                subtitle: 'Real-time map & positions',
                badge: null,
                icon: MapPin,
                onSelect: () => {
                    onNavigateUrl('/?view=assets&asset_view=map');
                    onClose();
                },
            });
        }

        if (
            allowNotifications &&
            (needle === '' || 'notifications'.includes(needle))
        ) {
            list.push({
                key: 'page-notifications',
                group: 'Pages',
                label: 'Notifications',
                subtitle: 'Alerts & updates',
                badge: null,
                icon: Bell,
                onSelect: () => {
                    if (onOpenNotifications) {
                        onOpenNotifications();
                    } else {
                        onNavigateUrl('/operations?view=notifications');
                    }

                    onClose();
                },
            });
        }

        if (
            needle === '' ||
            'account profile security'.includes(needle) ||
            'account'.includes(needle)
        ) {
            list.push({
                key: 'page-account',
                group: 'Pages',
                label: 'Account',
                subtitle: 'Profile & security',
                badge: null,
                icon: UserCog,
                onSelect: () => {
                    onNavigateUrl('/account');
                    onClose();
                },
            });
        }

        if (
            onNewDispatch &&
            'new dispatch create booking book a job'.includes(needle)
        ) {
            list.push({
                key: 'action-new-dispatch',
                group: 'Actions',
                label: 'New dispatch',
                subtitle: 'Book a job',
                badge: null,
                icon: Plus,
                onSelect: () => {
                    onNewDispatch();
                    onClose();
                },
            });
        }

        for (const dispatch of activeResults.dispatches) {
            list.push({
                key: `dispatch-${dispatch.id}`,
                group: 'Dispatches',
                label: `${dispatch.reference} · ${dispatch.title}`,
                subtitle: [dispatch.client, dispatch.site]
                    .filter(Boolean)
                    .join(' — '),
                badge: dispatch.status.label,
                icon: ClipboardList,
                onSelect: () => {
                    onNavigateUrl(dispatch.url);
                    onClose();
                },
            });
        }

        for (const asset of activeResults.assets) {
            const Icon = asset.scope === 'fleet' ? Truck : Construction;
            list.push({
                key: `asset-${asset.id}`,
                group: 'Assets',
                label: `${asset.code} · ${asset.name}`,
                subtitle: asset.subtype || asset.kind,
                badge: asset.status.label,
                icon: Icon,
                onSelect: () => {
                    onNavigateUrl(asset.url);
                    onClose();
                },
            });
        }

        for (const person of activeResults.people) {
            list.push({
                key: `person-${person.id}`,
                group: 'People',
                label: person.name,
                subtitle: person.role_label,
                badge: null,
                icon: Users,
                onSelect: () => {
                    onNavigateUrl(person.url);
                    onClose();
                },
            });
        }

        return list;
    }, [
        activeResults,
        allowNotifications,
        canViewTracking,
        navigation,
        onClose,
        onNavigate,
        onNavigateUrl,
        onNewDispatch,
        onOpenNotifications,
        query,
        trimmedQuery,
    ]);

    const boundedActiveIndex =
        options.length === 0 ? -1 : Math.min(activeIndex, options.length - 1);
    const activeOption =
        boundedActiveIndex >= 0 ? options[boundedActiveIndex] : undefined;
    const activeOptionId = activeOption
        ? `${listboxId}-option-${activeOption.key}`
        : undefined;

    useEffect(() => {
        if (!open || !activeOptionId) {
            return;
        }

        const element = document.getElementById(activeOptionId);
        element?.scrollIntoView?.({ block: 'nearest' });
    }, [activeOptionId, open]);

    const groupedSections = useMemo(() => {
        const order: PaletteGroup[] = [
            'Pages',
            'Actions',
            'Dispatches',
            'Assets',
            'People',
        ];
        const indexMap = new Map<string, number>();
        options.forEach((opt, idx) => indexMap.set(opt.key, idx));

        return order
            .map((group) => ({
                group,
                items: options
                    .filter((opt) => opt.group === group)
                    .map((opt) => ({
                        option: opt,
                        index: indexMap.get(opt.key) ?? 0,
                    })),
            }))
            .filter((section) => section.items.length > 0);
    }, [options]);

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            onClose();

            return;
        }

        if (event.key === 'ArrowDown') {
            if (options.length > 0) {
                event.preventDefault();
                setActiveIndex((prev) => (prev + 1) % options.length);
            }

            return;
        }

        if (event.key === 'ArrowUp') {
            if (options.length > 0) {
                event.preventDefault();
                setActiveIndex(
                    (prev) => (prev - 1 + options.length) % options.length,
                );
            }

            return;
        }

        if (event.key === 'Enter') {
            if (
                event.nativeEvent.isComposing ||
                event.nativeEvent.keyCode === 229 ||
                event.keyCode === 229
            ) {
                return;
            }

            if (activeOption) {
                event.preventDefault();
                activeOption.onSelect();
            }
        }
    };

    return (
        <Modal
            open={open}
            onClose={onClose}
            ariaLabel="Search or jump"
            size="md"
            placement="top"
            showCloseButton={false}
            contentClassName="p-0 overscroll-contain"
        >
            <search className="flex flex-col">
                <div className="border-b border-line">
                    <div className="relative flex items-center">
                        <label htmlFor={inputId} className="sr-only">
                            Search or jump
                        </label>
                        <Search
                            className="pointer-events-none absolute top-1/2 left-5 h-4 w-4 -translate-y-1/2 text-ink-soft"
                            aria-hidden="true"
                        />
                        <input
                            id={inputId}
                            name="q"
                            type="search"
                            value={query}
                            onChange={(event) => {
                                setQuery(event.target.value);
                                setActiveIndex(0);
                            }}
                            onKeyDown={handleKeyDown}
                            placeholder="Type a screen, dispatch, asset or command…"
                            autoFocus
                            data-autofocus=""
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            enterKeyHint="go"
                            role="combobox"
                            aria-expanded={options.length > 0}
                            aria-controls={listboxId}
                            aria-activedescendant={activeOptionId}
                            aria-autocomplete="list"
                            className="h-[59px] w-full bg-surface pr-16 pl-12 text-base text-ink placeholder:text-muted focus:outline-none"
                        />
                        <kbd className="pointer-events-none absolute right-[31px] font-sans text-xs font-bold text-ink-soft">
                            Esc
                        </kbd>
                    </div>
                </div>

                <div className="max-h-[416px] overflow-y-auto px-2 pt-3 pb-2">
                    {loading && (
                        <div className="mb-2 flex items-center gap-2 px-2 text-xs text-muted">
                            <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                            />
                            <span>Searching records…</span>
                        </div>
                    )}

                    {activeError && (
                        <p
                            role="status"
                            className="mb-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning-strong"
                        >
                            {activeError}
                        </p>
                    )}

                    <div
                        id={listboxId}
                        role="listbox"
                        aria-label="Search results"
                        className="space-y-1"
                    >
                        {groupedSections.length === 0
                            ? !loading && (
                                  <p
                                      role="status"
                                      className="px-3 py-6 text-center text-sm text-muted"
                                  >
                                      No matching pages or records found
                                      {trimmedQuery !== ''
                                          ? ` for “${trimmedQuery}”.`
                                          : '.'}
                                  </p>
                              )
                            : groupedSections.map((section) => {
                                  const headingId = `${listboxId}-group-${section.group.toLowerCase()}`;

                                  return (
                                      <div
                                          key={section.group}
                                          role="group"
                                          aria-labelledby={headingId}
                                          className="space-y-1"
                                      >
                                          <p
                                              id={headingId}
                                              className="px-3 pb-[9px] text-xs font-bold text-muted"
                                          >
                                              {section.group}
                                          </p>
                                          <div className="space-y-1">
                                              {section.items.map(
                                                  ({ option, index }) => {
                                                      const Icon = option.icon;
                                                      const isActive =
                                                          index ===
                                                          boundedActiveIndex;
                                                      const pillLabel =
                                                          option.badge ??
                                                          (option.group ===
                                                          'Pages'
                                                              ? 'Page'
                                                              : null);

                                                      return (
                                                          <button
                                                              key={option.key}
                                                              id={`${listboxId}-option-${option.key}`}
                                                              type="button"
                                                              role="option"
                                                              aria-selected={
                                                                  isActive
                                                              }
                                                              onClick={
                                                                  option.onSelect
                                                              }
                                                              onMouseEnter={() =>
                                                                  setActiveIndex(
                                                                      index,
                                                                  )
                                                              }
                                                              className={cn(
                                                                  // v3 F20 option: 52 px row; active uses the selected-row treatment (no side bar).
                                                                  'flex h-[52px] w-full items-center gap-3 rounded-lg px-4 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-ring',
                                                                  isActive
                                                                      ? 'ui-table-row-selected text-ink'
                                                                      : 'text-ink hover:bg-surface-subtle',
                                                              )}
                                                          >
                                                              <Icon
                                                                  className="h-4 w-4 shrink-0 text-ink-soft"
                                                                  aria-hidden="true"
                                                              />
                                                              <span className="min-w-0 flex-1">
                                                                  <span className="block truncate leading-[17px] font-semibold">
                                                                      {
                                                                          option.label
                                                                      }
                                                                  </span>
                                                                  {option.subtitle && (
                                                                      <span
                                                                          className={cn(
                                                                              'mt-[3px] block truncate text-xs leading-[15px] font-normal',
                                                                              isActive
                                                                                  ? 'text-ink-soft'
                                                                                  : 'text-muted',
                                                                          )}
                                                                      >
                                                                          {
                                                                              option.subtitle
                                                                          }
                                                                      </span>
                                                                  )}
                                                              </span>
                                                              {pillLabel && (
                                                                  <span className="inline-flex h-[22px] shrink-0 items-center rounded-full bg-pill-neutral px-2 text-xs font-semibold text-neutral-fg">
                                                                      {
                                                                          pillLabel
                                                                      }
                                                                  </span>
                                                              )}
                                                          </button>
                                                      );
                                                  },
                                              )}
                                          </div>
                                      </div>
                                  );
                              })}
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-[13px] text-xs text-muted">
                    <span>↑ ↓ move · Enter open · Esc close</span>
                    {trimmedQuery.length > 0 && trimmedQuery.length < 2 && (
                        <span>
                            Type at least 2 characters to search records
                        </span>
                    )}
                </div>
            </search>
        </Modal>
    );
}
