import { CARRIER_DEFECT_CATEGORIES } from './defect-catalog-carrier';
import { CRANE_DEFECT_CATEGORIES } from './defect-catalog-crane';
import { TOWER_CRANE_DRAFT_DEFECT_CATEGORIES } from './defect-catalog-tower-crane-draft';
import type { DefectCategoryGroup } from './defect-types';

/**
 * Every DVIR defect the field client offers, grouped by area. Ids are stable:
 * saved inspections refer to them. Which groups a unit sees is decided in
 * defect-sets.ts from the unit's type.
 */
export const DVIR_DEFECT_CATEGORIES: DefectCategoryGroup[] = [
    ...CRANE_DEFECT_CATEGORIES,
    ...CARRIER_DEFECT_CATEGORIES,
    ...TOWER_CRANE_DRAFT_DEFECT_CATEGORIES,
];
