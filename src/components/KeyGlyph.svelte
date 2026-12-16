<script lang='ts'>
  import type { KeyIcon } from '../lib/icons'
  import { keyGlyph } from '../lib/icons'

  const { icon, size }: { icon: KeyIcon, size: number } = $props()
  const glyph = $derived(keyGlyph(icon))
</script>

<svg
  aria-hidden='true'
  role='img'
  width={size}
  height={size}
  viewBox='0 0 24 24'
  fill='none'
  stroke='currentColor'
  stroke-linecap='round'
  stroke-linejoin='round'
>
  <path d={glyph.path} transform={glyph.transform} stroke-width={glyph.strokeWidth} />
</svg>
