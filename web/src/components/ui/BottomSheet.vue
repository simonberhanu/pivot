<script setup lang="ts">
/* A modal bottom sheet on the native <dialog>: focus trap, Esc and inert background for free. */
import { X } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref } from 'vue'

withDefaults(defineProps<{ label: string; tall?: boolean; showTitle?: boolean }>(), {
  tall: false,
  showTitle: true,
})
const emit = defineEmits<{ close: [] }>()
const el = ref<HTMLDialogElement>()

onMounted(() => {
  el.value?.showModal()
  document.body.style.overflow = 'hidden'
})
onBeforeUnmount(() => {
  document.body.style.overflow = ''
})

function onCancel(e: Event) {
  e.preventDefault()
  emit('close')
}
function onBackdrop(e: MouseEvent) {
  if (e.target === el.value) emit('close')
}
</script>

<template>
  <dialog ref="el" class="sheet" :class="{ tall }" :aria-label="label" @cancel="onCancel" @click="onBackdrop">
    <div class="panel">
      <div class="grabber" aria-hidden="true"><span /></div>
      <div class="head" :class="{ bare: !showTitle }">
        <h2 v-if="showTitle" class="title">{{ label }}</h2>
        <slot name="head" />
        <button type="button" class="icon-btn close" aria-label="Close" @click="emit('close')">
          <span><X :size="16" /></span>
        </button>
      </div>
      <div class="body"><slot /></div>
      <div v-if="$slots.footer" class="footer"><slot name="footer" /></div>
    </div>
  </dialog>
</template>

<style scoped>
/* Phones: a sheet from the bottom. Desktop: tall sheets become a right-hand panel, short ones a centred dialog. */
.sheet {
  padding: 0;
  border: 0;
  margin: auto auto 0;
  width: 100%;
  max-width: 480px;
  max-height: 92dvh;
  background: transparent;
  color: var(--text);
  overflow: visible;
}
.sheet.tall {
  height: 92dvh;
}
.sheet::backdrop {
  background: var(--scrim);
}
.panel {
  display: flex;
  flex-direction: column;
  max-height: 92dvh;
  height: 100%;
  background: var(--surface);
  border: 1px solid var(--border);
  border-bottom: 0;
  border-radius: 24px 24px 0 0;
  box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.45), var(--card-glow);
  animation: rise 0.22s ease-out;
}
@keyframes rise {
  from {
    transform: translateY(24px);
    opacity: 0.6;
  }
}
@keyframes slide {
  from {
    transform: translateX(32px);
    opacity: 0.6;
  }
}
@media (min-width: 1024px) {
  .sheet {
    margin: auto;
    max-width: 520px;
    max-height: 86dvh;
  }
  .panel {
    max-height: 86dvh;
    border: 1px solid var(--border);
    border-radius: 20px;
  }
  .sheet.tall {
    margin: 0 0 0 auto;
    max-width: 560px;
    height: 100dvh;
    max-height: 100dvh;
  }
  .sheet.tall .panel {
    max-height: 100dvh;
    border-radius: 0;
    border-width: 0 0 0 1px;
    animation-name: slide;
  }
  .grabber {
    visibility: hidden;
    height: 12px;
  }
  .footer {
    padding-bottom: 16px;
  }
}
.grabber {
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.grabber span {
  width: 36px;
  height: 5px;
  border-radius: 3px;
  background: var(--track);
}
.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px 4px 20px;
  flex: none;
}
.head.bare {
  justify-content: flex-end;
}
.title {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.01em;
  flex: 1;
}
.close {
  color: var(--muted);
  margin-left: auto;
}
.close span {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--surface-2);
  display: flex;
  align-items: center;
  justify-content: center;
}
.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px 20px 24px;
}
.footer {
  flex: none;
  display: flex;
  gap: 10px;
  padding: 12px 20px calc(12px + var(--safe-bottom));
  border-top: 1px solid var(--border);
  background: var(--surface);
}
</style>
