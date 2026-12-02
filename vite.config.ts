import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import rentBenchmarks from './public/data/rent-benchmarks.json'

export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __ROOMFIT_RENT_SNAPSHOT__: JSON.stringify(rentBenchmarks) },
})
