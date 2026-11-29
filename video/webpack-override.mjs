// The video project imports the planner's shared invitation code from
// ../web/src. Pin React to this project's copy so those files don't pick up
// a second React from web/node_modules. Paths resolve from the video folder,
// where the npm scripts run.
import path from 'node:path'

export const webpackOverride = config => ({
  ...config,
  resolve: {
    ...config.resolve,
    alias: {
      ...(config.resolve?.alias ?? {}),
      react: path.resolve('node_modules/react'),
      'react-dom': path.resolve('node_modules/react-dom'),
    },
  },
  module: {
    ...config.module,
    rules: [
      ...(config.module?.rules ?? []),
      // Vite's import.meta.glob in the shared invitation model (see glob-loader.cjs).
      { test: /web[\\/]src[\\/]invitation[\\/].*\.tsx?$/, enforce: 'pre', use: [path.resolve('glob-loader.cjs')] },
    ],
  },
})
