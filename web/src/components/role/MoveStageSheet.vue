<script setup lang="ts">
import { ref } from 'vue'
import type { CloseReason, Stage, StageChange } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { CLOSE_REASONS, OPEN_STAGES, STAGE_LABEL } from '@/lib/stages'

defineProps<{ current: Stage; busy: boolean }>()
const emit = defineEmits<{ close: []; move: [body: StageChange] }>()
const closing = ref(false)
const reason = ref<CloseReason>('rejected')
</script>

<template>
  <BottomSheet label="Move stage" @close="emit('close')">
    <div v-if="!closing" class="list">
      <button
        v-for="s in OPEN_STAGES"
        :key="s"
        type="button"
        class="opt"
        :class="`stage-${s}`"
        :disabled="s === current || busy"
        @click="emit('move', { to: s })"
      >
        <span class="dot" aria-hidden="true" />
        {{ STAGE_LABEL[s] }}
        <span v-if="s === current" class="meta faint now">CURRENT</span>
      </button>
      <button v-if="current !== 'closed'" type="button" class="opt stage-closed" @click="closing = true">
        <span class="dot" aria-hidden="true" />Close this role…
      </button>
    </div>
    <form v-else class="list" @submit.prevent="emit('move', { to: 'closed', close_reason: reason })">
      <fieldset>
        <legend>Why is it closing?</legend>
        <label v-for="r in CLOSE_REASONS" :key="r.id" class="radio">
          <input v-model="reason" type="radio" name="reason" :value="r.id" />
          {{ r.label }}
        </label>
      </fieldset>
      <div class="row">
        <button type="button" class="btn" @click="closing = false">Back</button>
        <button type="submit" class="btn btn-primary" :disabled="busy">Close role</button>
      </div>
    </form>
  </BottomSheet>
</template>

<style scoped>
.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.opt {
  min-height: 52px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--text);
  font-size: 15px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
}
.opt:disabled {
  cursor: default;
  opacity: 0.7;
}
.dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--s-dot);
  box-shadow: var(--s-glow);
}
.now {
  margin-left: auto;
  font-size: 11px;
}
fieldset {
  border: 0;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
legend {
  font-size: 14px;
  color: var(--muted);
  margin-bottom: 6px;
}
.radio {
  min-height: var(--tap);
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 15px;
}
.radio input {
  width: 20px;
  height: 20px;
  accent-color: var(--check);
}
.row {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 8px;
}
</style>
