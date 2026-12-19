import { computed } from 'vue'
import { useMe } from '@/api/queries'
import { zoned } from './format'

/** The user's time zone (from their profile, else the browser's). */
export function useTimeZone() {
  const me = useMe()
  return computed(() => me.data.value?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC')
}

/** Today's date (YYYY-MM-DD) in the user's time zone. */
export function useToday() {
  const tz = useTimeZone()
  return computed(() => zoned(new Date().toISOString(), tz.value).date)
}
