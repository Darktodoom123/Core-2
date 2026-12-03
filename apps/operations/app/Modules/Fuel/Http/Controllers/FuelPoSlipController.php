<?php

namespace App\Modules\Fuel\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Reporting\Pdf\PdfDocumentRenderer;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

final class FuelPoSlipController extends Controller
{
    public function show(
        Request $request,
        FuelRequest $fuelRequest,
        PdfDocumentRenderer $renderer,
        RecordAuditEvent $recordAudit,
    ): Response {
        Gate::authorize('view', $fuelRequest);

        $fuelRequest->refresh();

        $isPrintablePetronPo = $fuelRequest->fuel_source === FuelSource::PetronPartner
            && $fuelRequest->po_number !== null
            && in_array($fuelRequest->status, [FuelRequestStatus::Verified, FuelRequestStatus::Logged], true);

        abort_unless(
            $isPrintablePetronPo,
            422,
            'A Petron PO slip is only available for verified or logged Petron partner requests.',
        );

        // Explicitly project only attributes with no contact/credential PII (display name and plate only).
        $fuelRequest->loadMissing([
            'requester:id,name',
            'asset:id,code,name,registration_number',
            'job:id,reference,title',
            'approver:id,name',
            'verifier:id,name',
            'poIssuer:id,name',
            'logs:id,fuel_request_id,dispensed_at,recorded_at,anomaly_reason',
        ]);

        $disposition = $request->boolean('download') ? 'attachment' : 'inline';
        $safePo = preg_replace('/[^A-Za-z0-9\-_]/', '', (string) $fuelRequest->po_number) ?: 'fuel-po-'.$fuelRequest->id;
        $filename = strtolower($safePo).'.pdf';

        $recordAudit->handle(
            actor: $request->user(),
            subject: $fuelRequest,
            action: 'fuel.po_slip_downloaded',
            after: [
                'po_number' => $fuelRequest->po_number,
                'disposition' => $disposition,
            ],
        );

        $isLogged = $fuelRequest->status === FuelRequestStatus::Logged;
        $wasLoggedAfterExpiry = $isLogged
            && $fuelRequest->po_expires_at !== null
            && $fuelRequest->logs->contains(function ($log) use ($fuelRequest): bool {
                if (is_string($log->anomaly_reason) && str_contains($log->anomaly_reason, 'PO expired at logging')) {
                    return true;
                }

                $effectiveTime = $log->dispensed_at ?? $log->recorded_at;

                return $effectiveTime !== null && $effectiveTime->gt($fuelRequest->po_expires_at);
            });

        $title = "Fuel PO Slip {$fuelRequest->po_number}";
        $pdf = $renderer->render(
            view('reports.fuel-po-slip-pdf', [
                'fuelRequest' => $fuelRequest,
                'title' => $title,
                'isExpired' => $fuelRequest->isPoExpired(),
                'isLogged' => $isLogged,
                'wasLoggedAfterExpiry' => $wasLoggedAfterExpiry,
            ])->render(),
            $title,
        );

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => $disposition.'; filename="'.$filename.'"',
            'Cache-Control' => 'no-store, private',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
