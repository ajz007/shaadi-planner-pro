import { defineConfig } from 'vite'
import { weddingGuides } from './blog/generate.mjs'

// src/app holds the files that keep their names: the installable app's manifest and icons.
export default defineConfig({ publicDir: 'src/app', plugins: [weddingGuides()] })
