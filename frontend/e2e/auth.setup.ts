import { test as setup, expect } from '@playwright/test'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const authFile = path.join(__dirname, '.auth/user.json')

setup('authenticate', async ({ page }) => {
  const email = process.env.E2E_EMAIL
  const password = process.env.E2E_PASSWORD

  if (!email || !password) {
    console.warn('E2E_EMAIL / E2E_PASSWORD not set — skipping auth setup')
    await page.context().storageState({ path: authFile })
    return
  }

  await page.goto('/signin')
  await page.waitForLoadState('networkidle')

  await page.locator('input[type="email"], input[name="email"], input[placeholder*="mail" i]').first().fill(email)
  await page.locator('input[type="password"], input[name="password"]').first().fill(password)
  await page.locator('button[type="submit"], button:has-text("Sign in"), button:has-text("Log in")').first().click()

  await page.waitForURL(url => !url.pathname.includes('signin'), { timeout: 15000 })
  await expect(page.locator('body')).toBeVisible()

  await page.context().storageState({ path: authFile })
})
