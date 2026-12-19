<script setup lang="ts">
/* Renders the small Markdown subset job descriptions use (## headings, - bullets, paragraphs) without v-html. */
import { computed } from 'vue'

type Block = { kind: 'h'; text: string } | { kind: 'ul'; items: string[] } | { kind: 'p'; text: string }

const props = defineProps<{ source: string }>()

const blocks = computed<Block[]>(() => {
  const out: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length) out.push({ kind: 'p', text: para.join(' ') })
    para = []
  }
  for (const raw of props.source.split('\n')) {
    const line = raw.trim()
    if (!line) {
      flush()
      continue
    }
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    const bullet = line.match(/^[-*•]\s+(.*)$/)
    if (heading) {
      flush()
      out.push({ kind: 'h', text: heading[1]! })
    } else if (bullet) {
      flush()
      const last = out[out.length - 1]
      if (last?.kind === 'ul') last.items.push(bullet[1]!)
      else out.push({ kind: 'ul', items: [bullet[1]!] })
    } else {
      para.push(line)
    }
  }
  flush()
  return out
})
</script>

<template>
  <div class="md">
    <template v-for="(b, i) in blocks" :key="i">
      <h3 v-if="b.kind === 'h'">{{ b.text }}</h3>
      <ul v-else-if="b.kind === 'ul'">
        <li v-for="(item, j) in b.items" :key="j">{{ item }}</li>
      </ul>
      <p v-else>{{ b.text }}</p>
    </template>
  </div>
</template>

<style scoped>
.md {
  font-size: 14px;
  line-height: 1.55;
  color: var(--muted);
}
.md h3 {
  margin: 16px 0 4px;
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
}
.md h3:first-child {
  margin-top: 0;
}
.md p {
  margin: 0 0 8px;
}
.md ul {
  margin: 0 0 8px;
  padding-left: 18px;
}
</style>
