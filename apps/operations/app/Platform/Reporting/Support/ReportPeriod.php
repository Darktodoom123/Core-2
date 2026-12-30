<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Support;

use App\Shared\Time\ManilaWeek;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use InvalidArgumentException;

/** The days a report covers: whole Manila days, first and last included (FR-RPT-001). */
final readonly class ReportPeriod
{
    public const TIMEZONE = ManilaWeek::TIMEZONE;

    public const MAX_DAYS = 366;

    /**
     * @param  CarbonImmutable  $from  first day, 00:00 Manila
     * @param  CarbonImmutable  $to  last day, 00:00 Manila
     */
    private function __construct(public CarbonImmutable $from, public CarbonImmutable $to) {}

    public static function thisWeek(): self
    {
        return self::ofWeek(ManilaWeek::fromDate(null));
    }

    public static function ofWeek(ManilaWeek $week): self
    {
        return new self($week->start, $week->start->addDays(6));
    }

    /** Both days as `Y-m-d`; without either one, this week. */
    public static function fromDates(?string $from, ?string $to): self
    {
        if ($from === null || $to === null) {
            return self::thisWeek();
        }

        $period = new self(self::day($from), self::day($to));
        if ($period->to->lt($period->from) || $period->days() > self::MAX_DAYS) {
            throw new InvalidArgumentException('A report covers 1 to '.self::MAX_DAYS.' days.');
        }

        return $period;
    }

    /** @param array<string, mixed> $filters stored export filters (`date_from`, `date_to`) */
    public static function fromFilters(array $filters): self
    {
        $from = $filters['date_from'] ?? null;
        $to = $filters['date_to'] ?? null;

        return self::fromDates(is_string($from) ? $from : null, is_string($to) ? $to : null);
    }

    /**
     * The filters with both days: without them, the week the moment falls in.
     *
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public static function fillDays(array $filters, CarbonInterface $askedAt): array
    {
        if (is_string($filters['date_from'] ?? null) && is_string($filters['date_to'] ?? null)) {
            return $filters;
        }
        $week = self::ofWeek(ManilaWeek::containing($askedAt));

        return [...$filters, 'date_from' => $week->from->toDateString(), 'date_to' => $week->to->toDateString()];
    }

    /** 00:00 Manila of a `Y-m-d` day. */
    public static function day(string $date): CarbonImmutable
    {
        return CarbonImmutable::parse($date, self::TIMEZONE)->startOfDay();
    }

    public function days(): int
    {
        return (int) round($this->from->diffInDays($this->to)) + 1;
    }

    public function previous(): self
    {
        return new self($this->from->subDays($this->days()), $this->from->subDay());
    }

    public function startUtc(): CarbonImmutable
    {
        return $this->from->utc();
    }

    /** The first moment after the period. */
    public function endUtc(): CarbonImmutable
    {
        return $this->to->addDay()->utc();
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} first and last second, as stored (UTC) */
    public function utcRange(): array
    {
        return [$this->startUtc(), $this->endUtc()->subSecond()];
    }

    /** The Manila day a stored moment falls on. */
    public static function dayOf(CarbonInterface $moment): string
    {
        return CarbonImmutable::instance($moment)->setTimezone(self::TIMEZONE)->toDateString();
    }

    public function isThisWeek(): bool
    {
        $week = self::thisWeek();

        return $this->from->equalTo($week->from) && $this->to->equalTo($week->to);
    }

    public function label(): string
    {
        return $this->from->equalTo($this->to)
            ? $this->from->format('M j, Y')
            : $this->from->format($this->from->year === $this->to->year ? 'M j' : 'M j, Y').' – '.$this->to->format('M j, Y');
    }

    /** @return array{from: string, to: string, label: string, days: int, timezone: string, is_this_week: bool} */
    public function toArray(): array
    {
        return [
            'from' => $this->from->toDateString(),
            'to' => $this->to->toDateString(),
            'label' => $this->label(),
            'days' => $this->days(),
            'timezone' => self::TIMEZONE,
            'is_this_week' => $this->isThisWeek(),
        ];
    }

    /** @param array<string, string> $query */
    public function reportHref(string $report, array $query = []): string
    {
        return '/?'.http_build_query([
            'view' => 'reports',
            'report' => $report,
            'from' => $this->from->toDateString(),
            'to' => $this->to->toDateString(),
            ...$query,
        ]);
    }
}
