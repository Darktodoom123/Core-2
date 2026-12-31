<?php

namespace App\Modules\Dispatch\Enums;

enum DispatchStatus: string
{
    case Draft = 'draft';
    case PendingApproval = 'pending_approval';
    case Scheduled = 'scheduled';
    case Dispatched = 'dispatched';
    case Accepted = 'accepted';
    case EnRoute = 'en_route';
    case Arrived = 'arrived';
    case Working = 'working';
    case Completed = 'completed';
    case Cancelled = 'cancelled';

    public function label(): string
    {
        return match ($this) {
            self::Draft => 'Draft',
            self::PendingApproval => 'Pending approval',
            self::Scheduled => 'Scheduled',
            self::Dispatched => 'Dispatched',
            self::Accepted => 'Accepted',
            self::EnRoute => 'En route',
            self::Arrived => 'Arrived',
            self::Working => 'Working',
            self::Completed => 'Completed',
            self::Cancelled => 'Cancelled',
        };
    }

    public function isTerminal(): bool
    {
        return match ($this) {
            self::Completed, self::Cancelled => true,
            default => false,
        };
    }

    /** Resources can be added only before activation; a live dispatch changes them by reassignment. */
    public function acceptsNewAssignments(): bool
    {
        return ! $this->isTerminal() && ! $this->isPostActivation();
    }

    /** Crew are released to the job, so any replacement equipment needs full activation clearance. */
    public function isPostActivation(): bool
    {
        return match ($this) {
            self::Dispatched, self::Accepted, self::EnRoute, self::Arrived, self::Working => true,
            default => false,
        };
    }

    /** The crew recorded that it reached the site, and has not finished there. */
    public function isOnSite(): bool
    {
        return $this === self::Arrived || $this === self::Working;
    }

    /**
     * Explicit state transition table for legacy/canonical DispatchJob records.
     *
     * @return list<self>
     */
    public function allowedTransitions(): array
    {
        return match ($this) {
            // Follows Docs/srs/m1-dispatch.md §1.3. PendingApproval and Accepted are
            // legacy (BR-DSP-021): nothing enters them, and accepting is recorded on
            // the assignment, not the job (BR-DSP-041).
            self::Draft => [self::Scheduled, self::Dispatched, self::Cancelled],
            self::PendingApproval => [self::Dispatched, self::Cancelled],
            self::Scheduled => [self::Dispatched, self::Cancelled],
            self::Dispatched => [self::EnRoute, self::Cancelled],
            self::Accepted => [self::EnRoute, self::Cancelled],
            self::EnRoute => [self::Arrived, self::Cancelled],
            self::Arrived => [self::Working, self::Cancelled],
            self::Working => [self::Completed, self::Cancelled],
            self::Completed => [],
            self::Cancelled => [self::Draft],
        };
    }

    public function canTransitionTo(self $target): bool
    {
        return in_array($target, $this->allowedTransitions(), true);
    }

    public function nextFieldStatus(): ?self
    {
        return match ($this) {
            // Accepting is recorded on each crew member's assignment, not the job,
            // so the job moves straight from Dispatched to En Route. Accepted is
            // kept only for jobs that already reached it under the old flow.
            self::Dispatched, self::Accepted => self::EnRoute,
            self::EnRoute => self::Arrived,
            self::Arrived => self::Working,
            self::Working => self::Completed,
            default => null,
        };
    }

    public function fieldActionLabel(): ?string
    {
        return match ($this) {
            self::Dispatched, self::Accepted => 'Start route',
            self::EnRoute => 'Mark arrived',
            self::Arrived => 'Start work',
            self::Working => 'Complete job',
            default => null,
        };
    }
}
