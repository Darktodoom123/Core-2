<?php

namespace App\Modules\Fuel\Enums;

enum FuelSource: string
{
    case PetronPartner = 'petron_partner';
    case OnSiteBowser = 'on_site_bowser';
    case OtherRetail = 'other_retail';

    public function label(): string
    {
        return match ($this) {
            self::PetronPartner => 'Petron partner (PO)',
            self::OnSiteBowser => 'On-site bowser / yard',
            self::OtherRetail => 'Other retail station',
        };
    }

    public function shortLabel(): string
    {
        return match ($this) {
            self::PetronPartner => 'Petron PO',
            self::OnSiteBowser => 'On-site bowser',
            self::OtherRetail => 'Other retail',
        };
    }
}
