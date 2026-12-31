{{-- "Laravel" is the framework's default name, never the product's. --}}
@php($appName = config('app.name', 'Laravel') === 'Laravel' ? 'Core-2' : config('app.name'))
<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" @class(['dark' => ($appearance ?? 'system') == 'dark'])>
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="color-scheme" content="light dark">
        <meta name="csrf-token" content="{{ csrf_token() }}">
        <meta name="app-name" content="{{ $appName }}">
        <meta name="broadcasting-enabled" content="{{ config('broadcasting.default') === 'reverb' ? 'true' : 'false' }}">
        @if (config('broadcasting.default') === 'reverb')
            <meta name="reverb-key" content="{{ config('broadcasting.connections.reverb.key') }}">
            <meta name="reverb-host" content="{{ config('services.reverb_client.host') }}">
            <meta name="reverb-port" content="{{ config('services.reverb_client.port') }}">
            <meta name="reverb-scheme" content="{{ config('services.reverb_client.scheme') }}">
        @endif
        @foreach ([
            'map-provider' => config('map.provider'),
            'map-plan' => config('map.plan'),
            'map-use-case' => config('map.use_case'),
            'map-style-url' => config('map.style_url'),
            'map-attribution' => config('map.attribution'),
            'map-stadia-api-key' => auth()->check() ? config('map.stadia_api_key') : null,
        ] as $metaName => $metaValue)
            @if (filled($metaValue))
                <meta name="{{ $metaName }}" content="{{ $metaValue }}">
            @endif
        @endforeach

        @php($cspNonce = \Illuminate\Support\Facades\Vite::cspNonce())
        <script src="/js/theme-init.js"@if ($cspNonce) nonce="{{ $cspNonce }}"@endif></script>

        <link rel="icon" href="/favicon.svg?v=alibaton2" type="image/svg+xml">
        <link rel="icon" href="/favicon.ico?v=alibaton2" sizes="any">
        <link rel="apple-touch-icon" href="/favicon.svg?v=alibaton2">

        @fonts

        @viteReactRefresh
        @vite(['resources/css/app.css', 'resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
        <x-inertia::head>
            <title>{{ $appName }}</title>
        </x-inertia::head>
    </head>
    <body class="font-sans antialiased">
        <x-inertia::app />
    </body>
</html>
