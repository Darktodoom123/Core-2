<?php

namespace App\Platform\Reporting\Models;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Support\ReportPeriod;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property int $user_id
 * @property ReportExportType $export_type
 * @property string $format
 * @property ReportExportStatus $status
 * @property array<string, mixed>|null $filters
 * @property array<string, mixed>|null $authorization_snapshot
 * @property string|null $file_path
 * @property int|null $file_size_bytes
 * @property int|null $row_count
 * @property int $generation_attempts
 * @property string|null $error_message
 * @property Carbon|null $expires_at
 * @property Carbon|null $download_expires_at
 * @property Carbon|null $purge_at
 * @property Carbon|null $started_at
 * @property Carbon|null $completed_at
 * @property User $user
 */
class ReportExport extends Model
{
    use HasUuids;

    protected $fillable = [
        'id',
        'user_id',
        'export_type',
        'format',
        'status',
        'generation_attempts',
        'filters',
        'authorization_snapshot',
        'request_fingerprint',
        'file_path',
        'mime_type',
        'checksum_sha256',
        'file_size_bytes',
        'row_count',
        'error_message',
        'expires_at',
        'download_expires_at',
        'purge_at',
        'started_at',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'export_type' => ReportExportType::class,
            'status' => ReportExportStatus::class,
            'filters' => 'array',
            'authorization_snapshot' => 'array',
            'file_size_bytes' => 'integer',
            'row_count' => 'integer',
            'generation_attempts' => 'integer',
            'expires_at' => 'datetime',
            'download_expires_at' => 'datetime',
            'purge_at' => 'datetime',
            'started_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * The filters the file is made with. A file about a period always has both days: they are
     * stored when it is asked for, and older requests without them cover the week they were asked in.
     *
     * @return array<string, mixed>
     */
    public function resolvedFilters(): array
    {
        $filters = $this->filters ?? [];

        return $this->export_type->coversPeriod() ? ReportPeriod::fillDays($filters, $this->created_at ?? now()) : $filters;
    }

    /** The days the file covers, in words. A plain log without days covers all of them. */
    public function periodLabel(): string
    {
        $filters = $this->resolvedFilters();
        $from = $filters['date_from'] ?? null;
        $to = $filters['date_to'] ?? null;

        return match (true) {
            is_string($from) && is_string($to) => ReportPeriod::fromDates($from, $to)->label(),
            is_string($from) => 'From '.ReportPeriod::day($from)->format('M j, Y'),
            is_string($to) => 'Up to '.ReportPeriod::day($to)->format('M j, Y'),
            default => 'All dates',
        };
    }

    public function isExpired(): bool
    {
        return $this->status === ReportExportStatus::Expired
            || (($this->download_expires_at ?? $this->expires_at) !== null
                && ($this->download_expires_at ?? $this->expires_at)->isPast());
    }

    public function isDownloadable(): bool
    {
        return $this->status === ReportExportStatus::Completed
            && ! $this::isExpired()
            && $this->file_path !== null;
    }

    /**
     * @param  Builder<ReportExport>  $query
     * @return Builder<ReportExport>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->can(PermissionName::ReportsExport->value) || $user->can(PermissionName::ReportsViewAll->value)) {
            return $query;
        }

        return $query->where('user_id', $user->id);
    }
}
