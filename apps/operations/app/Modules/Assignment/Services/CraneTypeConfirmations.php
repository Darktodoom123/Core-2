<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Services;

use App\Modules\Assignment\Data\CraneTypeQuestion;
use App\Modules\Assignment\Data\CraneTypeState;
use App\Modules\Assignment\Data\RecordedCraneTypeConfirmation;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Modules\Dispatch\Models\DispatchAssignmentOffer;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Collection;
use Illuminate\Validation\ValidationException;

/**
 * Asks a manager to confirm a person whose certificates name other cranes than
 * the job has, and records the answer (BR-ASG-009). It decides nobody's
 * eligibility. Callers hold the job's lock and call `record*` after their write.
 *
 * @phpstan-import-type CraneOperator from CraneTypeState
 *
 * @phpstan-type Confirmation array{user_id: int, crane_type: string}
 * @phpstan-type Answer array{question: CraneTypeQuestion, person: CraneOperator}
 */
final class CraneTypeConfirmations
{
    public const string CONFIRMED = 'dispatch.crane_type_confirmed';

    public const string UNCONFIRMED = 'dispatch.crane_type_unconfirmed';

    public function __construct(private readonly RecordAuditEvent $audit) {}

    /**
     * The job as it will be: what is saved, minus what ends, plus what is picked.
     *
     * @param  list<array{user_id: int, assignment_type: string}>  $personnel
     * @param  list<array{operational_asset_id: int, assignment_type: string}>  $assets
     * @param  list<int>  $endedPersonnelAssignmentIds
     * @param  list<int>  $endedAssetAssignmentIds
     */
    public function afterSave(DispatchJob $job, array $personnel = [], array $assets = [], array $endedPersonnelAssignmentIds = [], array $endedAssetAssignmentIds = []): CraneTypeState
    {
        $savedCrew = $this->savedCrew($job, $endedPersonnelAssignmentIds);
        $pickedCrew = array_values(array_filter(
            $personnel,
            static fn (array $pick): bool => CraneTypeCheck::operatesCrane($pick['assignment_type']),
        ));
        $savedAssets = $job->assetAssignments()
            ->whereNull('active_until')
            ->whereNotIn('id', $endedAssetAssignmentIds)
            ->get(['id', 'operational_asset_id', 'assignment_type'])
            ->map(static fn (DispatchAssetAssignment $saved): array => ['operational_asset_id' => $saved->operational_asset_id, 'assignment_type' => $saved->assignment_type])
            ->all();

        return $this->state($job, $savedCrew, $savedAssets, $pickedCrew, $assets);
    }

    /**
     * The job as it is saved, with the crew and units only an execution plan holds.
     */
    public function current(DispatchJob $job, ?DispatchExecutionAttempt $attempt = null): CraneTypeState
    {
        $plan = $attempt?->planVersions()->latest('version')->latest('id')->first();
        if ($attempt === null || $plan === null) {
            return $this->afterSave($job);
        }

        $offered = $attempt->offers()
            ->where('plan_version_id', $plan->id)
            ->whereIn('assignment_type', CraneTypeCheck::OPERATING_TYPES)
            ->whereIn('status', DispatchAssignmentOfferStatus::openValues())
            ->get(['user_id', 'assignment_type'])
            ->map(static fn (DispatchAssignmentOffer $offer): array => ['user_id' => (int) $offer->user_id, 'assignment_type' => (string) $offer->assignment_type])
            ->all();
        $slotted = $plan->requirementSlots()
            ->where('kind', 'asset')
            ->whereNotNull('operational_asset_id')
            ->get(['operational_asset_id', 'assignment_type']);
        $units = $job->assetAssignments()->whereNull('active_until')->get(['operational_asset_id', 'assignment_type']);

        return $this->state($job, [...$this->savedCrew($job), ...$offered], $units->toBase()->concat($slotted)
            ->unique('operational_asset_id')
            ->map(static fn ($unit): array => ['operational_asset_id' => (int) $unit->operational_asset_id, 'assignment_type' => (string) $unit->assignment_type])
            ->all());
    }

    /**
     * Refuses a save that puts a person with a crane their certificates do not
     * name, unless the manager confirmed it. Ending alone never asks.
     *
     * @param  list<Confirmation>  $confirmations
     * @return list<Answer>
     */
    public function assertSave(DispatchJob $job, CraneTypeState $state, array $confirmations): array
    {
        if ($state->jobTypes === [] || (! $state->craneAdded && ! $state->operatorAdded())) {
            return [];
        }

        $recorded = $this->recorded($job);
        $added = [];
        $saved = [];
        foreach ($state->mismatched() as $operator) {
            $question = CraneTypeQuestion::mismatch($operator, $state);
            $operator['added'] ? $added[] = $question : $saved[] = $question;
        }
        $asked = [...$added, ...($state->craneAdded ? $this->unanswered($saved, $recorded) : [])];

        return $this->answers(
            $asked === [] && $job->status->isPostActivation() ? $this->notCovered($state, $recorded) : $asked,
            $confirmations,
        );
    }

    /**
     * Refuses to send a job while a mismatch, or a crane type nobody's
     * certificate names, has no recorded or given confirmation.
     *
     * @param  list<Confirmation>  $confirmations
     * @return list<Answer>
     */
    public function assertActivation(DispatchJob $job, CraneTypeState $state, array $confirmations): array
    {
        return $this->answers($this->open($state, $this->recorded($job)), $confirmations);
    }

    /**
     * What an approval request keeps of its confirmations.
     *
     * @param  list<Answer>  $answers
     * @return list<array{user_id: int, name: string, crane_type: string, certificate_names: list<string>}>
     */
    public function toRequest(array $answers): array
    {
        return array_map(static fn (array $answer): array => [
            'user_id' => $answer['person']['user_id'],
            'name' => $answer['person']['name'],
            'crane_type' => $answer['question']->craneType(),
            'certificate_names' => $answer['person']['names'],
        ], $answers);
    }

    /**
     * Checks an approved request against today's certificates and cranes. The
     * approver cannot tick for the requester, so what the request does not cover
     * needs a new one.
     *
     * @param  mixed  $requested  absent on requests made before this rule
     * @return list<Answer>
     */
    public function assertApproved(DispatchJob $job, CraneTypeState $state, mixed $requested): array
    {
        $names = array_column($state->operators, 'names', 'user_id');
        $stillTrue = array_values(array_filter(
            is_array($requested) ? $requested : [],
            static fn (mixed $entry): bool => is_array($entry)
                && is_int($entry['user_id'] ?? null)
                && is_string($entry['crane_type'] ?? null)
                && ($names[$entry['user_id']] ?? null) === ($entry['certificate_names'] ?? null),
        ));

        try {
            return $this->assertSave($job, $state, $stillTrue);
        } catch (ValidationException) {
            throw ValidationException::withMessages([
                'approval' => 'This request does not confirm that the crew may operate the cranes on this job. Reject it, then send a new request.',
            ]);
        }
    }

    /**
     * What nobody has confirmed yet.
     *
     * @param  Collection<int, RecordedCraneTypeConfirmation>  $recorded
     * @return list<CraneTypeQuestion>
     */
    public function open(CraneTypeState $state, Collection $recorded): array
    {
        $unconfirmed = $this->unanswered(
            array_map(static fn (array $operator): CraneTypeQuestion => CraneTypeQuestion::mismatch($operator, $state), $state->mismatched()),
            $recorded,
        );

        return [...$unconfirmed, ...($unconfirmed === [] ? $this->notCovered($state, $recorded) : [])];
    }

    /**
     * @param  list<string>  $actions
     * @return Collection<int, RecordedCraneTypeConfirmation>
     */
    public function recorded(DispatchJob $job, array $actions = [self::CONFIRMED]): Collection
    {
        return AuditEvent::query()
            ->with('actor:id,name')
            ->where('subject_type', $job->getMorphClass())
            ->where('subject_id', $job->getKey())
            ->whereIn('action', $actions)
            ->latest('id')
            ->get(['id', 'actor_id', 'after', 'occurred_at'])
            ->toBase()
            ->map(RecordedCraneTypeConfirmation::fromEvent(...));
    }

    /**
     * @param  list<CraneTypeQuestion>  $questions
     * @param  Collection<int, RecordedCraneTypeConfirmation>  $recorded
     * @return list<CraneTypeQuestion>
     */
    private function unanswered(array $questions, Collection $recorded): array
    {
        return array_values(array_filter(
            $questions,
            static fn (CraneTypeQuestion $question): bool => ! $recorded->contains($question->isAnsweredBy(...)),
        ));
    }

    /**
     * @param  list<Answer>  $answers
     * @param  array<string, mixed>  $facts
     */
    public function recordConfirmed(User $confirmedBy, DispatchJob $job, array $answers, string $path, array $facts = []): void
    {
        foreach ($answers as ['question' => $question, 'person' => $person]) {
            $this->audit->handle($confirmedBy, $job, self::CONFIRMED, null, [
                ...self::facts($question, $person), 'path' => $path, 'version' => $job->version, ...$facts,
            ]);
        }
    }

    /**
     * For ways to change a job that cannot ask: the phone and the v2 API. The
     * dispatch page shows the same thing to the managers.
     */
    public function recordUnconfirmed(User $actor, DispatchJob $job, CraneTypeState $state, string $path): void
    {
        foreach ($this->open($state, $this->recorded($job)) as $question) {
            $this->audit->handle($actor, $job, self::UNCONFIRMED, null, [
                ...self::facts($question, $question->isMismatch ? $question->people[0] : null), 'path' => $path, 'version' => $job->version,
            ]);
        }
    }

    /**
     * A person who accepts an offer on a job that is already sent joins it after
     * activation asked. Sending may have recorded the same mismatch before.
     */
    public function recordAcceptedOffer(User $actor, DispatchJob $job, DispatchExecutionAttempt $attempt): void
    {
        if (! $job->status->isPostActivation()) {
            return;
        }

        $state = $this->current($job, $attempt);
        $own = array_values(array_filter($state->mismatched(), static fn (array $operator): bool => $operator['user_id'] === (int) $actor->getKey()));
        $questions = array_map(static fn (array $operator): CraneTypeQuestion => CraneTypeQuestion::mismatch($operator, $state), $own);
        foreach ($this->unanswered($questions, $this->recorded($job, [self::CONFIRMED, self::UNCONFIRMED])) as $question) {
            $this->audit->handle($actor, $job, self::UNCONFIRMED, null, [
                ...self::facts($question, $question->people[0]), 'path' => 'offer_accept', 'version' => $job->version,
            ]);
        }
    }

    /**
     * A person linked themselves to one unit; the job may have other cranes too.
     */
    public function recordUnconfirmedUnit(User $actor, DispatchJob $job, OperationalAsset $asset, string $path): void
    {
        $operator = ['user_id' => (int) $actor->getKey(), 'name' => $actor->name, 'added' => false, 'supervises' => false,
            ...CraneTypeCheck::certificate($actor->personnelCredentials()->get()->toBase(), $job->scheduled_start ?? now())];
        $question = CraneTypeQuestion::forUnit($operator, $asset);
        if ($question === null || $this->unanswered([$question], $this->recorded($job)) === []) {
            return;
        }

        $this->audit->handle($actor, $job, self::UNCONFIRMED, null, [
            ...self::facts($question, $operator), 'path' => $path, 'version' => $job->version,
        ]);
    }

    /**
     * @param  CraneOperator|null  $person
     * @return array{user_id: int|null, certificate_names: list<string>, certificate_types: list<string>, job_crane_types: list<string>, asset_codes: list<string>}
     */
    private static function facts(CraneTypeQuestion $question, ?array $person): array
    {
        return [
            'user_id' => $person['user_id'] ?? null,
            'certificate_names' => $person['names'] ?? [],
            'certificate_types' => $person['types'] ?? [],
            'job_crane_types' => $question->jobTypes,
            'asset_codes' => $question->assetCodes,
        ];
    }

    /**
     * Crane types on the job that no certificate names, nobody leaves open and
     * nobody has confirmed. A lead or foreman counts only when nobody else on
     * the job operates.
     *
     * @param  Collection<int, RecordedCraneTypeConfirmation>  $recorded
     * @return list<CraneTypeQuestion>
     */
    private function notCovered(CraneTypeState $state, Collection $recorded): array
    {
        $operating = array_values(array_filter($state->operators, static fn (array $operator): bool => ! $operator['supervises']));
        $operators = $operating === [] ? $state->operators : $operating;
        $named = array_merge(...array_column($operators, 'types'));
        if ($operators === [] || in_array([], array_column($operators, 'types'), true)) {
            return [];
        }

        return $this->unanswered(
            array_map(
                static fn (string $type): CraneTypeQuestion => CraneTypeQuestion::notCovered($type, $operators, $state),
                CraneTypeCheck::notNamed($state->jobTypes, $named),
            ),
            $recorded,
        );
    }

    /**
     * @param  list<CraneTypeQuestion>  $questions
     * @param  list<Confirmation>  $confirmations
     * @return list<Answer>
     */
    private function answers(array $questions, array $confirmations): array
    {
        $given = array_map(
            static fn (array $confirmation): array => ['user_id' => (int) $confirmation['user_id'], 'crane_type' => (string) $confirmation['crane_type']],
            $confirmations,
        );
        $answers = [];
        $missing = [];
        foreach ($questions as $question) {
            $person = $question->answeredBy($given);
            if ($person === null) {
                $missing[$question->errorKey()] = $question->sentence();
            } else {
                $answers[] = ['question' => $question, 'person' => $person];
            }
        }

        if ($missing !== []) {
            throw ValidationException::withMessages($missing);
        }

        return $answers;
    }

    /**
     * @param  list<int>  $endedAssignmentIds
     * @return list<array{user_id: int, assignment_type: string}>
     */
    private function savedCrew(DispatchJob $job, array $endedAssignmentIds = []): array
    {
        return array_values($job->personnelAssignments()
            ->whereNull('active_until')
            ->whereIn('assignment_type', CraneTypeCheck::OPERATING_TYPES)
            ->whereNotIn('id', $endedAssignmentIds)
            ->get(['id', 'user_id', 'assignment_type'])
            ->map(static fn (DispatchPersonnelAssignment $saved): array => ['user_id' => (int) $saved->user_id, 'assignment_type' => $saved->assignment_type])
            ->all());
    }

    /**
     * @param  list<array{user_id: int, assignment_type: string}>  $savedCrew
     * @param  array<int, array{operational_asset_id: int, assignment_type: string}>  $savedAssets
     * @param  list<array{user_id: int, assignment_type: string}>  $pickedCrew
     * @param  array<int, array{operational_asset_id: int, assignment_type: string}>  $pickedAssets
     */
    private function state(DispatchJob $job, array $savedCrew, array $savedAssets, array $pickedCrew = [], array $pickedAssets = []): CraneTypeState
    {
        $crew = [...$savedCrew, ...$pickedCrew];
        $units = [...$savedAssets, ...$pickedAssets];
        $pickedAssetIds = array_map(intval(...), array_column($pickedAssets, 'operational_asset_id'));

        return CraneTypeState::of(
            $job,
            User::query()->with('personnelCredentials')->whereKey(array_column($crew, 'user_id'))->orderBy('id')->get(['id', 'name'])->toBase(),
            OperationalAsset::query()->withTrashed()->whereKey(array_column($units, 'operational_asset_id'))->orderBy('id')->get(['id', 'code', 'kind', 'subtype'])->toBase(),
            CraneTypeCheck::stillPlanned($job->resource_requirements, array_column($units, 'assignment_type')),
            array_map(intval(...), array_column($pickedCrew, 'user_id')),
            $pickedAssetIds,
            CraneTypeState::supervisorIds($crew),
        );
    }
}
