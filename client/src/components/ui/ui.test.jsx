// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Password } from './index'
it('reveals and hides the password without changing the input', () => {
  render(<Password field={{ name: 'password' }} />)
  const input = screen.getByLabelText('Password')
  fireEvent.change(input, { target: { value: 'A private value' } })
  expect(input.type).toBe('password')
  fireEvent.click(screen.getByLabelText('Show password'))
  expect(input.type).toBe('text')
  fireEvent.click(screen.getByLabelText('Hide password'))
  expect(input.value).toBe('A private value')
  expect(input.type).toBe('password')
})
