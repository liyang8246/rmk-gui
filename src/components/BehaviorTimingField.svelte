<script lang='ts'>
  import type { NumericBehaviorField } from '../stores'
  import { toast } from '../lib/toast.svelte'
  import { describeKeyboardError, keyboardStore } from '../stores'
  import FieldRow from './ui/FieldRow.svelte'

  interface Props {
    field: NumericBehaviorField
    label: string
  }

  const { field, label }: Props = $props()
  const id = $props.id()
  const behavior = $derived(keyboardStore.config?.behavior)

  function update(input: HTMLInputElement) {
    if (!behavior) return
    if (!input.validity.valid || input.value === '') {
      input.value = String(behavior[field])
      return
    }
    void keyboardStore
      .setBehavior({ ...behavior, [field]: input.valueAsNumber })
      .mapErr(e => toast.error(describeKeyboardError(e)))
  }
</script>

<FieldRow {label} for={id}>
  <input
    {id}
    class='desktop-number'
    type='number'
    min={0}
    max={65535}
    step={1}
    aria-label={label}
    value={behavior?.[field] ?? ''}
    disabled={!behavior}
    onchange={event => update(event.currentTarget)}
  />
  <span class='text-xs text-muted-foreground'>ms</span>
</FieldRow>
