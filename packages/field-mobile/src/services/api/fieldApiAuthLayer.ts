import type {
    User,
    AccountDetailsResponse,
    OtpChallengeResponse,
    SecurityActivityResponse,
} from '../../types/index';
import type { LoginResponse } from './apiShared';
import { FieldApiBase } from './fieldApiBase';

// Login and 2FA challenge, profile, logout, push device tokens, and account security
// (email, password, OTP, sessions, trusted devices, activity).
export class FieldApiAuthLayer extends FieldApiBase {
    public async login(
        username: string,
        password: string,
        deviceName?: string,
        deviceTrustToken?: string | null,
    ): Promise<LoginResponse> {
        const url = `${this.baseUrl}/api/v1/auth/login`;
        const headers: Record<string, string> = {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...this.getClientVersionHeaders(),
        };

        if (deviceTrustToken) {
            headers['X-Device-Trust'] = deviceTrustToken;
        }

        const payload: Record<string, unknown> = {
            username,
            password,
            device_name: deviceName ?? 'React Native Field Mobile',
        };

        if (deviceTrustToken) {
            payload.device_trust_token = deviceTrustToken;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
        });

        return this.handleResponse<LoginResponse>(response);
    }

    public async verifyLoginChallenge(
        challengeId: string,
        code: string,
        trustDevice?: boolean,
        deviceName?: string,
    ): Promise<{ token: string; user: User; trust_token?: string | null }> {
        const url = `${this.baseUrl}/api/v1/auth/challenge/verify`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                ...this.getClientVersionHeaders(),
            },
            body: JSON.stringify({
                challenge_id: challengeId,
                code,
                trust_device: trustDevice ?? false,
                device_name: deviceName ?? 'React Native Field Mobile',
            }),
        });

        return this.handleResponse<{
            token: string;
            user: User;
            trust_token?: string | null;
        }>(response);
    }

    public async resendLoginChallenge(challengeId: string): Promise<{
        message: string;
        challenge_id: string;
        expires_in_seconds: number;
        cooldown_seconds: number;
    }> {
        const url = `${this.baseUrl}/api/v1/auth/challenge/resend`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                ...this.getClientVersionHeaders(),
            },
            body: JSON.stringify({
                challenge_id: challengeId,
            }),
        });

        return this.handleResponse<{
            message: string;
            challenge_id: string;
            expires_in_seconds: number;
            cooldown_seconds: number;
        }>(response);
    }

    public async fetchMe(): Promise<User> {
        const url = `${this.baseUrl}/api/v1/auth/me`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<User>(response);
    }

    public async logout(options?: {
        forgetDevice?: boolean;
        deviceTrustToken?: string | null;
        installationId?: string | null;
        token?: string | null;
        registeredBefore?: string | null;
    }): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/auth/logout`;
        const headers = this.getHeaders();

        if (options?.forgetDevice) {
            headers['X-Forget-Device'] = 'true';
        }

        if (options?.deviceTrustToken) {
            headers['X-Device-Trust'] = options.deviceTrustToken;
        }

        if (options?.installationId) {
            headers['X-Installation-Id'] = options.installationId;
        }

        const payload: Record<string, unknown> = {};

        if (options?.forgetDevice) {
            payload.forget_device = true;
            payload.device_trust_token = options.deviceTrustToken;
        }

        if (options?.installationId) {
            payload.installation_id = options.installationId;
        }

        if (options?.token) {
            payload.token = options.token;
        }

        if (options?.registeredBefore) {
            payload.registered_before = options.registeredBefore;
        }

        const body =
            Object.keys(payload).length > 0
                ? JSON.stringify(payload)
                : undefined;

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers,
            body,
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async registerDeviceToken(payload: {
        token: string;
        installation_id: string;
        platform: 'android' | 'ios';
        provider?: 'expo' | 'fcm';
        app_version?: string;
    }): Promise<{ status: string; installation_id: string }> {
        const url = `${this.baseUrl}/api/v1/auth/device-tokens`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ status: string; installation_id: string }>(
            response,
        );
    }

    public async revokeDeviceToken(
        installationId: string,
        token?: string | null,
        registeredBefore?: string | null,
    ): Promise<{ status: string }> {
        const url = `${this.baseUrl}/api/v1/auth/device-tokens`;
        const headers = this.getHeaders();
        headers['X-Installation-Id'] = installationId;
        const payload: Record<string, unknown> = {
            installation_id: installationId,
        };

        if (token) {
            payload.token = token;
        }

        if (registeredBefore) {
            payload.registered_before = registeredBefore;
        }

        const response = await this.fetchFn(url, {
            method: 'DELETE',
            headers,
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ status: string }>(response);
    }

    public async recordPushOpened(
        ticketOrDeliveryId: string,
        deliveryId?: number,
    ): Promise<{ status: string }> {
        const url = `${this.baseUrl}/api/v1/push-deliveries/opened`;
        const payload: Record<string, unknown> = {};

        if (ticketOrDeliveryId) {
            payload.ticket_id = ticketOrDeliveryId;
        }

        if (deliveryId) {
            payload.delivery_id = deliveryId;
        }

        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ status: string }>(response);
    }

    public async getAccountDetails(): Promise<AccountDetailsResponse> {
        const url = `${this.baseUrl}/api/v1/account`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        return this.handleResponse<AccountDetailsResponse>(response);
    }

    public async updateAccountProfile(payload: {
        phone?: string | null;
    }): Promise<{ message: string; phone?: string | null }> {
        const url = `${this.baseUrl}/api/v1/account/profile`;
        const response = await this.fetchFn(url, {
            method: 'PATCH',
            headers: this.getHeaders(),
            body: JSON.stringify(payload),
        });

        return this.handleResponse<{ message: string; phone?: string | null }>(
            response,
        );
    }

    public async requestEmailChange(payload: {
        currentPassword: string;
        newEmail: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/email/request`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
                email: payload.newEmail,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async verifyEmailChange(payload: {
        challengeId: string;
        code: string;
    }): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/email/verify`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                code: payload.code,
            }),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async updatePassword(payload: {
        currentPassword: string;
        newPassword: string;
        confirmation: string;
    }): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/password`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
                password: payload.newPassword,
                password_confirmation: payload.confirmation,
            }),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async requestEnableOtp(payload: {
        currentPassword: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/request-enable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async confirmEnableOtp(payload: {
        challengeId: string;
        code: string;
    }): Promise<{ message: string; email_otp_enabled: boolean }> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/confirm-enable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                code: payload.code,
            }),
        });

        return this.handleResponse<{
            message: string;
            email_otp_enabled: boolean;
        }>(response);
    }

    public async requestDisableOtp(payload: {
        currentPassword: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/request-disable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async confirmDisableOtp(payload: {
        challengeId: string;
        code: string;
    }): Promise<{ message: string; email_otp_enabled: boolean }> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/confirm-disable`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                code: payload.code,
            }),
        });

        return this.handleResponse<{
            message: string;
            email_otp_enabled: boolean;
        }>(response);
    }

    public async resendSecurityOtp(payload: {
        challengeId: string;
        purpose: string;
    }): Promise<OtpChallengeResponse> {
        const url = `${this.baseUrl}/api/v1/account/security/otp/resend`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                challenge_id: payload.challengeId,
                purpose: payload.purpose,
            }),
        });

        return this.handleResponse<OtpChallengeResponse>(response);
    }

    public async revokeSession(
        sessionId: string,
    ): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/sessions/${encodeURIComponent(sessionId)}`;
        const response = await this.fetchFn(url, {
            method: 'DELETE',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async revokeOtherSessions(payload: {
        currentPassword: string;
    }): Promise<{ message: string; revoked_count?: number }> {
        const url = `${this.baseUrl}/api/v1/account/sessions/revoke-others`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
            body: JSON.stringify({
                current_password: payload.currentPassword,
            }),
        });

        return this.handleResponse<{
            message: string;
            revoked_count?: number;
        }>(response);
    }

    public async revokeTrustedDevice(
        deviceId: string,
    ): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/trusted-devices/${encodeURIComponent(deviceId)}`;
        const response = await this.fetchFn(url, {
            method: 'DELETE',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async markDeviceLost(
        deviceId: string,
    ): Promise<{ message: string }> {
        const url = `${this.baseUrl}/api/v1/account/trusted-devices/${encodeURIComponent(deviceId)}/lost`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{ message: string }>(response);
    }

    public async revokeAllTrustedDevices(): Promise<{
        message: string;
        revoked_count?: number;
    }> {
        const url = `${this.baseUrl}/api/v1/account/trusted-devices/revoke-all`;
        const response = await this.fetchFn(url, {
            method: 'POST',
            headers: this.getHeaders(),
        });

        return this.handleResponse<{
            message: string;
            revoked_count?: number;
        }>(response);
    }

    public async getAccountActivity(params?: {
        page?: number;
        perPage?: number;
    }): Promise<SecurityActivityResponse> {
        const searchParams = new URLSearchParams();

        if (params?.page) {
            searchParams.set('page', String(params.page));
        }

        if (params?.perPage) {
            searchParams.set('per_page', String(params.perPage));
        }

        const qs = searchParams.toString();
        const url = `${this.baseUrl}/api/v1/account/activity${qs ? `?${qs}` : ''}`;
        const response = await this.fetchFn(url, {
            method: 'GET',
            headers: this.getHeaders(),
        });

        if (!response.ok) {
            return this.handleResponse<SecurityActivityResponse>(response);
        }

        const body = (await response.json()) as any;

        if (Array.isArray(body)) {
            return {
                data: body,
                current_page: params?.page ?? 1,
                last_page: 1,
                prev_page_url: null,
                next_page_url: null,
                total: body.length,
            };
        }

        return {
            data: Array.isArray(body?.data) ? body.data : [],
            current_page: Number(body?.current_page) || 1,
            last_page: Number(body?.last_page) || 1,
            prev_page_url: body?.prev_page_url ?? null,
            next_page_url: body?.next_page_url ?? null,
            total: Number(body?.total) || 0,
        };
    }
}
