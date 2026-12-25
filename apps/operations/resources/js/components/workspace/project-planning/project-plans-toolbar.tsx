import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import type { Scale } from './planning-types';
import { localValue, updateContext } from './shared';
import type { ProjectPlansState } from './use-project-plans';

export function ProjectPlansToolbar({ state }: { state: ProjectPlansState }) {
    const {
        scale,
        setScale,
        search,
        setSearch,
        date,
        start,
        end,
        view,
        setView,
        days,
        changeDate,
        navigate,
    } = state;

    return (
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    navigate();
                }}
                className="relative w-full sm:w-72"
            >
                <label>
                    <span className="sr-only">
                        Search coverage record or Core 1 reference
                    </span>
                    <Search className="absolute top-3.5 left-3 size-4 text-ink-soft" />
                    <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="pl-9"
                        placeholder="Search coverage or Core 1 reference"
                    />
                </label>
            </form>
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    size="iconSm"
                    aria-label="Previous date range"
                    onClick={() =>
                        changeDate(
                            localValue(new Date(start - days * 86400000)).slice(
                                0,
                                10,
                            ),
                        )
                    }
                >
                    <ChevronLeft className="size-4" />
                </Button>
                <label>
                    <span className="sr-only">Timeline start date</span>
                    <Input
                        type="date"
                        value={date}
                        onChange={(e) => changeDate(e.target.value)}
                    />
                </label>
                <Button
                    size="iconSm"
                    aria-label="Next date range"
                    onClick={() =>
                        changeDate(localValue(new Date(end)).slice(0, 10))
                    }
                >
                    <ChevronRight className="size-4" />
                </Button>
                <SegmentedTabs<Scale>
                    label="Timeline scale"
                    mode="group"
                    value={scale}
                    onChange={(value) => {
                        setScale(value);
                        updateContext({ scale: value });
                    }}
                    className="[&_button]:capitalize"
                    options={[
                        { value: 'week', label: 'week' },
                        { value: 'month', label: 'month' },
                        { value: 'quarter', label: 'quarter' },
                    ]}
                />
                <SegmentedTabs<'timeline' | 'table'>
                    label="Timeline view"
                    mode="group"
                    value={view}
                    onChange={setView}
                    className="[&_button]:capitalize"
                    options={[
                        { value: 'timeline', label: 'timeline' },
                        { value: 'table', label: 'table' },
                    ]}
                />
            </div>
        </div>
    );
}
