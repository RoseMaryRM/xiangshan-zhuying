<template>
  <view class="zs-icon" :style="{ width: size + 'px', height: size + 'px' }">
    <svg
      class="zs-svg"
      viewBox="0 0 24 24"
      :width="size"
      :height="size"
      fill="none"
      stroke="currentColor"
      :stroke-width="strokeWidth"
      stroke-linecap="square"
      stroke-linejoin="miter"
    >
      <template v-for="(el, i) in parts" :key="i">
        <path v-if="el[0] === 'p'" :d="el[1]" />
        <path v-else-if="el[0] === 'f'" :d="el[1]" fill="currentColor" stroke="none" />
        <circle
          v-else-if="el[0] === 'c'"
          :cx="el[1]"
          :cy="el[2]"
          :r="el[3]"
          :fill="el[4] === 'f' ? 'currentColor' : 'none'"
          :stroke="el[4] === 'f' ? 'none' : 'currentColor'"
        />
        <line v-else-if="el[0] === 'l'" :x1="el[1]" :y1="el[2]" :x2="el[3]" :y2="el[4]" />
        <rect v-else-if="el[0] === 'r'" :x="el[1]" :y="el[2]" :width="el[3]" :height="el[4]" :rx="el[5] || 0" />
      </template>
    </svg>
  </view>
</template>

<script setup>
/**
 * AppIcon.vue —— 机能简约风图标
 * 线条几何化、单色描边、跟随父级文字颜色（currentColor），夜晚模式自动反色
 */
import { computed } from 'vue'
import { iconParts } from '../utils/icons'

const props = defineProps({
  name: { type: String, required: true },
  /** 尺寸（px） */
  size: { type: [Number, String], default: 20 },
  /** 描边粗细 */
  strokeWidth: { type: [Number, String], default: 1.5 },
})

const parts = computed(() => iconParts(props.name))
</script>

<style lang="scss" scoped>
.zs-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  line-height: 0;
  vertical-align: middle;
}
.zs-svg {
  display: block;
  overflow: visible;
}
</style>
