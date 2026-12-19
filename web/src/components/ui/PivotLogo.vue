<script setup lang="ts">
withDefaults(defineProps<{ size?: number; wordmark?: boolean }>(), { size: 32, wordmark: true })
</script>

<template>
  <span class="logo">
    <svg :width="size" :height="size" viewBox="0 0 32 32" aria-hidden="true" class="mark">
      <rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="none" stroke="currentColor" stroke-width="2" />
      <path d="M11 22v-6.5a5 5 0 0 1 5-5h6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
      <path
        d="M19 7l3.5 3.5L19 14"
        fill="none"
        stroke="currentColor"
        stroke-width="2.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
      <circle cx="11" cy="22" r="2.6" fill="currentColor" />
    </svg>
    <span v-if="wordmark" class="word">pivot</span>
  </span>
</template>

<style scoped>
.logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}
.mark {
  color: var(--logo);
  filter: var(--logo-glow);
}
.word {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1;
  text-shadow: var(--word-glow);
}
</style>
