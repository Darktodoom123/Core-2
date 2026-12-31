<?php

namespace App\Platform\Reporting\Enums;

enum ReportExportType: string
{
    case JobReports = 'job_reports';
    case Dispatches = 'dispatches';
    case FuelLogs = 'fuel_logs';
    case WeeklyFuelConsumption = 'weekly_fuel_consumption';
    case MaintenanceLogs = 'maintenance_logs';
    case LocationAudit = 'location_audit';
    case SystemAudit = 'system_audit';
    case DailyAccomplishment = 'daily_accomplishment';
    case DispatchOutcomes = 'dispatch_outcomes';
    case OperatorSummary = 'operator_summary';
    case Utilization = 'utilization';
    case Inspections = 'inspections';
    case SosIncidents = 'sos_incidents';
    case DutyHours = 'duty_hours';

    /** @return list<string> */
    public static function requestableValues(): array
    {
        return array_column(self::cases(), 'value');
    }

    public function label(): string
    {
        return match ($this) {
            self::JobReports => 'Completion records',
            self::Dispatches => 'Dispatch Lifecycle Export',
            self::FuelLogs => 'Fuel Logs Export',
            self::WeeklyFuelConsumption => 'Weekly Fuel Consumption Summary',
            self::MaintenanceLogs => 'Fleet Maintenance Export',
            self::LocationAudit => 'Location Audit Export',
            self::SystemAudit => 'System Audit Export',
            self::DailyAccomplishment => 'Daily Accomplishment Report (DAR)',
            self::DispatchOutcomes => 'Dispatch Results Export',
            self::OperatorSummary => 'Operator Summary Export',
            self::Utilization => 'Utilization Export',
            self::Inspections => 'Inspections Export',
            self::SosIncidents => 'SOS Incidents Export',
            self::DutyHours => 'Duty Hours Export',
        };
    }

    public function filenamePrefix(): string
    {
        return match ($this) {
            self::JobReports => 'job-reports-export',
            self::Dispatches => 'dispatches-export',
            self::FuelLogs => 'fuel-logs-export',
            self::WeeklyFuelConsumption => 'weekly-fuel-consumption-export',
            self::MaintenanceLogs => 'maintenance-logs-export',
            self::LocationAudit => 'location-audit-export',
            self::SystemAudit => 'system-audit-export',
            self::DailyAccomplishment => 'daily-accomplishment-report-export',
            self::DispatchOutcomes => 'dispatch-results-export',
            self::OperatorSummary => 'operator-summary-export',
            self::Utilization => 'utilization-export',
            self::Inspections => 'inspections-export',
            self::SosIncidents => 'sos-incidents-export',
            self::DutyHours => 'duty-hours-export',
        };
    }

    /** Totals of a period: both days or neither (this week), at most 366 days. The others are plain logs. */
    public function coversPeriod(): bool
    {
        return in_array($this, [self::WeeklyFuelConsumption, self::DispatchOutcomes, self::OperatorSummary, self::Utilization], true);
    }

    /** @return list<string> the filters this export can be narrowed by */
    public function filters(): array
    {
        return ['date_from', 'date_to', ...match ($this) {
            self::FuelLogs, self::WeeklyFuelConsumption => ['fuel_source'],
            self::DispatchOutcomes => ['outcome'],
            self::Utilization, self::Inspections => ['scope'],
            self::DutyHours => ['operator_id', 'flag'],
            default => [],
        }];
    }
}
