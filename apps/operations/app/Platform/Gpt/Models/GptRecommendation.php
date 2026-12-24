<?php

namespace App\Platform\Gpt\Models;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int|null $retry_of_id
 * @property string $purpose
 * @property string $context_hash
 * @property string|null $automation_hash
 * @property array<string, mixed>|null $input_references
 * @property array<string, mixed>|null $recommendation
 * @property array<string, mixed>|null $conflicts
 * @property string $model
 * @property GptRecommendationStatus $status
 * @property Carbon|null $decided_at
 * @property Carbon|null $expires_at
 * @property Carbon|null $generated_at
 * @property int|null $latency_ms
 * @property Carbon|null $purge_at
 * @property array<string, mixed>|null $usage
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class GptRecommendation extends Model
{
    public const int STUCK_PENDING_AFTER_SECONDS = 180;

    protected $fillable = [
        'subject_type',
        'subject_id',
        'requested_by',
        'retry_of_id',
        'purpose',
        'context_hash',
        'automation_hash',
        'input_references',
        'recommendation',
        'conflicts',
        'model',
        'status',
        'decided_by',
        'decided_at',
        'prompt_summary',
        'response_summary',
        'usage',
        'expires_at',
        'cost_usd',
        'error_message',
        'generated_at',
        'latency_ms',
        'purge_at',
    ];

    protected function casts(): array
    {
        return [
            'input_references' => 'array',
            'recommendation' => 'array',
            'conflicts' => 'array',
            'usage' => 'array',
            'decided_at' => 'datetime',
            'expires_at' => 'datetime',
            'generated_at' => 'datetime',
            'purge_at' => 'datetime',
            'latency_ms' => 'integer',
            'cost_usd' => 'decimal:4',
            'status' => GptRecommendationStatus::class,
        ];
    }

    /** @return MorphTo<Model, $this> */
    public function subject(): MorphTo
    {
        return $this->morphTo();
    }

    /** @return BelongsTo<User, $this> */
    public function requestedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    /** @return BelongsTo<User, $this> */
    public function decidedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'decided_by');
    }

    /** A resource suggestion for this dispatch, as opposed to a blocker option list. */
    public function isDispatchSuggestionFor(DispatchJob $job): bool
    {
        return $this->purpose === 'dispatch_assignment'
            && in_array($this->subject_type, [DispatchJob::class, $job->getMorphClass()], true)
            && (int) $this->subject_id === (int) $job->id;
    }

    public function isExpired(): bool
    {
        return $this->expires_at !== null && $this->expires_at->isPast();
    }

    public function isPending(): bool
    {
        return in_array($this->status, [GptRecommendationStatus::Draft, GptRecommendationStatus::Processing, GptRecommendationStatus::PendingReview], true);
    }

    public function isStuckPending(): bool
    {
        if (! in_array($this->status, [GptRecommendationStatus::Draft, GptRecommendationStatus::Processing], true)) {
            return false;
        }

        $timestamp = $this->updated_at ?? $this->created_at;
        if ($timestamp === null) {
            return false;
        }

        return $timestamp->lte(now()->subSeconds((int) config('services.openai.pending_timeout_seconds', self::STUCK_PENDING_AFTER_SECONDS)));
    }

    public function isAccepted(): bool
    {
        return $this->status === GptRecommendationStatus::Accepted;
    }

    public function isRejected(): bool
    {
        return $this->status === GptRecommendationStatus::Rejected;
    }

    public function isStale(string $currentHash): bool
    {
        return $this->isExpired() || $this->context_hash !== $currentHash;
    }
}
