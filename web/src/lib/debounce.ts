import { customRef, type Ref, watch } from 'vue'

/** A read-only ref that follows `source` after `ms` of quiet. */
export function refDebounced<T>(source: Ref<T>, ms: number): Ref<T> {
  let value = source.value
  let timer: ReturnType<typeof setTimeout> | undefined
  return customRef((track, trigger) => {
    watch(source, (v) => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        value = v
        trigger()
      }, ms)
    })
    return {
      get() {
        track()
        return value
      },
      set() {},
    }
  })
}
