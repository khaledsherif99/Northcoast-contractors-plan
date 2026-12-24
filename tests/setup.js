import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(cleanup)

// most tests press twice at once; confirm.test.jsx checks the real wait
vi.mock('../src/ui/confirmAfter.js', () => ({ CONFIRM_AFTER: 0 }))
