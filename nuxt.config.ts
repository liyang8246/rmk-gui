import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  // Client-only: the rynk transport and its wasm client cannot render on a server.
  ssr: false,
  compatibilityDate: '2026-09-28',
  future: { compatibilityVersion: 5 },
  modules: [
    '@pinia/nuxt',
    '@nuxt/eslint',
    'reka-ui/nuxt',
    '@nuxt/icon',
    '@nuxtjs/color-mode',
    '@formkit/auto-animate/nuxt',
    '@nuxt/fonts',
  ],
  // Bundle icons at build time: the Tauri app has no network to reach the Iconify API.
  icon: { clientBundle: { scan: true } },
  // Same reason: HarmonyOS Sans ships in public/fonts, resolved by the local provider.
  // The file is a variable font, so these two ends only set the declared `font-weight`
  // range on the @font-face; the provider publishes one axis-driven face from the file.
  fonts: {
    families: [
      { name: 'HarmonyOS Sans SC', provider: 'local', weights: ['100 900'] },
    ],
  },
  css: ['~/assets/css/main.css'],
  eslint: { config: { standalone: false } },
  vite: { plugins: [tailwindcss()] },
})
