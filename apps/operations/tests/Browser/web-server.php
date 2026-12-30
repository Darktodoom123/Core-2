<?php

if (PHP_SAPI === 'cli-server') {
    $publicPath = getcwd();
    $uri = urldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?? '/');
    $realPublic = realpath($publicPath);
    $realFile = realpath($publicPath.$uri);

    if ($uri !== '/' && $realPublic !== false && $realFile !== false && str_starts_with($realFile, $realPublic.DIRECTORY_SEPARATOR) && is_file($realFile)) {
        $ext = strtolower(pathinfo($realFile, PATHINFO_EXTENSION));
        $mimeMap = [
            'js' => 'application/javascript; charset=utf-8',
            'mjs' => 'application/javascript; charset=utf-8',
            'css' => 'text/css; charset=utf-8',
            'json' => 'application/json; charset=utf-8',
            'svg' => 'image/svg+xml',
            'html' => 'text/html; charset=utf-8',
            'txt' => 'text/plain; charset=utf-8',
            'xml' => 'application/xml; charset=utf-8',
            'woff2' => 'font/woff2',
            'woff' => 'font/woff',
            'ttf' => 'font/ttf',
            'webp' => 'image/webp',
            'png' => 'image/png',
            'jpg' => 'image/jpeg',
            'jpeg' => 'image/jpeg',
            'gif' => 'image/gif',
            'ico' => 'image/x-icon',
        ];

        $compressible = in_array($ext, ['js', 'mjs', 'css', 'json', 'svg', 'html', 'txt', 'xml'], true);
        if (! $compressible) {
            ini_set('zlib.output_compression', '0');
        }

        header('Content-Type: '.($mimeMap[$ext] ?? 'application/octet-stream'));
        readfile($realFile);

        return true;
    }

    require_once $publicPath.'/index.php';

    return true;
}

$root = dirname(__DIR__, 2);
$port = (int) (getenv('BROWSER_PORT') ?: 4173);
$databaseName = getenv('BROWSER_DATABASE_NAME') ?: 'browser.sqlite';
$seeder = getenv('BROWSER_SEEDER') ?: 'Database\\Seeders\\Acceptance\\BrowserAcceptanceSeeder';
$allowedSeeders = [
    'Database\\Seeders\\Acceptance\\BrowserAcceptanceSeeder',
    'Database\\Seeders\\Acceptance\\OperationsScenarioSeeder',
];

if (
    $port < 1 || $port > 65535
    || preg_match('/\A[A-Za-z0-9_.-]+\.sqlite\z/', $databaseName) !== 1
    || ! in_array($seeder, $allowedSeeders, true)
) {
    fwrite(STDERR, "Invalid BROWSER_PORT, BROWSER_DATABASE_NAME or BROWSER_SEEDER.\n");
    exit(1);
}

$browserDatabase = $root.DIRECTORY_SEPARATOR.'storage'.DIRECTORY_SEPARATOR.'framework'.DIRECTORY_SEPARATOR.'testing'.DIRECTORY_SEPARATOR.$databaseName;

$baseUrl = getenv('PLAYWRIGHT_BASE_URL') ?: 'http://127.0.0.1:'.$port;

$lighthouseAudit = getenv('LIGHTHOUSE_AUDIT') === '1';
$appDebug = $lighthouseAudit ? 'false' : 'true';

putenv('APP_ENV=testing');
putenv('APP_DEBUG='.$appDebug);
putenv('APP_URL='.$baseUrl);
putenv('PHP_CLI_SERVER_WORKERS=4');
putenv('DB_CONNECTION=sqlite');
putenv('DB_DATABASE='.$browserDatabase);
putenv('CACHE_STORE=array');
putenv('QUEUE_CONNECTION=sync');
putenv('SESSION_DRIVER=file');
putenv('OPENAI_FAKE=true');
putenv('BROADCAST_CONNECTION=null');
putenv('BROADCAST_DRIVER=null');
putenv('MAIL_MAILER=array');
// Test files stay on this machine, never in the bucket named by .env.
putenv('PROTECTED_DOCUMENTS_DISK=private');
putenv('ATTACHMENTS_DISK=private');
putenv('DVIR_PHOTO_DISK=public');
putenv('PULSE_ENABLED=false');
putenv('TELESCOPE_ENABLED=false');
putenv('NIGHTWATCH_ENABLED=false');

$_ENV['APP_ENV'] = 'testing';
$_ENV['APP_DEBUG'] = $appDebug;
$_ENV['APP_URL'] = $baseUrl;
$_ENV['PHP_CLI_SERVER_WORKERS'] = '4';
$_ENV['DB_CONNECTION'] = 'sqlite';
$_ENV['DB_DATABASE'] = $browserDatabase;
$_ENV['CACHE_STORE'] = 'array';
$_ENV['QUEUE_CONNECTION'] = 'sync';
$_ENV['SESSION_DRIVER'] = 'file';
$_ENV['OPENAI_FAKE'] = 'true';
$_ENV['BROADCAST_CONNECTION'] = 'null';
$_ENV['BROADCAST_DRIVER'] = 'null';
$_ENV['MAIL_MAILER'] = 'array';
$_ENV['PROTECTED_DOCUMENTS_DISK'] = 'private';
$_ENV['ATTACHMENTS_DISK'] = 'private';
$_ENV['DVIR_PHOTO_DISK'] = 'public';
$_ENV['PULSE_ENABLED'] = 'false';
$_ENV['TELESCOPE_ENABLED'] = 'false';
$_ENV['NIGHTWATCH_ENABLED'] = 'false';

$_SERVER['APP_ENV'] = 'testing';
$_SERVER['APP_DEBUG'] = $appDebug;
$_SERVER['APP_URL'] = $baseUrl;
$_SERVER['PHP_CLI_SERVER_WORKERS'] = '4';
$_SERVER['DB_CONNECTION'] = 'sqlite';
$_SERVER['DB_DATABASE'] = $browserDatabase;
$_SERVER['CACHE_STORE'] = 'array';
$_SERVER['QUEUE_CONNECTION'] = 'sync';
$_SERVER['SESSION_DRIVER'] = 'file';
$_SERVER['OPENAI_FAKE'] = 'true';
$_SERVER['BROADCAST_CONNECTION'] = 'null';
$_SERVER['BROADCAST_DRIVER'] = 'null';
$_SERVER['MAIL_MAILER'] = 'array';
$_SERVER['PROTECTED_DOCUMENTS_DISK'] = 'private';
$_SERVER['ATTACHMENTS_DISK'] = 'private';
$_SERVER['DVIR_PHOTO_DISK'] = 'public';
$_SERVER['PULSE_ENABLED'] = 'false';
$_SERVER['TELESCOPE_ENABLED'] = 'false';
$_SERVER['NIGHTWATCH_ENABLED'] = 'false';

if (! is_dir(dirname($browserDatabase))) {
    mkdir(dirname($browserDatabase), 0777, true);
}
if (! file_exists($browserDatabase)) {
    touch($browserDatabase);
}

chdir($root);

$php = escapeshellarg(PHP_BINARY);

$migrationCommand = sprintf(
    '%s artisan migrate:fresh --seed --seeder=%s --force --ansi --database=sqlite',
    $php,
    escapeshellarg($seeder)
);

passthru($migrationCommand, $migrationStatus);

if ($migrationStatus !== 0) {
    fwrite(STDERR, "Database migration and seeding failed with status {$migrationStatus}\n");
    $logFile = $root.DIRECTORY_SEPARATOR.'storage'.DIRECTORY_SEPARATOR.'logs'.DIRECTORY_SEPARATOR.'laravel.log';
    if (file_exists($logFile)) {
        fwrite(STDERR, "=== Laravel Log ===\n".file_get_contents($logFile)."\n");
    }
    exit($migrationStatus);
}

if ($lighthouseAudit) {
    passthru($php.' artisan route:cache --ansi');
    passthru($php.' artisan view:cache --ansi');

    chdir($root.DIRECTORY_SEPARATOR.'public');
    passthru(
        $php.' -d zlib.output_compression=On -d zlib.output_compression_level=6 -d opcache.enable=1 -d opcache.enable_cli=1 -S 127.0.0.1:'.$port.' '.escapeshellarg(__FILE__)
    );
    exit(0);
}

passthru($php.' artisan serve --host=127.0.0.1 --port='.$port.' --no-reload');
