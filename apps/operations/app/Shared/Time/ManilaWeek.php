<?php

declare(strict_types=1);

namespace App\Shared\Time;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/** One Monday-Sunday week in Manila time, the week rule every weekly figure uses (FR-AST-006, FR-FUL-020). */
final readonly class ManilaWeek
{
    public const TIMEZONE = 'Asia/Manila';

    private function __construct(public CarbonImmutable $start) {}

    /** The week holding a `Y-m-d` Manila date, or the current week when none is given. */
    public static function fromDate(?string $date): self
    {
        return self::containing($date !== null && $date !== ''
            ? CarbonImmutable::parse($date, self::TIMEZONE)
            : CarbonImmutable::now(self::TIMEZONE));
    }

    public static function containing(CarbonInterface $moment): self
    {
        return new self(CarbonImmutable::instance($moment)
            ->setTimezone(self::TIMEZONE)
            ->startOfWeek(CarbonInterface::MONDAY)
            ->startOfDay());
    }

    public function end(): CarbonImmutable
    {
        return $this->start->addWeek()->subSecond();
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} first and last second of the week, as stored (UTC) */
    public function utcRange(): array
    {
        return [$this->start->utc(), $this->end()->utc()];
    }

    /** @return array{start: string, end: string, previous: string, next: string, label: string, timezone: string} */
    public function toArray(): array
    {
        return [
            'start' => $this->start->toDateString(),
            'end' => $this->end()->toDateString(),
            'previous' => $this->start->subWeek()->toDateString(),
            'next' => $this->start->addWeek()->toDateString(),
            'label' => $this->start->format('M j').' – '.$this->end()->format('M j, Y'),
            'timezone' => self::TIMEZONE,
        ];
    }
}
