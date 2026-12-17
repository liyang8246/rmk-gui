<script lang='ts'>
  import type { ModifierCombination } from '../rynk'
  import { MOD_FLAGS } from '../lib/keycode'
  import ToggleChip from './ui/ToggleChip.svelte'

  interface Props {
    mods: ModifierCombination
    ontoggle: (flag: keyof ModifierCombination) => void
  }

  const { mods, ontoggle }: Props = $props()
</script>

{#each ['left', 'right'] as side (side)}
  <div class='modifier-cluster' role='group' aria-label={`${side} modifiers`}>
    {#each MOD_FLAGS.filter(([flag]) => flag.startsWith(side)) as [flag, , label] (flag)}
      <ToggleChip pressed={mods[flag]} onclick={() => ontoggle(flag)}>{label}</ToggleChip>
    {/each}
  </div>
{/each}
