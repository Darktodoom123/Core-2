<?php

declare(strict_types=1);

use App\Modules\Assignment\Support\CraneTypeCheck;
use App\Modules\Assignment\Support\CredentialSummary;

test('a certificate names a crane type only when its words say so', function (?string $name, array $types): void {
    expect(CraneTypeCheck::namedIn($name))->toBe($types);
})->with([
    ['TESDA NC-II Heavy Equipment Operator (Tower Crane)', [CraneTypeCheck::TOWER]],
    ['tower_crane_operation', [CraneTypeCheck::TOWER]],
    ['Towercrane operator', [CraneTypeCheck::TOWER]],
    ['Crane Operator (Tower)', [CraneTypeCheck::TOWER]],
    ['Hammerhead crane', [CraneTypeCheck::TOWER]],
    ['Topless crane operation', [CraneTypeCheck::TOWER]],
    ['mobile_crane', [CraneTypeCheck::MOBILE]],
    ['TESDA NC-II Heavy Equipment Operator (Crawler Crane)', [CraneTypeCheck::CRAWLER]],
    ['Rough-terrain crane', [CraneTypeCheck::ROUGH_TERRAIN]],
    ['All Terrain Crane', [CraneTypeCheck::MOBILE]],
    ['Truck-mounted crane', [CraneTypeCheck::TRUCK]],
    ['Truck Crane NC II', [CraneTypeCheck::TRUCK]],
    ['Boom Truck Operation', [CraneTypeCheck::TRUCK]],
    ['Heavy Equipment Operation (Truck Mounted Crane) NC III', [CraneTypeCheck::TRUCK]],
    ['Heavy Equipment Operation (Rough Terrain Crane) NC III', [CraneTypeCheck::ROUGH_TERRAIN]],
    ['HEO - Crawler Crane NC III', [CraneTypeCheck::CRAWLER]],
    ['Truck-mounted and Crawler Crane', [CraneTypeCheck::CRAWLER, CraneTypeCheck::TRUCK]],
    ['Mobile Crane Operator, Mobile Crawler Crane', [CraneTypeCheck::CRAWLER]],
    ['Gantry Crane', [CraneTypeCheck::OTHER]],
    ['Overhead crane operation', [CraneTypeCheck::OTHER]],
    ['Bridge Crane', [CraneTypeCheck::OTHER]],
    ['Tower and Mobile Crane', [CraneTypeCheck::MOBILE, CraneTypeCheck::TOWER]],
    ['Tower/Gantry Crane', [CraneTypeCheck::OTHER, CraneTypeCheck::TOWER]],
    ['Heavy Equipment Operator (Mobile)', []],
    ['Heavy Crane NC-II', []],
    ['TESDA Heavy Crane NC II (50T+ Hydraulic)', []],
    ['Luffing crane', []],
    ['TESDA NC II', []],
    ['professional', []],
    ['All cranes', []],
    ['Towr crane', []],
    ['Tower crain', []],
    ['Crane operator, not tower', []],
    ['Cranes except tower', []],
    ['Crane (excluding mobile)', []],
    ['Non-tower crane', []],
    ['Tower Crane Rigger', []],
    ['Tower Crane Rigging', []],
    ['Mobile crane signal person', []],
    ['Tower Crane Signalman', []],
    ['Tower Crane Erection', []],
    ['Tower crane maintenance', []],
    ['Mobile Crane Inspector', []],
    ['Crawler Excavator', []],
    ['Crane and Crawler Excavator Operator', []],
    ['Tower Crane and Crawler Excavator', [CraneTypeCheck::TOWER]],
    ['Forklift truck and crane', []],
    ['Crane Operator (excl. mobile)', []],
    ['Mobile Crane Banksman', []],
    ['Mobile Crane Flagman', []],
    ['Mobile Crane Slinger', []],
    ['Tower Crane Spotter', []],
    ['Mobile Crane Mechanic', []],
    ['Tower Crane Technician', []],
    ['Mobile Crane Operator Trainee', []],
    ['Tower Crane Operator (pending)', []],
    ['Tower Crane Operator (no mobile crane)', []],
    ['Mobile Crane other than tower', []],
    ['Crane Operator w/o tower', []],
    ['Tower Crane (theory only)', []],
    ['Mobile Crane, ground crew only', []],
    ['Heavy Equipment Operator (Mobile), Crane', []],
    ['Heavy Equipment Operator (Mobile) and Crane', []],
    ['Crane and Mobile Plant Operator', []],
    ['Crane Operator and Mobile Scaffold', []],
    ['Crane, Forklift, Crawler', []],
    ['Tower Crane and Mobile Plant Operator', [CraneTypeCheck::TOWER]],
    ['Mobile Plant and Tower Crane Operator', [CraneTypeCheck::TOWER]],
    ['Tower Crane Only', [CraneTypeCheck::TOWER]],
    ['Crane Operator (Tower only)', [CraneTypeCheck::TOWER]],
    ['Tower Crane Operator No. 1234', [CraneTypeCheck::TOWER]],
    ['Crane Operation NC II (Mobile)', [CraneTypeCheck::MOBILE]],
    ['Crane Operator, Tower', [CraneTypeCheck::TOWER]],
    ['Crane (Truck-mounted)', [CraneTypeCheck::TRUCK]],
    ['Cranes: tower & mobile', [CraneTypeCheck::MOBILE, CraneTypeCheck::TOWER]],
    ['Tower, Mobile and Crawler Cranes', [CraneTypeCheck::CRAWLER, CraneTypeCheck::TOWER]],
    ['Mobile Hydraulic Crane', [CraneTypeCheck::MOBILE]],
    ['Overhead Travelling Crane', [CraneTypeCheck::OTHER]],
    ['', []],
    [null, []],
]);

test('a unit has a crane type from its kind and subtype', function (string $kind, ?string $subtype, ?string $type): void {
    expect(CraneTypeCheck::ofAsset($kind, $subtype))->toBe($type);
})->with([
    ['tower_crane', null, CraneTypeCheck::TOWER],
    ['tower_crane', 'Luffing', CraneTypeCheck::TOWER],
    ['mobile_crane', null, CraneTypeCheck::MOBILE],
    ['mobile_crane', 'Luffing jib', CraneTypeCheck::MOBILE],
    ['crane', null, CraneTypeCheck::MOBILE],
    ['crane', '', CraneTypeCheck::MOBILE],
    ['crane', 'tower crane', CraneTypeCheck::TOWER],
    ['crane', 'Tower', CraneTypeCheck::TOWER],
    ['crane', 'Topless', CraneTypeCheck::TOWER],
    ['crane', 'Hammerhead', CraneTypeCheck::TOWER],
    ['crane', 'Luffing', CraneTypeCheck::TOWER],
    ['crane', 'Flat-top', CraneTypeCheck::TOWER],
    ['crane', 'Flat top', CraneTypeCheck::TOWER],
    ['crane', 'Flattop', CraneTypeCheck::TOWER],
    ['crane', 'Self-erecting', CraneTypeCheck::TOWER],
    ['crane', 'Self erecting mobile', CraneTypeCheck::MOBILE],
    ['crane', 'Luffing crawler', CraneTypeCheck::CRAWLER],
    ['crane', 'Loader Crane', CraneTypeCheck::MOBILE],
    ['crane', 'Rough terrain', CraneTypeCheck::ROUGH_TERRAIN],
    ['mobile_crane', 'Rough-Terrain Crane', CraneTypeCheck::ROUGH_TERRAIN],
    ['mobile_crane', 'Truck Crane', CraneTypeCheck::TRUCK],
    ['mobile_crane', 'Truck-mounted', CraneTypeCheck::TRUCK],
    ['mobile_crane', 'All-Terrain Crane', CraneTypeCheck::MOBILE],
    ['crane', 'Gantry', null],
    ['crane', 'Overhead', null],
    ['equipment', 'Crawler crane', CraneTypeCheck::CRAWLER],
    ['equipment', 'Tower crane', CraneTypeCheck::TOWER],
    ['equipment', 'Gantry crane', null],
    ['equipment', 'Crawler excavator', null],
    ['equipment', null, null],
    ['truck', 'low bed', null],
    ['truck', 'Truck with crane', null],
    ['vehicle', null, null],
]);

test('people and jobs are compared by the types they share', function (array $named, array $job, string $status): void {
    expect(CraneTypeCheck::compare($named, $job))->toBe($status);
})->with([
    [[CraneTypeCheck::TOWER], [CraneTypeCheck::TOWER], 'match'],
    [[CraneTypeCheck::TOWER], [CraneTypeCheck::MOBILE, CraneTypeCheck::TOWER], 'match'],
    [[CraneTypeCheck::MOBILE, CraneTypeCheck::TOWER], [CraneTypeCheck::MOBILE], 'match'],
    [[CraneTypeCheck::TOWER], [CraneTypeCheck::MOBILE], 'mismatch'],
    [[CraneTypeCheck::OTHER], [CraneTypeCheck::MOBILE], 'mismatch'],
    [[CraneTypeCheck::CRAWLER], [CraneTypeCheck::TRUCK], 'mismatch'],
    [[CraneTypeCheck::ROUGH_TERRAIN], [CraneTypeCheck::CRAWLER], 'mismatch'],
    [[CraneTypeCheck::CRAWLER], [CraneTypeCheck::CRAWLER], 'match'],
    [[CraneTypeCheck::TRUCK], [CraneTypeCheck::CRAWLER, CraneTypeCheck::TRUCK], 'match'],
    [[CraneTypeCheck::MOBILE], [CraneTypeCheck::CRAWLER], 'match'],
    [[CraneTypeCheck::CRAWLER], [CraneTypeCheck::MOBILE], 'match'],
    [[CraneTypeCheck::MOBILE], [CraneTypeCheck::TOWER], 'mismatch'],
    [[], [CraneTypeCheck::MOBILE], 'not_stated'],
    [[], [], 'not_stated'],
    [[CraneTypeCheck::TOWER], [], 'not_compared'],
]);

test('only typed plan cranes that no unit fills count', function (?array $plan, array $assigned, array $types): void {
    expect(CraneTypeCheck::stillPlanned($plan, $assigned))->toBe($types);
})->with([
    [null, [], []],
    [['assets' => ['crane' => 1]], [], []],
    [['assets' => ['tower_crane' => 1, 'truck' => 2]], [], [CraneTypeCheck::TOWER]],
    [['assets' => ['tower_crane' => 1]], ['tower_crane'], []],
    [['assets' => ['mobile_crane' => 2, 'tower_crane' => 1]], ['mobile_crane', 'tower_crane'], [CraneTypeCheck::MOBILE]],
]);

test('equal sets give one key', function (): void {
    expect(CraneTypeCheck::key([CraneTypeCheck::TOWER, CraneTypeCheck::MOBILE, CraneTypeCheck::TOWER]))->toBe('mobile_cranes+tower_cranes')
        ->and(CraneTypeCheck::confirmable())->toContain(CraneTypeCheck::key([CraneTypeCheck::TOWER, CraneTypeCheck::MOBILE]))
        ->toContain('crawler_cranes', 'crawler_cranes+rough_terrain_cranes+truck_cranes')
        ->not->toContain('other_cranes', '');
});

test('every assignment type that needs an operator certificate counts as operating the crane', function (string $type, bool $operates): void {
    expect(CraneTypeCheck::operatesCrane($type))->toBe($operates)
        ->and(CredentialSummary::kindFor($type) === 'operator_certification')->toBe($operates);
})->with([
    ['crane_operator', true], ['operator', true], ['lead', true], ['foreman', true], ['field_foreman', true],
    ['driver', false], ['rigger', false],
]);
