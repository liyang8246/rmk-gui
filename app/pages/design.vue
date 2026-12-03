<script setup lang="ts">
definePageMeta({ validate: () => import.meta.dev })

const RECIPE = [
  'card          bg-base-100 ring-1 ring-border',
  'current row   bg-soft text-content, icon text-brand',
  'nav hover     hover:text-content, icon group-hover:text-brand',
  'button hover  hover:bg-soft',
  'modal scrim   bg-overlay',
  'danger button text-error ring-1 ring-border hover:bg-error-soft',
]

const ALPHA = [
  { swatches: ['bg-content-muted'], step: '75%', tokens: 'content-muted', rule: 'Secondary text' },
  { swatches: ['bg-border'], step: '18%', tokens: 'border', rule: 'Hairline and ring' },
  { swatches: ['bg-soft', 'bg-success-soft', 'bg-error-soft'], step: '10%', tokens: 'soft · success-soft · error-soft', rule: 'Current item, hover, press, status chip' },
  { swatches: ['bg-overlay'], step: '45/65%', tokens: 'overlay', rule: 'Modal scrim, nothing else' },
]

const PICK = [
  { swatch: 'bg-base-300', need: 'App shell', token: 'base-300' },
  { swatch: 'bg-base-200', need: 'Sidebar, popover', token: 'base-200' },
  { swatch: 'bg-base-100', need: 'Card, modal, toast', token: 'base-100' },
  { swatch: 'bg-content', need: 'Body text', token: 'content' },
  { swatch: 'bg-content-muted', need: 'Secondary text', token: 'content-muted' },
  { swatch: 'bg-border', need: 'Divider, ring', token: 'border' },
  { swatch: 'bg-soft', need: 'Current item, button hover, press', token: 'soft' },
  { swatch: 'bg-brand', need: 'LED, progress, focus ring, nav icon', token: 'brand' },
  { swatch: 'bg-error', need: 'Danger foreground', token: 'error' },
  { swatch: 'bg-warning', need: 'Charging icon', token: 'warning' },
  { swatch: 'bg-success', need: 'Success icon', token: 'success' },
]

const BANNED = [
  { code: 'any /NN suffix', why: 'Alpha in a class forks the scale — a step that exists nowhere else' },
  { code: 'palette color', why: 'The 17 tokens are the whole palette; slate, zinc and white are not in it' },
  { code: 'stacked alpha', why: 'Translucent over translucent composites to a color no token describes' },
  { code: 'second soft step', why: 'One soft floor per color. 10 / 20 / 30 / 40 is how the old scale rotted' },
]
</script>

<template>
  <div class="size-full overflow-y-auto p-6">
    <pre class="font-mono text-xs text-content">{{ RECIPE.join('\n') }}</pre>

    <ul class="mt-10 divide-y divide-border">
      <li v-for="row in ALPHA" :key="row.step" class="flex items-center gap-3 py-2">
        <span class="flex shrink-0 items-center gap-1">
          <span
            v-for="swatch in row.swatches"
            :key="swatch"
            :class="swatch" class="size-4 rounded-sm ring-1 ring-border"
          />
        </span>
        <span class="w-16 shrink-0 font-mono text-xs text-content">{{ row.step }}</span>
        <span class="w-64 shrink-0 font-mono text-xs text-content-muted">{{ row.tokens }}</span>
        <span class="text-xs text-content-muted">{{ row.rule }}</span>
      </li>
    </ul>

    <ul class="mt-10 divide-y divide-border">
      <li v-for="row in PICK" :key="row.token" class="flex items-center gap-3 py-2">
        <span :class="row.swatch" class="size-4 shrink-0 rounded-sm ring-1 ring-border" />
        <span class="w-48 shrink-0 text-xs text-content">{{ row.need }}</span>
        <span class="font-mono text-xs text-content-muted">{{ row.token }}</span>
      </li>
    </ul>

    <ul class="mt-10 divide-y divide-border">
      <li v-for="row in BANNED" :key="row.code" class="flex items-center gap-3 py-2">
        <Icon name="lucide:x" class="size-3.5 shrink-0 text-error" />
        <span class="w-48 shrink-0 font-mono text-xs text-content">{{ row.code }}</span>
        <span class="text-xs text-content-muted">{{ row.why }}</span>
      </li>
    </ul>

    <p class="mt-10 max-w-prose text-xs text-content-muted">
      Body text 4.5:1 minimum, borders and UI 3:1, both themes, no exceptions.
      A color you cannot name here is a new token: add it to app/assets/css/main.css first.
    </p>
  </div>
</template>
