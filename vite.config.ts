import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import serveStatic from "serve-static";
import type { Plugin, PreviewServer, ViteDevServer } from "vite";
import { defineConfig } from "vitest/config";

const CACHES_ROOT = resolve(process.cwd(), "caches");

// Required for SharedArrayBuffer / multi-threaded workers.
const CROSS_ORIGIN_ISOLATION_HEADERS = {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "require-corp",
};

// Replicates ts-shader-loader: resolves `#include "./path";` directives in
// .glsl files and returns the resulting source as a string module.
function glslIncludesPlugin(): Plugin {
    const includeRegex = /^[ \t]*#include\s+"([^"]+)"\s*;?[ \t]*$/gm;

    return {
        name: "glsl-includes",
        enforce: "pre",
        load(id) {
            if (!/\.glsl($|\?)/.test(id)) {
                return null;
            }
            const filePath = id.replace(/\?.*$/, "");

            const resolveIncludes = (file: string, source: string): string =>
                source.replace(includeRegex, (_match, relPath: string) => {
                    const incPath = resolve(dirname(file), relPath);
                    this.addWatchFile(incPath);
                    return resolveIncludes(incPath, readFileSync(incPath, "utf8"));
                });

            const resolved = resolveIncludes(filePath, readFileSync(filePath, "utf8"));
            return `export default ${JSON.stringify(resolved)};`;
        },
    };
}

// Serves the gitignored `caches/` directory at `/caches` in the dev and preview
// servers, matching the previous craco devServer express.static middleware
// (including Range requests, so interrupted downloads can resume).
function serveCachesPlugin(): Plugin {
    const serve = serveStatic(CACHES_ROOT, {
        fallthrough: false,
        index: false,
        redirect: false,
        setHeaders(res) {
            res.setHeader("Cache-Control", "no-cache");
        },
    });

    function configure({ middlewares }: ViteDevServer | PreviewServer) {
        middlewares.use("/caches", (req, res, next) => {
            serve(req, res, (error) => {
                if (!error || error.statusCode >= 500 || res.headersSent) {
                    return next(error);
                }
                res.writeHead(error.statusCode, error.headers);
                res.end();
            });
        });
    }

    return {
        name: "serve-caches",
        configureServer: configure,
        configurePreviewServer: configure,
    };
}

// Routes bare `.wasm` imports (e.g. the Emscripten `require("./module.wasm")`
// hack inside @foxglove/wasm-bz2) through Vite's `?url` asset handling so they
// resolve to an asset URL string, matching webpack's behaviour. Imports that
// already carry a query (e.g. `*.wasm?url`) are left untouched.
function wasmAssetUrlPlugin(): Plugin {
    return {
        name: "wasm-asset-url",
        enforce: "pre",
        async resolveId(source, importer, options) {
            if (!source.endsWith(".wasm") || source.includes("?")) {
                return null;
            }
            const resolution = await this.resolve(source, importer, {
                ...options,
                skipSelf: true,
            });
            if (!resolution) {
                return null;
            }
            return { ...resolution, id: `${resolution.id}?url` };
        },
    };
}

export default defineConfig({
    plugins: [react(), glslIncludesPlugin(), serveCachesPlugin(), wasmAssetUrlPlugin()],
    resolve: {
        // ".web.*" takes precedence so browser-specific variants (e.g. Gzip.web.ts)
        // resolve the same way they did under CRA's webpack config.
        extensions: [
            ".web.ts",
            ".web.tsx",
            ".web.js",
            ".mjs",
            ".js",
            ".ts",
            ".jsx",
            ".tsx",
            ".json",
        ],
    },
    server: {
        headers: CROSS_ORIGIN_ISOLATION_HEADERS,
    },
    preview: {
        headers: CROSS_ORIGIN_ISOLATION_HEADERS,
    },
    worker: {
        // User plugins are not applied to worker bundles by default; the wasm
        // URL handling is needed there too (the worker imports @foxglove/wasm-bz2).
        plugins: () => [wasmAssetUrlPlugin()],
    },
    build: {
        // Same output directory as the previous CRA build, so deployments are unchanged.
        outDir: "build",
        target: "es2020",
        sourcemap: true,
        // The app chunk is mostly the cache and rendering engine (~500 kB).
        chunkSizeWarningLimit: 600,
        rolldownOptions: {
            output: {
                // Keep libraries out of the app chunk, so they stay cached
                // across deploys.
                codeSplitting: {
                    groups: [
                        {
                            name: "react",
                            test: /node_modules[\/](react|react-dom|react-router|scheduler)[\/]/,
                        },
                        {
                            name: "graphics",
                            test: /node_modules[\/](picogl|gl-matrix|pako|jszip|threads|observable-fns)[\/]/,
                        },
                        { name: "vendor", test: /node_modules[\/]/ },
                    ],
                },
            },
        },
    },
    test: {
        environment: "jsdom",
        globals: true,
        setupFiles: ["src/setupTests.ts"],
        passWithNoTests: true,
    },
});
