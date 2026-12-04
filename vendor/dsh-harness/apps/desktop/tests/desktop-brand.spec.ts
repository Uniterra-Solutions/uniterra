import { describe, expect, it } from 'vitest'
import { desktopBrand } from '../scripts/desktop-brand.mjs'

describe('packaging brand', () => {
  it('carries the product version the application presents when one is given', () => {
    expect(desktopBrand({ DSH_DESKTOP_BRAND_PRODUCT_VERSION: '0.24.0' }).productVersion).toBe('0.24.0')
    expect(desktopBrand({ DSH_DESKTOP_BRAND_PRODUCT_VERSION: '  ' }).productVersion).toBeUndefined()
    expect(desktopBrand({}).productVersion).toBeUndefined()
  })
})
