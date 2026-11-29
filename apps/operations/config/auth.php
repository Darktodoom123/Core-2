<?php

use App\Platform\Identity\Models\User;

return [

    /*
    |--------------------------------------------------------------------------
    | Authentication Defaults
    |--------------------------------------------------------------------------
    |
    | This option defines the default authentication "guard" and password
    | reset "broker" for your application. You may change these values
    | as required, but they're a perfect start for most applications.
    |
    */

    'defaults' => [
        'guard' => env('AUTH_GUARD', 'web'),
        'passwords' => env('AUTH_PASSWORD_BROKER', 'users'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Authentication Guards
    |--------------------------------------------------------------------------
    |
    | Next, you may define every authentication guard for your application.
    | Of course, a great default configuration has been defined for you
    | which utilizes session storage plus the Eloquent user provider.
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | Supported: "session"
    |
    */

    'guards' => [
        'web' => [
            'driver' => 'session',
            'provider' => 'users',
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | User Providers
    |--------------------------------------------------------------------------
    |
    | All authentication guards have a user provider, which defines how the
    | users are actually retrieved out of your database or other storage
    | system used by the application. Typically, Eloquent is utilized.
    |
    | If you have multiple user tables or models you may configure multiple
    | providers to represent the model / table. These providers may then
    | be assigned to any extra authentication guards you have defined.
    |
    | Supported: "database", "eloquent"
    |
    */

    'providers' => [
        'users' => [
            'driver' => 'eloquent',
            'model' => env('AUTH_MODEL', User::class),
        ],

        // 'users' => [
        //     'driver' => 'database',
        //     'table' => 'users',
        // ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Resetting Passwords
    |--------------------------------------------------------------------------
    |
    | These configuration options specify the behavior of Laravel's password
    | reset functionality, including the table utilized for token storage
    | and the user provider that is invoked to actually retrieve users.
    |
    | The expiry time is the number of minutes that each reset token will be
    | considered valid. This security feature keeps tokens short-lived so
    | they have less time to be guessed. You may change this as needed.
    |
    | The throttle setting is the number of seconds a user must wait before
    | generating more password reset tokens. This prevents the user from
    | quickly generating a very large amount of password reset tokens.
    |
    */

    'passwords' => [
        'users' => [
            'provider' => 'users',
            'table' => env('AUTH_PASSWORD_RESET_TOKEN_TABLE', 'password_reset_tokens'),
            'expire' => 60,
            'throttle' => 60,
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Password Confirmation Timeout
    |--------------------------------------------------------------------------
    |
    | Here you may define the number of seconds before a password confirmation
    | window expires and users are asked to re-enter their password via the
    | confirmation screen. By default, the timeout lasts for three hours.
    |
    */

    'password_timeout' => env('AUTH_PASSWORD_TIMEOUT', 10800),

    /*
    | Temporary compatibility for installed mobile builds that still send
    | email. Disable after the documented migration window has elapsed.
    */
    'legacy_email_login_until' => env('AUTH_LEGACY_EMAIL_LOGIN_UNTIL', '2026-11-07'),

    'bootstrap_admin_password' => env('ADMIN_PASSWORD'),

    /*
    | Optional local-only renames for the quick-login accounts, keyed by
    | username and applied by DatabaseSeeder. Set these only in the untracked
    | .env so personal names and emails stay out of the repository.
    */
    'local_account_overrides' => [
        'admin' => ['name' => env('LOCAL_ADMIN_NAME'), 'email' => env('LOCAL_ADMIN_EMAIL')],
        'manager' => ['name' => env('LOCAL_MANAGER_NAME'), 'email' => env('LOCAL_MANAGER_EMAIL')],
        'operator' => ['name' => env('LOCAL_OPERATOR_NAME'), 'email' => env('LOCAL_OPERATOR_EMAIL')],
    ],

    /*
    | Explicit opt-in switch for the local fixed '123456' OTP bypass. Requires
    | both APP_ENV=local and AUTH_DEV_OTP_BYPASS=true; disabled everywhere else.
    */
    'dev_otp_bypass' => (bool) env('AUTH_DEV_OTP_BYPASS', false),

    /*
    | Production counterparts of the quick-login accounts, keyed by username and
    | created by DatabaseSeeder outside local. An account is skipped when its
    | email is empty; the admin keeps ADMIN_PASSWORD from the bootstrap step.
    */
    'production_accounts' => [
        'admin' => ['name' => env('ADMIN_NAME'), 'email' => env('ADMIN_EMAIL')],
        'manager' => ['name' => env('MANAGER_NAME'), 'email' => env('MANAGER_EMAIL'), 'password' => env('MANAGER_PASSWORD')],
        'operator' => ['name' => env('OPERATOR_NAME'), 'email' => env('OPERATOR_EMAIL'), 'password' => env('OPERATOR_PASSWORD')],
    ],

    /*
    | Opt-in switch for DefensePresentationSeeder outside local and testing.
    | Off by default. Outside local the spare demo operators need a password
    | of at least 12 characters; mark it Secret and remove both after the demo.
    */
    'defense_demo' => [
        'enabled' => (bool) env('DEMO_SEED', false),
        'operator_password' => env('DEMO_OPERATOR_PASSWORD'),
        // Optional own email per spare operator (operator1 to operator5); empty keeps BJ's inbox.
        'spare_emails' => [
            1 => env('DEMO_OPERATOR1_EMAIL'),
            2 => env('DEMO_OPERATOR2_EMAIL'),
            3 => env('DEMO_OPERATOR3_EMAIL'),
            4 => env('DEMO_OPERATOR4_EMAIL'),
            5 => env('DEMO_OPERATOR5_EMAIL'),
        ],
    ],

];
