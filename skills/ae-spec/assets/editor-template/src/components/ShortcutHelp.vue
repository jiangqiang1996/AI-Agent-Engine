<script setup>
/** 快捷键帮助浮层：按钮与快捷键的对照表 */
import { SHORTCUT_HELP, shortcutLabel } from '../shortcuts.js'

defineProps({ platform: { type: String, default: '' } })
const emit = defineEmits(['close'])
</script>

<template>
  <div class="shortcut-mask" @click.self="emit('close')">
    <div class="shortcut-panel" role="dialog" aria-label="快捷键">
      <header>
        <strong>快捷键</strong>
        <button title="关闭（Esc）" @click="emit('close')">✕</button>
      </header>
      <table>
        <tbody>
          <tr v-for="item in SHORTCUT_HELP" :key="item.action">
            <td class="key"><kbd>{{ shortcutLabel(item.action, platform) }}</kbd></td>
            <td>{{ item.text }}</td>
          </tr>
        </tbody>
      </table>
      <p class="shortcut-tip">在输入框或就地改字时，除保存与缩放外的快捷键交给输入框本身处理。</p>
    </div>
  </div>
</template>
