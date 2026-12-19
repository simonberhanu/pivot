import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MarkdownText from '@/components/ui/MarkdownText.vue'

describe('MarkdownText', () => {
  it('renders headings, bullets and paragraphs as elements, never raw HTML', () => {
    const w = mount(MarkdownText, {
      props: { source: '## About\nShip things.\n\n- One\n- Two\n\n<img src=x onerror=alert(1)>' },
    })
    expect(w.find('h3').text()).toBe('About')
    expect(w.findAll('li').map((li) => li.text())).toEqual(['One', 'Two'])
    expect(w.find('img').exists()).toBe(false)
    expect(w.text()).toContain('<img src=x onerror=alert(1)>')
  })
})
