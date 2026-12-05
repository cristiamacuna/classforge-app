import { test, expect } from '@playwright/test'

test.describe('Student management flows', () => {
  test('adds, edits, and removes a student inside a class', async ({ page }) => {
    const suffix = new Date().toISOString().replace(/[:.]/g, '-')
    const className = `E2E Students ${suffix}`
    const studentFirst = 'Lana'
    const studentLast = 'Bell'
    const studentEmail = 'lana.bell@example.com'
    const editedFirst = `${studentFirst} Updated`

    await page.goto('/classes')
    await page.getByRole('button', { name: 'New Class' }).click()
    await page.getByLabel('Class Name').fill(className)
    await page.getByRole('button', { name: 'B2' }).click()
    await page.getByLabel('Current Topic').fill('Student roster testing')
    await page.getByLabel('Description').fill('Class created for Playwright student tests.')
    await page.getByRole('button', { name: 'Create Class' }).click()

    const created = page.getByRole('button', { name: new RegExp(className) })
    await expect(created).toBeVisible({ timeout: 10_000 })
    await created.click()

    await expect(page).toHaveURL(/classes\/[^/]+/)
    await page.getByRole('button', { name: 'Students' }).click()

    await page.getByRole('button', { name: 'Add Student' }).first().click()
    await page.getByLabel('First Name').fill(studentFirst)
    await page.getByLabel('Last Name').fill(studentLast)
    await page.getByLabel('Email').fill(studentEmail)
    await page.getByRole('button', { name: 'Add Student' }).last().click()

    const fullName = `${studentFirst} ${studentLast}`
    await expect(page.getByText(fullName)).toBeVisible({ timeout: 10_000 })

    await page.locator('button[title="Edit student"]').first().click()
    await page.getByLabel('First Name').fill(editedFirst)
    await page.getByRole('button', { name: 'Save Changes' }).click()
    await expect(page.getByText(`${editedFirst} ${studentLast}`)).toBeVisible({ timeout: 10_000 })

    await page.locator('button[title="Remove student"]').first().click()
    await page.getByRole('button', { name: 'Yes' }).click()
    await expect(page.getByText(`${editedFirst} ${studentLast}`)).toHaveCount(0)

    await page.getByRole('button', { name: 'Delete' }).first().click()
    await expect(page.getByText('Delete Class?')).toBeVisible()
    await page.getByRole('button', { name: 'Delete' }).last().click()

    await expect(page).toHaveURL(/\/classes$/)
    await expect(page.getByRole('button', { name: new RegExp(className) })).toHaveCount(0)
  })
})
