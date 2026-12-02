@extends('mail.layout')

@section('body')
    <p style="margin: 0 0 24px; font-size: 15px; line-height: 1.6;">
        We received a request to reset the password for your Core-2 account. Select the button below to choose a new password.
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 0 0 24px;">
        <tr>
            <td align="center" bgcolor="#ffbf00" style="background-color: #ffbf00; border-radius: 6px;">
                <a href="{{ $resetUrl }}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 12px 24px; font-size: 15px; font-weight: 600; line-height: 1.2; color: #0f172a; text-decoration: none; border-radius: 6px;">
                    Reset Password
                </a>
            </td>
        </tr>
    </table>
    <p style="margin: 0 0 8px; font-size: 13px; line-height: 1.5; color: #475569;">
        If the button doesn't open properly, copy and paste this link directly into your browser's address bar:
    </p>
    <div style="margin: 0 0 24px; padding: 12px 14px; background-color: #f5f7fa; border: 1px solid #dce2e9; border-radius: 6px; font-family: Consolas, Menlo, 'Courier New', monospace; font-size: 12px; line-height: 1.5; color: #0f172a; word-break: break-all;">
        {{ $resetUrl }}
    </div>
    <p style="margin: 0 0 12px; font-size: 14px; line-height: 1.6; color: #1e293b;">
        This reset link expires in <strong>{{ $expireMinutes }} minutes</strong>. If you requested more than one reset email, only the newest link will work.
    </p>
    <p style="margin: 0 0 24px; font-size: 14px; line-height: 1.6; color: #1e293b;">
        After resetting your password, sign in to Core-2 using your <strong style="color: #0f172a;">username</strong> (not your email address).
    </p>
    <p style="margin: 0; padding-top: 20px; border-top: 1px solid #e5e7eb; font-size: 13px; line-height: 1.6; color: #64748b;">
        If you didn't request a password reset, you can safely ignore this email and your password will stay the same.
    </p>
@endsection
