import { context, type BuildOptions } from 'esbuild'

const builds: BuildOptions[] = [
  { entryPoints: ['src/extension.ts'], outfile: 'dist/extension.cjs', platform: 'node', format: 'cjs', external: ['vscode'], sourcemap: true },
  // VS Code 看得懂 woff2，不需要其他格式的字型
  { entryPoints: ['mmv3-view/preview.css'], outfile: 'dist/preview.css', minify: true, assetNames: 'fonts/[name]', loader: { '.woff2': 'file', '.woff': 'empty', '.ttf': 'empty' } },
]

for (const options of builds) {
  const build = await context({ ...options, bundle: true, logLevel: 'info' })
  if (process.argv.includes('--watch')) await build.watch()
  else {
    await build.rebuild()
    await build.dispose()
  }
}
