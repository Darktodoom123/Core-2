<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Trusted Proxies
    |--------------------------------------------------------------------------
    |
    | X-Forwarded-* headers are honoured only from these addresses, so HTTPS
    | URLs are generated behind the hosting platform's TLS terminator while
    | clients cannot spoof their IP. Defaults to an empty list (no proxies
    | trusted) so peers on shared networks cannot spoof forwarded headers;
    | set TRUSTED_PROXIES explicitly to your ingress/load-balancer IP or CIDR.
    |
    */

    'proxies' => is_string($proxies = env('TRUSTED_PROXIES')) && trim($proxies) !== '' ? $proxies : [],

];
