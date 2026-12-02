<?php

return [
    'partner' => [
        'key' => 'petron',
        'name' => 'Petron',
    ],

    'po' => [
        'prefix' => 'FPO',
        'default_validity_hours' => 48,
        'min_validity_hours' => 4,
        'max_validity_hours' => 168,
    ],

    'stations' => [
        'petron_partner' => [
            ['code' => 'PET-BLG', 'name' => 'Petron Balagtas - MacArthur Hwy'],
            ['code' => 'PET-NLEX-BLG', 'name' => 'Petron NLEX Balagtas / Bocaue'],
            ['code' => 'PET-CLARK', 'name' => 'Petron Clark / Mabalacat'],
            ['code' => 'PET-PORT', 'name' => 'Petron R-10 / Manila North Harbor'],
            ['code' => 'PET-C5-BGC', 'name' => 'Petron C-5 Diego Silang / Taguig'],
            ['code' => 'PET-SLEX-MKT', 'name' => 'Petron SLEX Magallanes / Makati'],
            ['code' => 'PET-MOA', 'name' => 'Petron Macapagal Blvd / Pasay'],
            ['code' => 'PET-BAT', 'name' => 'Petron STAR Tollway / Batangas Port'],
        ],
        'on_site_bowser' => [
            ['code' => 'BWS-YARD', 'name' => 'Alibaton Balagtas Yard Tank'],
            ['code' => 'BWS-MOB-01', 'name' => 'Alibaton Mobile Fuel Bowser'],
            ['code' => 'BWS-SITE', 'name' => 'Project / Client Site Bowser'],
        ],
    ],
];
