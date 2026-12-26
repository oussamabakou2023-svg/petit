import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  base: '/my-game/', /petit/ <--- ضع اسم المستودع هنا بين الشرطتين
  plugins: [react(), tailwindcss(), viteSingleFile()],
})
