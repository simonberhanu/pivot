<script setup lang="ts">
import { Mail, Unlink } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import type { ContactLinkCreate, LinkedContact } from '@/api/types'
import { initials, monoDate } from '@/lib/format'

defineProps<{ contacts: LinkedContact[]; busy: boolean }>()
const emit = defineEmits<{ add: [body: ContactLinkCreate]; remove: [id: string] }>()

const RELATIONS = [
  { id: 'recruiter', label: 'Recruiter' },
  { id: 'hiring_manager', label: 'Hiring manager' },
  { id: 'interviewer', label: 'Interviewer' },
  { id: 'referrer', label: 'Referrer' },
  { id: 'other', label: 'Other' },
] as const
const label = (id: string) => RELATIONS.find((r) => r.id === id)?.label ?? id

const open = ref(false)
const form = reactive({ name: '', title: '', email: '', relation: 'recruiter' as ContactLinkCreate['relation'] })

function submit() {
  if (!form.name.trim()) return
  emit('add', {
    relation: form.relation,
    contact: { name: form.name.trim(), title: form.title || null, email: form.email || null },
  })
  Object.assign(form, { name: '', title: '', email: '', relation: 'recruiter' })
  open.value = false
}
</script>

<template>
  <div class="contacts">
    <p v-if="!contacts.length && !open" class="empty">Add the recruiter, hiring manager or whoever referred you.</p>
    <div v-for="c in contacts" :key="c.contact.id" class="contact">
      <span class="avatar" aria-hidden="true">{{ initials(c.contact.name) }}</span>
      <div class="who">
        <div class="name">{{ c.contact.name }}</div>
        <div class="role">{{ [c.contact.title, label(c.relation)].filter(Boolean).join(' · ') }}</div>
        <div v-if="c.contact.last_contacted_on" class="meta faint">LAST CONTACT {{ monoDate(c.contact.last_contacted_on).slice(4) }}</div>
      </div>
      <a v-if="c.contact.email" class="icon-btn boxed" :href="`mailto:${c.contact.email}`" :aria-label="`Email ${c.contact.name}`">
        <Mail :size="18" />
      </a>
      <button type="button" class="icon-btn" :aria-label="`Remove ${c.contact.name} from this role`" @click="emit('remove', c.contact.id)">
        <Unlink :size="16" />
      </button>
    </div>

    <form v-if="open" class="form" @submit.prevent="submit">
      <label class="field"><span>Name</span><input v-model="form.name" class="input" required maxlength="200" /></label>
      <div class="form-grid">
        <label class="field"><span>Title</span><input v-model="form.title" class="input" maxlength="200" /></label>
        <label class="field">
          <span>Relation</span>
          <select v-model="form.relation" class="input">
            <option v-for="r in RELATIONS" :key="r.id" :value="r.id">{{ r.label }}</option>
          </select>
        </label>
      </div>
      <label class="field"><span>Email</span><input v-model="form.email" class="input" type="email" /></label>
      <div class="row">
        <button type="button" class="btn" @click="open = false">Cancel</button>
        <button type="submit" class="btn btn-primary" :disabled="busy">Add contact</button>
      </div>
    </form>
    <button v-else type="button" class="btn btn-dashed" @click="open = true">Add contact</button>
  </div>
</template>

<style scoped>
.contacts {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.contact {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: 12px;
  background: var(--bg);
  border: 1px solid var(--border);
}
.avatar {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 50%;
  background: var(--surface-2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  color: var(--muted);
}
.who {
  flex: 1;
  min-width: 0;
}
.name {
  font-size: 15px;
  font-weight: 600;
}
.role {
  font-size: 13px;
  color: var(--muted);
}
.meta {
  margin-top: 2px;
  font-size: 11px;
}
.boxed {
  border: 1px solid var(--border);
  border-radius: 10px;
}
.icon-btn {
  color: var(--muted);
}
.form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--border);
}
.row {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
</style>
