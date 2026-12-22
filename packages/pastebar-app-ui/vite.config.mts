import { execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import react from "@vitejs/plugin-react";
import { defineConfig, PluginOption } from 'vite'
import * as dotenv from 'dotenv'
import dynamicImport from 'vite-plugin-dynamic-import'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { pathToFileURL } from 'url';

import i18nextLoader from './src/lib/i18n-vite-loaded/loader'

dotenv.config()

const ReactCompilerConfig = {
  runtimeModule: 'react/compiler-runtime',
  target: '19', // '17' | '18' | '19'
}

let pastebarAppPackage: { default: { version: string } }
const pastebarUIVersion = require('./package.json').version


async function loadPasteBarAppPackage() {
  try {
    const pastebarAppPath = process.env.PASTEBAR_APP_PATH || path.resolve(__dirname, '../..');
    const packageJsonPath = path.join(pastebarAppPath, 'package.json');
    const packageJsonUrl = pathToFileURL(packageJsonPath).href;

    pastebarAppPackage = await import(packageJsonUrl, {
      with: { type: 'json' }
    });

  } catch (e) {
    console.log('Please make sure main PasteBarApp repo exist')
    console.error('\nError reading package.json:', e)
    process.exit(1)
  }
}

/**
 * The commit the app is built from, with "+" when files were changed. In error reports: the same commit, built again
 * with `scripts/decode-error-stack.cjs`, turns their minified stack into file names and lines.
 */
function buildCommit() {
  const git = (args: string) =>
    execSync(`git ${args}`, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim()
  try {
    return git('rev-parse --short=12 HEAD') + (git('status --porcelain --untracked-files=no') ? '+' : '')
  } catch {
    return 'unknown'
  }
}

export default async () => {
  await loadPasteBarAppPackage()

  console.log('PasteBar App Path:', process.env.PASTEBAR_APP_PATH)
  console.log('PasteBar App Version:', pastebarAppPackage.default.version)
  console.log('PasteBar UI Version:', pastebarUIVersion)
  console.log('')

  return defineConfig({
    clearScreen: false,
      server: {
      port: 4422,
      open: false,
      strictPort: true,
    },
    define: {
      BUILD_DATE: JSON.stringify(new Date().valueOf()),
      APP_VERSION: JSON.stringify(pastebarAppPackage.default.version),
      APP_UI_VERSION: JSON.stringify(pastebarUIVersion),
      BUILD_COMMIT: JSON.stringify(buildCommit()),
    },
    envPrefix: [
      'VITE_',
      // Not TAURI_, which would include the key that signs the updates
      'TAURI_ENV_',
    ],

    build: {
      outDir: path.join(__dirname, 'dist-ui'),
      emptyOutDir: true,
      target: ['es2015', 'safari11'],
      minify: !process.env.TAURI_ENV_DEBUG,
      sourcemap: !!process.env.TAURI_ENV_DEBUG,
      rolldownOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          history: path.resolve(__dirname, 'history-index.html'),
          quickpaste: path.resolve(__dirname, 'quickpaste-index.html'),
        },
      },
    },
    resolve: {
      alias: {
        '~': path.join(__dirname, 'src'),
      },
    },
    plugins: [
      react({
        babel: {
          plugins: [
            "module:@preact/signals-react-transform",
            ["babel-plugin-react-compiler", ReactCompilerConfig],
          ],
        },
      }) as PluginOption,
      dynamicImport() as any,
      i18nextLoader({
        paths: ['./src/locales/lang'],
        namespaceResolution: 'basename',
      }) as PluginOption,
      viteStaticCopy({
        targets: [
          {
            src: 'drop-*',
            dest: '.',
          },
        ],
      }),
      {
        name: 'build-script',
        closeBundle() {
          const packageJson = require('./package.json')
          const version = packageJson.version
          fs.mkdir(path.join(__dirname, 'dist-ui'), { recursive: false }, () => {
            const versionFile = path.join(__dirname, 'dist-ui', `ui.version.${version}`)
            fs.writeFileSync(versionFile, version)
            const stylesSrc = path.join(__dirname, 'assets/styles')
            const stylesDest = path.join(__dirname, 'dist-ui/assets/styles')
            fs.cpSync(stylesSrc, stylesDest, {recursive: true});
            const wasmSrc = path.join(__dirname, 'assets/markdown')
            const wasmDest = path.join(__dirname, 'dist-ui/assets/markdown')
            fs.cpSync(wasmSrc, wasmDest, {recursive: true});
          })
        },
      },
    ],
  })
}
