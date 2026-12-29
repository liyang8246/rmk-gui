<script lang='ts'>
  import { iconNodes } from '../../lib/icons'

  interface Props {
    'icon': string
    'width'?: number
    'height'?: number
    'class'?: string
    'aria-hidden'?: 'true' | 'false' | boolean
  }

  const { icon, width = 24, height = width, class: klass }: Props = $props()

  function mountIcon(node: SVGSVGElement) {
    node.replaceChildren(iconNodes(icon))
  }
</script>

<svg
  class={klass}
  {width}
  {height}
  viewBox='0 0 24 24'
  aria-hidden='true'
  {@attach mountIcon}
></svg>
