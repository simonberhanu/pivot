<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useCreateApplication } from '@/api/queries'
import type { ApplicationCreate } from '@/api/types'
import RoleForm from '@/components/role/RoleForm.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'

const router = useRouter()
const create = useCreateApplication()

async function submit(body: ApplicationCreate) {
  try {
    const app = await create.mutateAsync(body)
    router.replace(`/pipeline/role/${app.id}`)
  } catch {
    /* toast shown */
  }
}
</script>

<template>
  <BottomSheet label="Add a role" tall @close="router.push('/pipeline')">
    <RoleForm :busy="create.isPending.value" submit-label="Add to pipeline" show-stage @submit="submit" />
  </BottomSheet>
</template>
