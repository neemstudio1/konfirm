import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vide l'écran entre deux tests (Vitest tourne sans globales).
afterEach(() => cleanup())
