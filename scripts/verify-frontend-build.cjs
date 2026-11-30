'use strict';

const fs = require('node:fs');
const path = require('node:path');

const defaultBuildRoot = 'apps/operations/public/build';
const buildRoot = path.resolve(process.argv[2] ?? defaultBuildRoot);

// Prebuilt Operations OCI images must remain 12-factor and environment-agnostic:
// server secrets and deployment-specific browser credentials/styles are injected
// at runtime via Laravel config and <meta> tags, never baked into public/build/.
const forbiddenEnvValues = [
    'CORE2_SERVER_SECRET',
    'REVERB_APP_SECRET',
    'STADIA_MAPS_API_KEY',
    'MAP_STADIA_API_KEY',
    'VITE_STADIA_MAPS_API_KEY',
    'MAP_STYLE_URL',
    'VITE_MAP_STYLE_URL',
    'MAP_ATTRIBUTION',
    'VITE_MAP_ATTRIBUTION',
];

function collectBundleFiles(directory) {
    return fs
        .readdirSync(directory, { withFileTypes: true })
        .flatMap((entry) => {
            const entryPath = path.join(directory, entry.name);

            if (entry.isDirectory()) {
                return collectBundleFiles(entryPath);
            }

            return /\.(?:css|html|js|json|map)$/.test(entry.name)
                ? [entryPath]
                : [];
        });
}

if (!fs.existsSync(buildRoot)) {
    throw new Error(`Frontend build directory does not exist: ${buildRoot}`);
}

const manifestPath = path.join(buildRoot, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
    throw new Error(`Vite manifest is missing: ${manifestPath}`);
}

const bundleFiles = collectBundleFiles(buildRoot);
const bundleContents = bundleFiles.map((file) => fs.readFileSync(file, 'utf8'));

if (bundleContents.length === 0) {
    throw new Error(`Frontend build directory is empty: ${buildRoot}`);
}

let checkedVariables = 0;

for (const variable of forbiddenEnvValues) {
    const value = process.env[variable]?.trim();

    if (!value) {
        continue;
    }

    checkedVariables += 1;

    if (bundleContents.some((content) => content.includes(value))) {
        throw new Error(
            `${variable} must not be baked into the environment-agnostic frontend bundle`,
        );
    }
}

console.log(
    `Verified environment-agnostic frontend bundle across ${bundleFiles.length} asset(s) (${checkedVariables} runtime value(s) confirmed absent from build artifacts)`,
);
