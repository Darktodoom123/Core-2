<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Data\CraneTypeQuestion;
use App\Modules\Assignment\Data\CraneTypeState;
use App\Modules\Assignment\Data\RecordedCraneTypeConfirmation;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\UnitLink;
use Illuminate\Support\Collection;

/**
 * Which saved crane operators have certificates that name other cranes, with
 * what the activation dialog sends to confirm them (BR-ASG-009).
 *
 * @phpstan-import-type CraneOperator from CraneTypeState
 *
 * @phpstan-type ConfirmedBy array{name: string, at: string|null}|null
 * @phpstan-type CraneTypeCaution array{user_id: int, name: string, code: 'crane_type_mismatch'|'crane_type_not_covered', severity: 'warning', message: string, summary: string, crane_type: string, certificate_names: list<string>, confirmed_by: ConfirmedBy, people?: list<array{user_id: int, name: string}>}
 */
final class CraneTypeCautions
{
    public function __construct(private readonly CraneTypeConfirmations $confirmations) {}

    /**
     * Only for someone who sees the whole crew: a type is uncovered only when
     * nobody at all names it.
     *
     * @return list<CraneTypeCaution>
     */
    public function for(DispatchJob $job, User $viewer): array
    {
        if (! $viewer->can(PermissionName::AssignmentsViewAll->value)) {
            return [];
        }

        $state = CraneTypeState::ofLoaded($job);
        $questions = [...$this->confirmations->open($state, collect()), ...$this->linkedToOtherCranes($job, $state)];
        if ($questions === []) {
            return [];
        }

        $recorded = $this->confirmations->recorded($job);

        return array_map(static fn (CraneTypeQuestion $question): array => self::caution($question, $recorded), $questions);
    }

    /**
     * On a job with several crane types a person can match the job and still be
     * linked to a crane their certificates do not name.
     *
     * @return list<CraneTypeQuestion>
     */
    private function linkedToOtherCranes(DispatchJob $job, CraneTypeState $state): array
    {
        if (! $job->status->isPostActivation() || count($state->jobTypes) < 2) {
            return [];
        }

        $operators = array_column($state->operators, null, 'user_id');
        $links = UnitLink::query()->open()
            ->where('dispatch_job_id', $job->id)
            ->whereIn('user_id', array_keys($operators))
            ->with('asset')
            ->orderBy('id')
            ->get();
        $questions = [];
        foreach ($links as $link) {
            $question = CraneTypeQuestion::forUnit($operators[$link->user_id], $link->asset);
            if ($question !== null && CraneTypeCheck::compare($operators[$link->user_id]['types'], $state->jobTypes) === 'match') {
                $questions[] = $question;
            }
        }

        return $questions;
    }

    /**
     * @param  Collection<int, RecordedCraneTypeConfirmation>  $recorded
     * @return CraneTypeCaution
     */
    private static function caution(CraneTypeQuestion $question, Collection $recorded): array
    {
        [$person] = $question->people;
        $confirmation = $recorded->first(static fn (RecordedCraneTypeConfirmation $confirmation): bool => $question->isAnsweredBy($confirmation));
        $caution = [
            'user_id' => $person['user_id'],
            'name' => $person['name'],
            'code' => $question->isMismatch ? 'crane_type_mismatch' : 'crane_type_not_covered',
            'severity' => 'warning',
            'message' => $question->message(),
            'summary' => $question->summary(),
            'crane_type' => $question->craneType(),
            'certificate_names' => $person['names'],
            'confirmed_by' => $confirmation === null ? null : ['name' => $confirmation->confirmedBy, 'at' => $confirmation->confirmedAt],
        ];

        return $question->isMismatch ? $caution : [
            ...$caution,
            'people' => array_map(static fn (array $one): array => ['user_id' => $one['user_id'], 'name' => $one['name']], $question->people),
        ];
    }
}
