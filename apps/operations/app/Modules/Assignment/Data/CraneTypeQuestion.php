<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Data;

use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Shared\Assets\Models\OperationalAsset;

/**
 * One thing a manager has to have checked: that a person may operate the cranes
 * of a job which their certificates do not name (BR-ASG-009).
 *
 * @phpstan-import-type CraneOperator from CraneTypeState
 */
final readonly class CraneTypeQuestion
{
    /**
     * @param  non-empty-list<CraneOperator>  $people  whose confirmation answers it; one person for a mismatch
     * @param  list<string>  $jobTypes
     * @param  list<string>  $assetCodes
     */
    private function __construct(
        public array $people,
        public array $jobTypes,
        public array $assetCodes,
        public bool $isMismatch,
        private bool $isOneUnit = false,
    ) {}

    /** @param  CraneOperator  $operator */
    public static function mismatch(array $operator, CraneTypeState $state): self
    {
        return new self([$operator], $state->jobTypes, $state->codes($state->jobTypes), true);
    }

    /** @param  non-empty-list<CraneOperator>  $people */
    public static function notCovered(string $type, array $people, CraneTypeState $state): self
    {
        return new self($people, [$type], $state->codes([$type]), false);
    }

    /**
     * The same question about one unit a person operates, or null when their
     * certificates name it, name nothing or it has no crane type.
     *
     * @param  CraneOperator  $operator
     */
    public static function forUnit(array $operator, OperationalAsset $asset): ?self
    {
        $type = CraneTypeCheck::ofAsset($asset->kind, $asset->subtype);

        return $type !== null && CraneTypeCheck::compare($operator['types'], [$type]) === 'mismatch'
            ? new self([$operator], [$type], [$asset->code], true, isOneUnit: true)
            : null;
    }

    public function craneType(): string
    {
        return CraneTypeCheck::key($this->jobTypes);
    }

    public function errorKey(): string
    {
        return "crane_type_confirmations.{$this->people[0]['user_id']}.{$this->craneType()}";
    }

    public function sentence(): string
    {
        [$person] = $this->people;

        return $this->isMismatch
            ? sprintf(
                "%s's certificate names %s; this job is for %s. Tick that you checked they may operate it.",
                $person['name'], CraneTypeCheck::describe($person['types']), CraneTypeCheck::describe($this->jobTypes),
            )
            : sprintf(
                'No crane operator on this job has a certificate that names %s. Tick that you checked %s may operate it.',
                CraneTypeCheck::describe($this->jobTypes), $person['name'],
            );
    }

    /** The picker's words. */
    public function message(): string
    {
        return $this->isMismatch
            ? CraneTypeCheck::mismatchMessage($this->people[0]['types'], $this->jobTypes)
            : sprintf('No certificate on this job names %s.', CraneTypeCheck::describe($this->jobTypes));
    }

    public function summary(): string
    {
        return $this->isMismatch
            ? sprintf(
                "%s's certificate names %s; this job is for %s",
                $this->people[0]['name'], CraneTypeCheck::describe($this->people[0]['types']), CraneTypeCheck::describe($this->jobTypes),
            )
            : sprintf('No certificate on this job names %s', CraneTypeCheck::describe($this->jobTypes));
    }

    /** A mismatch needs the same cranes confirmed; one type or unit is also covered by a wider confirmation. */
    public function isAnsweredBy(RecordedCraneTypeConfirmation $confirmation): bool
    {
        return $this->isMismatch && ! $this->isOneUnit
            ? $confirmation->isFor($this->people[0], $this->jobTypes)
            : array_any($this->people, fn (array $person): bool => $confirmation->covers($person, $this->jobTypes[0]));
    }

    /**
     * The person a manager confirmed for this, or null.
     *
     * @param  list<array{user_id: int, crane_type: string}>  $confirmations
     * @return CraneOperator|null
     */
    public function answeredBy(array $confirmations): ?array
    {
        foreach ($this->people as $person) {
            if (in_array(['user_id' => $person['user_id'], 'crane_type' => $this->craneType()], $confirmations, true)) {
                return $person;
            }
        }

        return null;
    }
}
