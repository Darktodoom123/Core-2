export type Scale = 'week' | 'month' | 'quarter';
export type PlanningEditor =
    | { type: 'project' }
    | { type: 'phase'; plan: number; phase?: number }
    | {
          type: 'allocation';
          plan: number;
          phase: number;
          allocation?: number;
          moveDays?: number;
      }
    | { type: 'shifts'; plan: number; phase: number }
    | { type: 'coverage'; plan: number; phase: number; shift: number }
    | { type: 'swap-asset'; plan: number; phase: number; shift: number };
