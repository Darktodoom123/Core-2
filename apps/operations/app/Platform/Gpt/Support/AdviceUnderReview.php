<?php

namespace App\Platform\Gpt\Support;

/**
 * The advice whose own option is being saved in this request. Its outcome is
 * recorded after the save, so the dispatch change must not mark it stale first.
 */
final class AdviceUnderReview
{
    private ?int $adviceId = null;

    public function hold(int $adviceId): void
    {
        $this->adviceId = $adviceId;
    }

    public function release(): void
    {
        $this->adviceId = null;
    }

    public function isHeld(int $adviceId): bool
    {
        return $this->adviceId === $adviceId;
    }
}
