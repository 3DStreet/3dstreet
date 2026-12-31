const { rspack } = require('@rspack/core');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { execSync } = require('child_process');
const Dotenv = require('dotenv-webpack');

// Optional unpacked Living Boston release. Expose only rendering assets.
const cityDir = process.env.LIVING_CITY_DIR;
// Upstream names end in .gz. Staged releases already use the CDN keys.
// Both layouts store the same gzip bytes.
const citySuffix =
  cityDir && fs.existsSync(path.join(cityDir, 'meta.json.gz')) ? '.gz' : '';
const DEFAULT_PORT = 3333;

// Don't watch dotfiles/dot-directories or node_modules in the static dirs.
// A function, not globs: the dev server's chokidar v4 dropped glob support,
// and watching node_modules exhausts file handles (EMFILE). Paths are tested
// relative to the repo so a worktree under `.claude/` isn't ignored wholesale.
const IGNORED_SEGMENT = /(^|[/\\])(\.[^/\\]|node_modules([/\\]|$))/;
const STATIC_WATCH_IGNORED = (file) =>
  IGNORED_SEGMENT.test(path.relative(__dirname, path.resolve(file)));

// css-loader follows `devtool` unless told otherwise, and style-loader keeps
// the map (with the whole SCSS source) inside the JS: 130 KiB on first load.
const CSS_LOADER = { loader: 'css-loader', options: { sourceMap: false } };

// Full build identity: CalVer base from package.json + short git SHA.
// e.g. "2026.6.0+a1b2c3d". The base is bumped by hand at release time;
// the SHA advances automatically on every build so each deploy is unique.
function buildVersion() {
  const base = process.env.npm_package_version;
  try {
    const sha = execSync('git rev-parse --short HEAD').toString().trim();
    return `${base}+${sha}`;
  } catch {
    return base;
  }
}

// Find a free port, starting at `basePort` and incrementing on conflict.
// Lets multiple dev servers (e.g. one per git worktree) run at once instead
// of failing with EADDRINUSE on the hardcoded default.
function findFreePort(basePort) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        resolve(findFreePort(basePort + 1));
      } else {
        reject(err);
      }
    });
    server.listen(basePort, () => {
      server.close(() => resolve(basePort));
    });
  });
}

const config = {
  mode: 'development',
  devServer: {
    liveReload: false,
    setupMiddlewares(middlewares) {
      if (cityDir) {
        middlewares.unshift({
          name: 'living-city',
          path: '/living-city',
          middleware(req, res, next) {
            const file = req.url.split('?')[0].slice(1);
            if (
              !/^(?:(?:meta|places)\.json|(?:height|shore|[bglfmt]\/-?\d+_-?\d+)\.bin)$/.test(
                file
              )
            ) {
              return next();
            }
            const stream = fs.createReadStream(
              path.join(cityDir, file + citySuffix)
            );
            stream.on('error', () => res.sendStatus(404));
            stream.on('open', () => {
              res.setHeader(
                'Content-Type',
                file.endsWith('.json')
                  ? 'application/json'
                  : 'application/octet-stream'
              );
              res.setHeader('Content-Encoding', 'gzip');
              stream.pipe(res);
            });
          }
        });
      }
      return middlewares;
    },
    allowedHosts: 'all',
    // Serve index.html for path-form scene URLs (/scenes/UUID, #1970) —
    // mirrors the `** → /index.html` rewrite in public/firebase.json.
    historyApiFallback: true,
    static: [
      {
        directory: '.',
        watch: {
          ignored: STATIC_WATCH_IGNORED
        }
      },
      {
        directory: path.join(__dirname, 'public'),
        publicPath: '/',
        watch: {
          ignored: STATIC_WATCH_IGNORED
        }
      }
    ]
  },
  // `rspack serve` turns this on by default for import(). After rebuilds it can
  // wire a file's static import to the lazy proxy (a promise) instead of the
  // module: SceneUtils.js got an undefined `db`, so saves failed with
  // "Expected first argument to doc()" until the server was restarted.
  lazyCompilation: false,
  devtool: 'source-map',
  entry: {
    core: { import: './src/index.js', filename: 'aframe-street-component.js' },
    generator: {
      import: './src/generator/index.js',
      filename: 'generator.js'
    },
    bollardbuddy: {
      import: './src/bollardbuddy/index.js',
      filename: 'bollardbuddy.js'
    }
  },
  output: {
    publicPath: '/dist/',
    path: path.join(__dirname, 'dist'),
    library: { type: 'umd' }
  },
  externals: {
    // Stubs out `import ... from 'three'` so it returns `import ... from window.THREE` effectively using THREE global variable that is defined by AFRAME.
    // Only bare `three` imports are externalized; `three/examples/jsm/...` addon code
    // (GLTFExporter etc.) is bundled from the npm `three` package and runs against the
    // externalized core, so npm `three` must stay on the same version as the super-three
    // inside the A-Frame build loaded in index.html. Upgrade them together.
    three: 'THREE'
  },
  plugins: [
    // @gltf-transform/core 4.4+ dynamically imports `node:fs` / `node:path`
    // in its PlatformIO detection. Those branches never run in the browser,
    // but webpack still resolves them statically and throws UnhandledSchemeError
    // on the `node:` URI scheme. Strip the prefix so the fs/path fallbacks
    // below substitute empty modules instead.
    new rspack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
      resource.request = resource.request.replace(/^node:/, '');
    }),
    new Dotenv({
      path: './config/.env.development'
    }),
    new rspack.DefinePlugin({
      VERSION: JSON.stringify(buildVersion()),
      LIVING_INDEX: JSON.stringify(
        cityDir ? '/living-city/meta.json' : process.env.LIVING_INDEX || ''
      ),
      // Local emulator mode (dev only, never in the prod config): set by
      // `npm run start:emulators`, see src/shared/utils/emulators.js.
      'process.env.FIREBASE_EMULATORS': JSON.stringify(
        process.env.FIREBASE_EMULATORS || ''
      )
    }),
    new rspack.CopyRspackPlugin({
      patterns: [
        { from: 'src/notyf.min.css' },
        { from: 'src/viewer-styles.css' },
        // Draco's Emscripten loader fetches its WASM relative to publicPath
        // (/dist/). Copy both decoder + encoder blobs alongside the bundle.
        { from: 'node_modules/draco3dgltf/draco_decoder_gltf.wasm' },
        { from: 'node_modules/draco3dgltf/draco_encoder.wasm' },
        // What pdf.js fetches for some PDFs (src/editor/lib/asset-upload/pdfPages.js).
        ...['cmaps', 'iccs', 'standard_fonts', 'wasm'].map((dir) => ({
          from: `node_modules/pdfjs-dist/${dir}`,
          to: `pdfjs/${dir}`
        }))
      ]
    })
  ],
  module: {
    rules: [
      {
        test: /\.jsx?$/,
        exclude: /node_modules/,
        // Rspack's built-in SWC loader replaces Babel (whose only job was JSX).
        // target esnext: transform JSX only, never downlevel syntax.
        loader: 'builtin:swc-loader',
        options: {
          jsc: {
            parser: { syntax: 'ecmascript', jsx: true },
            transform: { react: { runtime: 'automatic' } },
            target: 'esnext'
          }
        },
        type: 'javascript/auto'
      },
      {
        // The barrel is imported for the assets service all over the editor;
        // this lets the components it also exports go to the chunks using them.
        test: /src[\\/]shared[\\/]assets[\\/].*\.jsx?$/,
        sideEffects: false
      },
      {
        test: /\.svg$/,
        type: 'asset/inline'
      },
      {
        test: /\.css$/,
        use: ['style-loader', CSS_LOADER, 'postcss-loader']
      },
      {
        test: /\.module\.scss$/,
        use: [
          'style-loader',
          {
            loader: 'css-loader',
            options: {
              // css-loader v7 flipped modules.namedExport to true, which drops
              // the default export — breaking `import styles from './x.module.scss'`
              // app-wide (undefined styles). Restore v6 behavior: default export
              // with class names kept as-is (our SCSS classes are already camelCase).
              modules: {
                namedExport: false,
                exportLocalsConvention: 'as-is'
              },
              sourceMap: true
            }
          },
          {
            loader: 'sass-loader',
            options: {
              sourceMap: true,
              api: 'modern',
              sassOptions: {
                silenceDeprecations: ['import']
              }
            }
          }
        ]
      },
      {
        test: /\.scss$/,
        exclude: /\.module\.scss$/,
        use: [
          'style-loader',
          CSS_LOADER,
          {
            loader: 'sass-loader',
            options: {
              sourceMap: true,
              api: 'modern',
              sassOptions: {
                silenceDeprecations: ['import']
              }
            }
          }
        ]
      },
      {
        test: /\.(png|jpe?g|gif)$/i,
        type: 'asset/resource',
        generator: {
          filename: 'images/[name].[ext]'
        }
      }
    ]
  },
  resolve: {
    extensions: ['.js', '.jsx', '.json'],
    alias: {
      // Kept out of the first load; each file says why and how.
      'posthog-js$': path.resolve(__dirname, 'src/shims/posthog.js'),
      re2js: path.resolve(__dirname, 'src/shims/re2js.js'),
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'src/shared')
    },
    // draco3dgltf's Node entry points (draco_*_nodejs.js) require('fs') /
    // require('path') only on the Node branch; the browser branch never hits
    // them at runtime. Telling webpack to substitute empty modules silences
    // the static-analysis errors without affecting the WASM browser path.
    fallback: {
      fs: false,
      path: false
    }
  },
  // The same Node-only draco branches reference __filename / __dirname.
  // Mock them silently, as webpack did by default for web builds.
  node: {
    __filename: 'mock',
    __dirname: 'mock'
  }
};

module.exports = async () => {
  let coverage;
  if (cityDir) {
    const { cityCoverage } = await import('./src/living/coverage.js');
    const bytes = fs.readFileSync(path.join(cityDir, 'meta.json' + citySuffix));
    const meta = JSON.parse(require('zlib').gunzipSync(bytes));
    coverage = cityCoverage(meta);
  } else if (process.env.LIVING_INDEX && process.env.LIVING_INVENTORY) {
    // Let a staging operator try a remote version without a second copy of
    // its data or a manifest request before a user opts into the map.
    coverage = JSON.parse(
      fs.readFileSync(process.env.LIVING_INVENTORY)
    ).coverage;
  }
  if (coverage) {
    config.plugins.push(
      new rspack.DefinePlugin({
        LIVING_COVERAGE: JSON.stringify(coverage)
      })
    );
  }
  config.devServer.port = await findFreePort(DEFAULT_PORT);
  return config;
};
