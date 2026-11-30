# syntax=docker/dockerfile:1@sha256:ecfaec9ed6d810b56388c508f4121597bfbba70d41a6dfeee4d8cad5f295fc32

# Self-contained production Dockerfile for the Tracking & Telemetry Microservice
# (apps/tracking), designed for monorepo subdirectory builds (Root directory: apps/tracking).
# Mirrors the tracking-runtime target in the root Dockerfile with identical pinned digests.
FROM composer:2.11.2@sha256:cd3a90dc5624c59a2f9ddf80dad08569f06416db31de519024f249d63bca554b AS composer-bin

FROM php:8.4.28-cli-alpine3.24@sha256:d64c04fbee7a93c48226fe40380b5e121856d90739dadb7c74574f9995338700 AS php-cli-base

RUN set -eux; \
    apk add --no-cache \
        ca-certificates \
        freetype \
        icu-libs \
        libjpeg-turbo \
        libpng \
        libpq \
        libzip \
        oniguruma \
        sqlite-libs \
        su-exec; \
    apk add --no-cache --virtual .build-deps \
        $PHPIZE_DEPS \
        freetype-dev \
        icu-dev \
        libjpeg-turbo-dev \
        libpng-dev \
        libzip-dev \
        oniguruma-dev \
        postgresql-dev \
        sqlite-dev; \
    docker-php-ext-configure gd --with-freetype --with-jpeg; \
    docker-php-ext-install -j"$(nproc)" \
        bcmath \
        gd \
        intl \
        mbstring \
        opcache \
        pcntl \
        pdo_mysql \
        pdo_pgsql \
        pdo_sqlite \
        zip; \
    apk del .build-deps; \
    update-ca-certificates

FROM php-cli-base AS tracking-composer-builder
WORKDIR /app

COPY --from=composer-bin /usr/bin/composer /usr/local/bin/composer
COPY composer.json composer.lock ./

RUN --mount=type=cache,target=/tmp/composer-cache,id=core2-tracking-composer,sharing=locked \
    COMPOSER_CACHE_DIR=/tmp/composer-cache \
    composer install \
        --no-dev \
        --no-interaction \
        --no-progress \
        --prefer-dist \
        --optimize-autoloader \
        --no-scripts

FROM php:8.4.28-fpm-alpine3.24@sha256:c0e41e0c856bf97b2e749f40a804031ce938d0d496c4c7d91ad416d993172826 AS php-runtime-base

RUN set -eux; \
    apk add --no-cache \
        ca-certificates \
        curl \
        fcgi \
        freetype \
        icu-libs \
        libjpeg-turbo \
        libpng \
        libpq \
        libzip \
        nginx \
        oniguruma \
        sqlite-libs \
        su-exec \
        supervisor; \
    apk add --no-cache --virtual .build-deps \
        $PHPIZE_DEPS \
        freetype-dev \
        icu-dev \
        libjpeg-turbo-dev \
        libpng-dev \
        libzip-dev \
        oniguruma-dev \
        postgresql-dev \
        sqlite-dev; \
    docker-php-ext-configure gd --with-freetype --with-jpeg; \
    docker-php-ext-install -j"$(nproc)" \
        bcmath \
        gd \
        intl \
        mbstring \
        opcache \
        pcntl \
        pdo_mysql \
        pdo_pgsql \
        pdo_sqlite \
        zip; \
    pecl install redis-6.2.0; \
    docker-php-ext-enable redis; \
    rm -rf /tmp/pear; \
    apk del .build-deps; \
    sed -i 's/^user nginx;/user www-data;/' /etc/nginx/nginx.conf; \
    update-ca-certificates

# Refresh packages inherited from the pinned base as well as installed runtime
# tools. Rebuild this stage with --no-cache-filter php-runtime-base for releases.
RUN apk upgrade --no-cache

FROM php-runtime-base AS tracking-runtime

WORKDIR /var/www/html
ENV CORE2_SERVICE_NAME=tracking

COPY docker/nginx.conf /etc/nginx/http.d/default.conf
COPY docker/supervisord.conf /etc/supervisor/conf.d/supervisord.conf
COPY --chmod=0755 docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh

COPY --chown=www-data:www-data app ./app
COPY --chown=www-data:www-data bootstrap ./bootstrap
COPY --chown=www-data:www-data \
    artisan \
    composer.json \
    composer.lock \
    ./
COPY --chown=www-data:www-data config ./config
COPY --chown=www-data:www-data database ./database
COPY --chown=www-data:www-data public ./public
COPY --chown=www-data:www-data routes ./routes

COPY --from=tracking-composer-builder --chown=www-data:www-data /app/vendor ./vendor

RUN set -eux; \
    find /var/www/html -xdev -type d -exec chmod 0755 {} \;; \
    find /var/www/html -xdev -type f -exec chmod 0644 {} \;; \
    chmod 0755 /var/www/html; \
    rm -f bootstrap/cache/*.php; \
    mkdir -p storage bootstrap/cache database /var/log/supervisor; \
    chown -R www-data:www-data storage bootstrap/cache database; \
    find storage bootstrap/cache database -type d -exec chmod 0770 {} \;; \
    find storage bootstrap/cache database -type f -exec chmod 0660 {} \;; \
    su-exec www-data php artisan package:discover --ansi; \
    php-fpm -tt

EXPOSE 80

HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=6 \
    CMD curl --fail --silent http://127.0.0.1/up || exit 1

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["/usr/bin/supervisord", "-c", "/etc/supervisor/conf.d/supervisord.conf"]
