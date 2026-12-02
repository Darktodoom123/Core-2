<?php

namespace App\Platform\Identity\Notifications;

use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Contracts\Auth\CanResetPassword;
use Illuminate\Notifications\Messages\MailMessage;

class ResetPasswordNotification extends ResetPassword
{
    /**
     * Build the mail representation of the notification.
     *
     * @param  mixed  $notifiable
     */
    public function toMail($notifiable): MailMessage
    {
        $resetUrl = $this->resetUrl($notifiable);
        $expireMinutes = $this->expireMinutes();

        return (new MailMessage)
            ->subject('Reset Your Core-2 Password')
            ->view('mail.reset-password', [
                'heading' => 'Reset your password',
                'preheader' => "Use this link within {$expireMinutes} minutes to set a new Core-2 password.",
                'resetUrl' => $resetUrl,
                'expireMinutes' => $expireMinutes,
            ]);
    }

    /**
     * Get the reset URL for the given notifiable.
     *
     * @param  mixed  $notifiable
     */
    protected function resetUrl($notifiable): string
    {
        if (static::$createUrlCallback !== null) {
            return (string) call_user_func(static::$createUrlCallback, $notifiable, $this->token);
        }

        $email = $notifiable instanceof CanResetPassword
            ? $notifiable->getEmailForPasswordReset()
            : '';

        return url(route('password.reset', [
            'token' => $this->token,
            'email' => $email,
        ], false));
    }

    private function expireMinutes(): int
    {
        $broker = config('auth.defaults.passwords', 'users');
        $brokerKey = is_string($broker) && $broker !== '' ? $broker : 'users';
        $configured = config("auth.passwords.{$brokerKey}.expire", 60);

        return is_numeric($configured) ? (int) $configured : 60;
    }
}
