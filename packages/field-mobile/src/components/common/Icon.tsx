import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { colors } from '../nativeStyles';

export type IconName =
    | 'home'
    | 'route'
    | 'profile'
    | 'bell'
    | 'back'
    | 'forward'
    | 'plus'
    | 'pencil'
    | 'cup'
    | 'check'
    | 'check-circle'
    | 'alert'
    | 'alert-circle'
    | 'crane'
    | 'truck'
    | 'tools'
    | 'fuel'
    | 'engine'
    | 'signature'
    | 'camera'
    | 'clock'
    | 'location'
    | 'sync'
    | 'speed'
    | 'chevron-right'
    | 'chevron-down'
    | 'shield-check'
    | 'file-text'
    | 'close'
    | 'power'
    | 'phone'
    | 'message'
    | 'map'
    | 'list'
    | 'flag'
    | 'compass'
    | 'pin'
    | 'clipboard'
    | 'work'
    | 'settings'
    | 'log-out'
    | 'document'
    | 'folder'
    | 'car'
    | 'flash'
    | 'search'
    | 'sun'
    | 'moon'
    | 'cloud'
    | 'wind'
    | 'download'
    | 'trash'
    | 'chevron-up'
    | 'lock'
    | 'shield'
    | 'eye'
    | 'eye-off'
    | 'mail'
    | 'laptop'
    | 'tablet'
    | 'smartphone'
    | 'logo-android'
    | 'logo-apple'
    | 'logo-windows';

export interface IconProps {
    name: IconName;
    size?: number;
    color?: string;
}

export const Icon: React.FC<IconProps> = ({
    name,
    size = 20,
    color = colors.text,
}) => {
    switch (name) {
        case 'map':
            return <Ionicons name="map-outline" size={size} color={color} />;
        case 'list':
            return <Ionicons name="list-outline" size={size} color={color} />;
        case 'flag':
            return <Ionicons name="flag-outline" size={size} color={color} />;
        case 'compass':
            return (
                <Ionicons name="compass-outline" size={size} color={color} />
            );
        case 'pin':
            return <Ionicons name="location" size={size} color={color} />;
        case 'home':
            return <Ionicons name="grid-outline" size={size} color={color} />;
        case 'route':
            return (
                <Ionicons name="navigate-outline" size={size} color={color} />
            );
        case 'profile':
            return <Ionicons name="person-outline" size={size} color={color} />;
        case 'bell':
            return (
                <Ionicons
                    name="notifications-outline"
                    size={size}
                    color={color}
                />
            );
        case 'back':
            return <Ionicons name="arrow-back" size={size} color={color} />;
        case 'cup':
            return <Ionicons name="cafe-outline" size={size} color={color} />;
        case 'pencil':
            return <Ionicons name="create-outline" size={size} color={color} />;
        case 'plus':
            return <Ionicons name="add" size={size} color={color} />;
        case 'forward':
            return <Ionicons name="arrow-forward" size={size} color={color} />;
        case 'check':
            return <Ionicons name="checkmark" size={size} color={color} />;
        case 'check-circle':
            return (
                <Ionicons name="checkmark-circle" size={size} color={color} />
            );
        case 'alert':
            return (
                <Ionicons name="warning-outline" size={size} color={color} />
            );
        case 'alert-circle':
            return <Ionicons name="alert-circle" size={size} color={color} />;
        case 'crane':
            return (
                <MaterialCommunityIcons
                    name="crane"
                    size={size}
                    color={color}
                />
            );
        case 'truck':
            return (
                <MaterialCommunityIcons
                    name="truck-cargo-container"
                    size={size}
                    color={color}
                />
            );
        case 'tools':
            return (
                <Ionicons name="construct-outline" size={size} color={color} />
            );
        case 'fuel':
            return (
                <MaterialCommunityIcons
                    name="gas-station-outline"
                    size={size}
                    color={color}
                />
            );
        case 'engine':
            return (
                <MaterialCommunityIcons
                    name="engine-outline"
                    size={size}
                    color={color}
                />
            );
        case 'signature':
            return (
                <MaterialCommunityIcons
                    name="draw-pen"
                    size={size}
                    color={color}
                />
            );
        case 'camera':
            return <Ionicons name="camera-outline" size={size} color={color} />;
        case 'clock':
            return <Ionicons name="time-outline" size={size} color={color} />;
        case 'location':
            return (
                <Ionicons name="location-outline" size={size} color={color} />
            );
        case 'sync':
            return <Ionicons name="sync-outline" size={size} color={color} />;
        case 'speed':
            return (
                <Ionicons
                    name="speedometer-outline"
                    size={size}
                    color={color}
                />
            );
        case 'chevron-right':
            return (
                <Ionicons name="chevron-forward" size={size} color={color} />
            );
        case 'chevron-down':
            return <Ionicons name="chevron-down" size={size} color={color} />;
        case 'shield-check':
            return (
                <Ionicons
                    name="shield-checkmark-outline"
                    size={size}
                    color={color}
                />
            );
        case 'file-text':
            return (
                <Ionicons
                    name="document-text-outline"
                    size={size}
                    color={color}
                />
            );
        case 'close':
            return <Ionicons name="close" size={size} color={color} />;
        case 'power':
            return <Ionicons name="power-outline" size={size} color={color} />;
        case 'phone':
            return <Ionicons name="call-outline" size={size} color={color} />;
        case 'clipboard':
            return (
                <Ionicons name="clipboard-outline" size={size} color={color} />
            );
        case 'work':
            return (
                <Ionicons name="briefcase-outline" size={size} color={color} />
            );
        case 'message':
            return (
                <Ionicons name="chatbubble-outline" size={size} color={color} />
            );
        case 'settings':
            return (
                <Ionicons name="settings-outline" size={size} color={color} />
            );
        case 'log-out':
            return (
                <Ionicons name="log-out-outline" size={size} color={color} />
            );
        case 'document':
            return (
                <Ionicons
                    name="document-text-outline"
                    size={size}
                    color={color}
                />
            );
        case 'folder':
            return <Ionicons name="folder-outline" size={size} color={color} />;
        case 'car':
            return <Ionicons name="car-outline" size={size} color={color} />;
        case 'flash':
            return <Ionicons name="flash" size={size} color={color} />;
        case 'search':
            return <Ionicons name="search-outline" size={size} color={color} />;
        case 'sun':
            return <Ionicons name="sunny-outline" size={size} color={color} />;
        case 'moon':
            return <Ionicons name="moon-outline" size={size} color={color} />;
        case 'cloud':
            return <Ionicons name="cloud-outline" size={size} color={color} />;
        case 'wind':
            return (
                <MaterialCommunityIcons
                    name="weather-windy"
                    size={size}
                    color={color}
                />
            );
        case 'download':
            return (
                <Ionicons
                    name="cloud-download-outline"
                    size={size}
                    color={color}
                />
            );
        case 'trash':
            return <Ionicons name="trash-outline" size={size} color={color} />;
        case 'chevron-up':
            return <Ionicons name="chevron-up" size={size} color={color} />;
        case 'lock':
            return (
                <Ionicons
                    name="lock-closed-outline"
                    size={size}
                    color={color}
                />
            );
        case 'shield':
            return <Ionicons name="shield-outline" size={size} color={color} />;
        case 'eye':
            return <Ionicons name="eye-outline" size={size} color={color} />;
        case 'eye-off':
            return (
                <Ionicons name="eye-off-outline" size={size} color={color} />
            );
        case 'mail':
            return <Ionicons name="mail-outline" size={size} color={color} />;
        case 'laptop':
            return <Ionicons name="laptop-outline" size={size} color={color} />;
        case 'tablet':
            return (
                <Ionicons
                    name="tablet-portrait-outline"
                    size={size}
                    color={color}
                />
            );
        case 'smartphone':
            return (
                <Ionicons
                    name="phone-portrait-outline"
                    size={size}
                    color={color}
                />
            );
        case 'logo-android':
            return <Ionicons name="logo-android" size={size} color={color} />;
        case 'logo-apple':
            return <Ionicons name="logo-apple" size={size} color={color} />;
        case 'logo-windows':
            return <Ionicons name="logo-windows" size={size} color={color} />;
        default:
            return (
                <Ionicons
                    name="information-circle-outline"
                    size={size}
                    color={color}
                />
            );
    }
};
