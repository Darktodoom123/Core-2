<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $peer
 * @property string $idempotency_key
 * @property string $action_name
 * @property string $payload_hash
 * @property string $status
 * @property int $response_code
 * @property array<string, mixed>|null $response_payload
 * @property string|null $request_id
 * @property Carbon $expires_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class IntegrationIdempotencyKeyRecord extends Model
{
    protected $table = 'integration_idempotency_keys';

    protected $fillable = [
        'peer',
        'idempotency_key',
        'action_name',
        'payload_hash',
        'status',
        'response_code',
        'response_payload',
        'request_id',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'response_code' => 'integer',
            'response_payload' => 'array',
            'expires_at' => 'datetime',
        ];
    }
}
