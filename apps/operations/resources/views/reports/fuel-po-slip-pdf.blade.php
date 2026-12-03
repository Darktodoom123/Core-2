@php
    use App\Platform\Reporting\Pdf\ReportFormat as F;

    $approverName = $fuelRequest->poIssuer?->name
        ?? $fuelRequest->verifier?->name
        ?? $fuelRequest->approver?->name;
    $assetDisplay = $fuelRequest->asset !== null
        ? trim($fuelRequest->asset->code.' — '.$fuelRequest->asset->name)
        : F::EMPTY;
    $plateNumber = $fuelRequest->asset?->registration_number;
    $jobDisplay = $fuelRequest->job !== null
        ? trim($fuelRequest->job->reference.($fuelRequest->job->title ? ' · '.$fuelRequest->job->title : ''))
        : F::EMPTY;
    $stationDisplay = $fuelRequest->authorized_station_name
        .($fuelRequest->authorized_station_code ? ' ('.$fuelRequest->authorized_station_code.')' : '');
    $poExpired = $isExpired ?? $fuelRequest->isPoExpired();
    $poLogged = $isLogged ?? ($fuelRequest->status === \App\Modules\Fuel\Enums\FuelRequestStatus::Logged);
    $poLoggedPastExpiry = $wasLoggedAfterExpiry ?? (
        $poLogged
        && $fuelRequest->po_expires_at !== null
        && $fuelRequest->relationLoaded('logs')
        && $fuelRequest->logs->contains(function ($log) use ($fuelRequest): bool {
            if (is_string($log->anomaly_reason) && str_contains($log->anomaly_reason, 'PO expired at logging')) {
                return true;
            }

            $effectiveTime = $log->dispensed_at ?? $log->recorded_at;

            return $effectiveTime !== null && $effectiveTime->gt($fuelRequest->po_expires_at);
        })
    );
    $statusBadgeLabel = $poExpired
        ? 'EXPIRED'
        : ($poLoggedPastExpiry ? 'LOGGED (PAST EXPIRY)' : strtoupper($fuelRequest->status->label()));
    $isDangerStatus = $poExpired || $poLoggedPastExpiry;
@endphp
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{{ $title }}</title>
@include('reports.partials.pdf-styles')
</head>
<body>
<table>
    <tr>
        <td>
            <div class="eyebrow">Alibaton Corporation · Petron Partner Fuel PO Slip</div>
            <h1>{{ $fuelRequest->po_number }}</h1>
            <div class="subtitle">Request Ref: {{ $fuelRequest->reference }}</div>
            @if ($fuelRequest->external_po_number)
                <div class="muted">External / Accounting PO #: {{ $fuelRequest->external_po_number }}</div>
            @endif
        </td>
        <td style="text-align:right; vertical-align:top">
            <span class="status"{{ $isDangerStatus ? ' style="border-color:#b42318; color:#b42318;"' : '' }}>{{ $statusBadgeLabel }}</span><br>
            <div class="muted" style="font-size:7pt; margin-top:4pt">{{ config('app.name') }}</div>
            <div class="muted" style="font-size:7pt">Times in Asia/Manila</div>
        </td>
    </tr>
</table>

@if ($poExpired)
    <div style="margin:8pt 0; padding:6pt 8pt; border:1.5pt solid #b42318; background:#fef3f2; color:#b42318; font-weight:bold; font-size:9pt; text-align:center;">
        EXPIRED - DO NOT DISPENSE (Audit / Reconciliation Copy Only)
    </div>
@elseif ($poLoggedPastExpiry)
    <div style="margin:8pt 0; padding:6pt 8pt; border:1.5pt solid #b42318; background:#fef3f2; color:#b42318; font-weight:bold; font-size:9pt; text-align:center;">
        LOGGED PAST PO EXPIRY - ALREADY FULFILLED · DO NOT DISPENSE (Audit / Reconciliation Copy Only)
    </div>
@elseif ($poLogged)
    <div style="margin:8pt 0; padding:6pt 8pt; border:1pt solid #475467; background:#f8fafc; color:#344054; font-weight:bold; font-size:9pt; text-align:center;">
        ALREADY FULFILLED (LOGGED) - DO NOT DISPENSE (Audit / Reconciliation Copy Only)
    </div>
@endif

<h2>Authorization details</h2>
<table class="facts">
    <tr>
        <td colspan="2">
            <div class="label">Authorized Petron Branch</div>
            <div class="value">{{ F::text($stationDisplay) }}</div>
        </td>
        <td>
            <div class="label">Valid Until (Asia/Manila)</div>
            <div class="value">{{ F::dateTime($fuelRequest->po_expires_at) }}</div>
        </td>
    </tr>
    <tr>
        <td>
            <div class="label">Fuel Type</div>
            <div class="value">{{ ucfirst($fuelRequest->fuel_type) }}</div>
        </td>
        <td>
            <div class="label">Maximum Authorized Volume</div>
            <div class="value">{{ F::number($fuelRequest->quantity_litres, 2, ' L') }}</div>
        </td>
        <td>
            <div class="label">PO Issued At</div>
            <div class="value">{{ F::dateTime($fuelRequest->po_issued_at) }}</div>
        </td>
    </tr>
</table>

<h2>Fleet &amp; assignment</h2>
<table class="facts">
    <tr>
        <td>
            <div class="label">Operator</div>
            <div class="value">{{ F::text($fuelRequest->requester?->name) }}</div>
        </td>
        <td>
            <div class="label">Asset Code &amp; Unit</div>
            <div class="value">{{ $assetDisplay }}</div>
        </td>
        <td>
            <div class="label">Plate / Registration No.</div>
            <div class="value">{{ F::text($plateNumber) }}</div>
        </td>
    </tr>
    <tr>
        <td colspan="2">
            <div class="label">Dispatch Job Reference</div>
            <div class="value">{{ $jobDisplay }}</div>
        </td>
        <td>
            <div class="label">Authorized By</div>
            <div class="value">{{ F::text($approverName) }}</div>
        </td>
    </tr>
</table>

@if ($fuelRequest->purpose)
    <h2>Operational purpose</h2>
    <div class="body-text">{{ $fuelRequest->purpose }}</div>
@endif

<h2>Station verification &amp; sign-off</h2>
<div class="muted" style="font-size:7.5pt; margin-bottom:4pt">
    Valid only for the listed asset, fuel type, branch, and maximum volume shown above. Present official Petron sales invoice / receipt for fleet reconciliation.
</div>
<table class="signatures">
    <tr>
        <td class="line" style="width:30%">Operator — {{ F::text($fuelRequest->requester?->name) }}</td>
        <td class="gap" style="width:5%"></td>
        <td class="line" style="width:30%">Petron Station Attendant / Cashier</td>
        <td class="gap" style="width:5%"></td>
        <td class="line" style="width:30%">Authorized By — {{ F::text($approverName) }}</td>
    </tr>
</table>

<div class="muted" style="margin-top:10pt; font-size:7pt">
    Generated {{ F::dateTime(now()) }} (Asia/Manila) · {{ $fuelRequest->po_number }} · {{ $fuelRequest->reference }}
</div>
</body>
</html>
