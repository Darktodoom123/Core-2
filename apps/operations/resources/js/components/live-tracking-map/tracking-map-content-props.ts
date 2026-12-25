import type {
    LocationUpdateViewModel,
    SosIncidentViewModel,
} from '@/types/workspace';

export interface TrackingMapContentProps {
    locations: LocationUpdateViewModel[];
    sosLocations: LocationUpdateViewModel[];
    activeSosIncidents: SosIncidentViewModel[];
    selected?: LocationUpdateViewModel;
    onSelect: (id: number) => void;
}
