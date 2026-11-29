<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * The one-time `dispatch:reconcile` backfill of legacy dispatch rows into the
 * Dispatch V2 tables was removed, so its run and finding records go with it.
 * Handoffs it created keep their compatibility state; nothing references
 * these tables any more.
 */
return new class extends Migration
{
    /** Dropped child-first so the run foreign key never blocks a drop. */
    private const TABLES = [
        'dispatch_reconciliation_findings',
        'dispatch_reconciliation_runs',
    ];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
    }

    /**
     * Irreversible: reconciliation history is intentionally discarded.
     */
    public function down(): void
    {
        //
    }
};
