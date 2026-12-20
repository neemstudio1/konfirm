import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Build en un seul fichier HTML pour partager le prototype facilement.
export default defineConfig({ plugins: [react(), viteSingleFile()] })
