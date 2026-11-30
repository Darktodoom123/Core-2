# syntax=docker/dockerfile:1@sha256:ecfaec9ed6d810b56388c508f4121597bfbba70d41a6dfeee4d8cad5f295fc32
# check=skip=SecretsUsedInArgOrEnv

# The tags and digests below were verified against the Docker Official Images
# registry on 2026-08-25. Dependabot owns routine digest refreshes; runtime
# Alpine packages also receive security updates during builds. Major PHP,
# PostgreSQL, and Redis upgrades remain an explicit compatibility decision.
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

FROM php-cli-base AS composer-builder
WORKDIR /app

COPY --from=composer-bin /usr/bin/composer /usr/local/bin/composer
COPY apps/operations/composer.json apps/operations/composer.lock ./

# Keep the lockfile-only dependency layer independent of application source.
# Application Composer scripts are intentionally disabled until the runtime
# image has copied the source tree and can run package discovery explicitly.
RUN --mount=type=cache,target=/tmp/composer-cache,id=core2-composer,sharing=locked \
    COMPOSER_CACHE_DIR=/tmp/composer-cache \
    composer install \
        --no-dev \
        --no-interaction \
        --no-progress \
        --prefer-dist \
        --optimize-autoloader \
        --no-scripts

FROM php-cli-base AS tracking-composer-builder
WORKDIR /app

COPY --from=composer-bin /usr/bin/composer /usr/local/bin/composer
COPY apps/tracking/composer.json apps/tracking/composer.lock ./

RUN --mount=type=cache,target=/tmp/composer-cache,id=core2-tracking-composer,sharing=locked \
    COMPOSER_CACHE_DIR=/tmp/composer-cache \
    composer install \
        --no-dev \
        --no-interaction \
        --no-progress \
        --prefer-dist \
        --optimize-autoloader \
        --no-scripts

# This target is self-contained so the profile-gated concurrency suite does
# not depend on a host vendor directory or a source bind mount.
FROM php-cli-base AS test-runner
WORKDIR /var/www/html

RUN apk add --no-cache postgresql-client

COPY --from=composer-bin /usr/bin/composer /usr/local/bin/composer
COPY apps/operations/composer.json apps/operations/composer.lock ./
RUN --mount=type=cache,target=/tmp/composer-cache,id=core2-composer-dev,sharing=locked \
    COMPOSER_CACHE_DIR=/tmp/composer-cache \
    composer install \
        --no-interaction \
        --no-progress \
        --prefer-dist \
        --optimize-autoloader \
        --no-scripts

COPY apps/operations ./
COPY --chmod=0755 infra/docker/test-entrypoint.sh /usr/local/bin/core2-test-entrypoint

RUN set -eux; \
    mkdir -p storage bootstrap/cache database; \
    chown -R www-data:www-data /var/www/html; \
    find storage bootstrap/cache database -type d -exec chmod 0770 {} \;; \
    find storage bootstrap/cache database -type f -exec chmod 0660 {} \;; \
    su-exec www-data php artisan package:discover --ansi

USER www-data
ENTRYPOINT ["/usr/local/bin/core2-test-entrypoint"]

FROM php-cli-base AS frontend-builder
WORKDIR /app

ENV NODE_OPTIONS="--max-old-space-size=4096"

RUN apk add --no-cache nodejs npm

COPY package.json package-lock.json ./
COPY apps/operations/package.json apps/operations/package.json
COPY packages/field-mobile/package.json packages/field-mobile/package.json
COPY third_party/image-size third_party/image-size
RUN --mount=type=cache,target=/root/.npm,id=core2-npm,sharing=locked \
    npm ci --no-audit --no-fund

COPY . .
COPY --from=composer-builder /app/vendor ./apps/operations/vendor

# Wayfinder invokes PHP during the Vite build. The application key here is a
# disposable build-only value; no .env file, runtime secret, or generated key
# is copied into the final image. The Reverb value is a public browser key.
# Leave VITE_REVERB_HOST empty so browsers connect to whichever host served the
# page (LAN IP, hostname, or domain); set it only when Reverb lives elsewhere.
ARG VITE_APP_NAME=Core-2
ARG VITE_PUBLIC_REVERB_IDENTIFIER=core2-local-key
ARG VITE_REVERB_HOST=
ARG VITE_REVERB_PORT=8080
ARG VITE_REVERB_SCHEME=http
ARG VITE_MAP_PROVIDER=stadia
ARG VITE_MAP_PLAN=free
ARG VITE_MAP_USE_CASE=commercial
ARG VITE_MAP_STYLE_URL=
ARG VITE_MAP_ATTRIBUTION=
ARG VITE_STADIA_MAPS_API_KEY=

# The VITE_* values are public browser configuration and are intentionally
# compiled into public/build. Keep server-only credentials out of this stage.
RUN set -eu; \
    touch apps/operations/database/database.sqlite; \
    mkdir -p apps/operations/bootstrap/cache apps/operations/storage/framework/cache apps/operations/storage/framework/sessions apps/operations/storage/framework/views apps/operations/storage/logs; \
    export APP_ENV=local \
        APP_KEY=base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA= \
        APP_URL=http://localhost \
        DB_CONNECTION=sqlite \
        DB_DATABASE=apps/operations/database/database.sqlite \
        VITE_APP_NAME="$VITE_APP_NAME" \
        VITE_REVERB_APP_KEY="$VITE_PUBLIC_REVERB_IDENTIFIER" \
        VITE_REVERB_HOST="$VITE_REVERB_HOST" \
        VITE_REVERB_PORT="$VITE_REVERB_PORT" \
        VITE_REVERB_SCHEME="$VITE_REVERB_SCHEME" \
        VITE_MAP_PROVIDER="$VITE_MAP_PROVIDER" \
        VITE_MAP_PLAN="$VITE_MAP_PLAN" \
        VITE_MAP_USE_CASE="$VITE_MAP_USE_CASE" \
        VITE_MAP_STYLE_URL="$VITE_MAP_STYLE_URL" \
        VITE_MAP_ATTRIBUTION="$VITE_MAP_ATTRIBUTION" \
        VITE_STADIA_MAPS_API_KEY="$VITE_STADIA_MAPS_API_KEY"; \
    npm run build; \
    rm -f apps/operations/database/database.sqlite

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

COPY infra/docker/nginx.conf /etc/nginx/http.d/default.conf
COPY infra/docker/tracking-supervisord.conf /etc/supervisor/conf.d/supervisord.conf
COPY --chmod=0755 infra/docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh

COPY --chown=www-data:www-data apps/tracking/app ./app
COPY --chown=www-data:www-data apps/tracking/bootstrap ./bootstrap
COPY --chown=www-data:www-data \
    apps/tracking/artisan \
    apps/tracking/composer.json \
    apps/tracking/composer.lock \
    ./
COPY --chown=www-data:www-data apps/tracking/config ./config
COPY --chown=www-data:www-data apps/tracking/database ./database
COPY --chown=www-data:www-data apps/tracking/public ./public
COPY --chown=www-data:www-data apps/tracking/routes ./routes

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

FROM php-runtime-base AS runtime

WORKDIR /var/www/html

COPY infra/docker/nginx.conf /etc/nginx/http.d/default.conf
COPY infra/docker/supervisord.conf /etc/supervisor/conf.d/supervisord.conf
COPY infra/docker/supervisord-web.conf /etc/supervisor/conf.d/supervisord-web.conf
COPY infra/docker/supervisord-worker-ops.conf /etc/supervisor/conf.d/supervisord-worker-ops.conf
COPY infra/docker/supervisord-worker-heavy.conf /etc/supervisor/conf.d/supervisord-worker-heavy.conf
COPY --chmod=0755 infra/docker/entrypoint.sh /usr/local/bin/docker-entrypoint.sh

# Copy only runtime application paths. Tests, mobile sources, CI metadata,
# documentation, and build-tool manifests do not belong in the production
# image. .dockerignore still governs the frontend and test stages above.
COPY --chown=www-data:www-data apps/operations/app ./app
COPY --chown=www-data:www-data apps/operations/bootstrap ./bootstrap
COPY --chown=www-data:www-data \
    apps/operations/artisan \
    apps/operations/composer.json \
    apps/operations/composer.lock \
    ./
COPY --chown=www-data:www-data apps/operations/config ./config
COPY --chown=www-data:www-data apps/operations/database ./database
COPY --chown=www-data:www-data apps/operations/public ./public
COPY --chown=www-data:www-data apps/operations/resources ./resources
COPY --chown=www-data:www-data apps/operations/routes ./routes

COPY --from=composer-builder --chown=www-data:www-data /app/vendor ./vendor
COPY --from=frontend-builder --chown=www-data:www-data /app/apps/operations/public/build ./public/build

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

# Supervisor remains root only because it must bind Nginx to port 80 and
# perform named-volume ownership setup. Nginx workers, PHP-FPM workers, queue,
# scheduler, and Reverb run as unprivileged users.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["/usr/bin/supervisord", "-c", "/etc/supervisor/conf.d/supervisord.conf"]
