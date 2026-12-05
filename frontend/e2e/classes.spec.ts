import { test, expect } from '@playwright/test'

test.describe('Class CRUD flows', () => {
  test('creates, edits, and deletes a class', async ({ page }) => {
    const suffix = new Date().toISOString().replace(/[:.]/g, '-')
    const baseName = `E2E Class ${suffix}`
    const updatedName = `${baseName} (edited)`

    await page.goto('/classes')
    await expect(page.getByRole('button', { name: 'New Class' })).toBeVisible()
    await page.getByRole('button', { name: 'New Class' }).click()

    await page.getByLabel('Class Name').fill(baseName)
    await page.getByRole('button', { name: 'B1' }).click()
    await page.getByLabel('Current Topic').fill('Playwright automation')
    await page.getByLabel('Description').fill('Automated test class.')
    await page.getByRole('button', { name: 'Create Class' }).click()

    const card = page.getByRole('button', { name: new RegExp(baseName) })
    await expect(card).toBeVisible({ timeout: 10_000 })
    await card.click()

    await expect(page).toHaveURL(/classes\/[^/]+/) // navigate to detail
    await expect(page.getByText(baseName)).toBeVisible()

    await page.getByRole('button', { name: 'Edit' }).click()
    await page.getByLabel('Class Name').fill(updatedName)
    await page.getByRole('button', { name: 'C1' }).click()
    await page.getByRole('button', { name: 'Save Changes' }).click()

    await expect(page.getByText(updatedName)).toBeVisible({ timeout: 10_000 })

    await page.getByRole('button', { name: 'Delete' }).first().click()
    await expect(page.getByText('Delete Class?')).toBeVisible()
    await page.getByRole('button', { name: 'Delete' }).last().click()

    await expect(page).toHaveURL(/\/classes$/)
    await expect(page.getByRole('button', { name: new RegExp(updatedName) })).toHaveCount(0)
  })
})
