import { test, expect } from '@playwright/test'

test.describe('Sign-in validation and navigation', () => {
  test('shows password mismatch error when signing up', async ({ page }) => {
    await page.goto('/signin')
    await page.getByRole('button', { name: 'Sign up' }).click()

    await page.getByLabel('Full Name').fill('E2E Tester')
    await page.getByLabel('Email').fill('tester@example.com')
    await page.getByLabel('Password').fill('secret123')
    await page.getByLabel('Confirm Password').fill('different456')

    await page.getByRole('button', { name: 'Create Account' }).click()
    await expect(page.getByText('Passwords do not match')).toBeVisible()
  })

  test('toggles between sign-in and sign-up modes', async ({ page }) => {
    await page.goto('/signin')
    await page.getByRole('button', { name: 'Sign up' }).click()

    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
    await expect(page.getByLabel('Full Name')).toBeVisible()

    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  })
})
