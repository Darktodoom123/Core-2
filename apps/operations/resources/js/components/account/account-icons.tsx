import {
    Globe,
    KeyRound,
    Laptop,
    LogIn,
    LogOut,
    Mail,
    MapPin,
    Network,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Smartphone,
    Tablet,
    User as UserIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Renders an understated inline indicator for resolved network or geographic location.
 */
export function LocationBadge({
    location,
    ip,
    className,
}: {
    location?: string | null;
    ip: string;
    className?: string;
}) {
    const trimmed = (location || '').trim();
    const locLower = trimmed.toLowerCase();
    const isLocal =
        locLower.includes('local') ||
        locLower.includes('private') ||
        locLower.includes('loopback') ||
        locLower.includes('link-local');
    const isUnavailable =
        !trimmed ||
        locLower.includes('unavailable') ||
        locLower.includes('unknown');

    if (isLocal) {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1.5 text-xs text-ink-soft select-none',
                    className,
                )}
                title={`Internal/Private Network address: ${ip}`}
            >
                <Network
                    className="h-3.5 w-3.5 shrink-0 text-ink-soft/70"
                    aria-hidden="true"
                />
                <span className="truncate">{trimmed}</span>
            </span>
        );
    }

    if (isUnavailable) {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1.5 text-xs text-ink-soft/60 select-none',
                    className,
                )}
                title={`Approximate location could not be determined for IP ${ip}`}
            >
                <Globe
                    className="h-3.5 w-3.5 shrink-0 text-ink-soft/50"
                    aria-hidden="true"
                />
                <span className="truncate">
                    {trimmed || 'Unknown Location'}
                </span>
            </span>
        );
    }

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 text-xs text-ink-soft select-none',
                className,
            )}
            title={`Approximate geographic location for IP ${ip}`}
        >
            <MapPin
                className="h-3.5 w-3.5 shrink-0 text-ink-soft/80"
                aria-hidden="true"
            />
            <span className="truncate text-ink">{trimmed}</span>
        </span>
    );
}

export function DeviceIcon({
    deviceType,
    className,
}: {
    deviceType: 'desktop' | 'mobile' | 'tablet' | 'unknown';
    className?: string;
}) {
    switch (deviceType) {
        case 'mobile':
            return <Smartphone className={className} aria-hidden="true" />;
        case 'tablet':
            return <Tablet className={className} aria-hidden="true" />;
        case 'desktop':
        default:
            return <Laptop className={className} aria-hidden="true" />;
    }
}

export function ActivityEventIcon({
    action,
    className,
}: {
    action: string;
    className?: string;
}) {
    switch (action) {
        case 'user.login':
            return <LogIn className={className} aria-hidden="true" />;
        case 'user.logout':
            return <LogOut className={className} aria-hidden="true" />;
        case 'user.password_changed':
            return <KeyRound className={className} aria-hidden="true" />;
        case 'user.email_otp_enabled':
        case 'user.email_otp_disabled':
            return <ShieldCheck className={className} aria-hidden="true" />;
        case 'user.session_revoked':
        case 'user.other_sessions_revoked':
            return <ShieldAlert className={className} aria-hidden="true" />;
        case 'user.email_updated':
            return <Mail className={className} aria-hidden="true" />;
        case 'user.profile_updated':
            return <UserIcon className={className} aria-hidden="true" />;
        default:
            return <Shield className={className} aria-hidden="true" />;
    }
}
