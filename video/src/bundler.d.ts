// Types for the bundler features the video code and the shared invitation
// code use. Vite's import.meta.glob is rewritten for webpack by
// glob-loader.cjs; require.context is webpack's own.
interface ImportMeta {
  glob<T = unknown>(pattern: string, options?: { eager?: boolean; import?: string }): Record<string, T>
}

declare const require: {
  context(directory: string, recursive: boolean, filter: RegExp, mode?: 'sync' | 'lazy'): {
    keys(): string[]
    <T = unknown>(key: string): T
  }
}

declare module '*.css'
