const { rspack } = require('@rspack/core');
const path = require('path');
const { execSync } = require('child_process');
const Dotenv = require('dotenv-webpack');

const DEPLOY_ENV = process.env.DEPLOY_ENV ?? 'production';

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

module.exports = {
  performance: {
    // 3 MiB (#2314; the bundle was at 5). It had crept up a quarter MiB at a
    // time, so before raising it, look for what the first screen doesn't
    // show and load it later. docs/bundle-size.md has the ways to do that and
    // what is already split out.
    maxAssetSize: 3145728,
    maxEntrypointSize: 3145728,
    hints: 'error',
    assetFilter: function (assetFilename) {
      // Only check named entry point bundles, not async-loaded chunks.
      // The Spark splat library (~4.4 MiB) is dynamically imported and
      // lazy-loaded only when a splat component is used.
      return /^(aframe-street-component|generator|bollardbuddy)\.js$/.test(
        assetFilename
      );
    }
  },
  mode: 'production',
  // Source maps stay on: Sentry fetches the deployed .map files to resolve
  // minified stack frames in alert emails.
  devtool: 'source-map',
  optimization: {
    minimizer: [
      // JS only (no CSS minimizer, so copied stylesheets ship as-is), and
      // license comments extracted to *.LICENSE.txt as Terser did.
      new rspack.SwcJsMinimizerRspackPlugin({ extractComments: true })
    ]
  },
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
    clean: true,
    path: path.join(__dirname, 'dist'),
    // A page left open across a deploy must never run a new build's chunk
    // (docs/bundle-size.md). The entry files keep fixed names: pages link them.
    chunkFilename: '[name].[contenthash].js',
    library: { type: 'umd' }
  },
  externals: {
    // Stubs out `import ... from 'three'` so it returns `import ... from window.THREE` effectively using THREE global variable that is defined by AFRAME.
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
      path: `./config/.env.${DEPLOY_ENV}`
    }),
    new rspack.DefinePlugin({
      VERSION: JSON.stringify(buildVersion())
    }),
    new rspack.CopyRspackPlugin({
      patterns: [
        { from: 'src/notyf.min.css' },
        { from: 'src/viewer-styles.css' },
        // Draco's Emscripten loader fetches its WASM relative to publicPath.
        // Copy both decoder + encoder blobs alongside the bundle.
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
              sourceMap: false
            }
          },
          {
            loader: 'sass-loader',
            options: {
              sourceMap: false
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
              sourceMap: false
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
