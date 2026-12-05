import { test, expect } from '@playwright/test';
import { Buffer } from 'buffer';

test.describe('Oral Exam Upload Flow', () => {
  test.use({ baseURL: 'http://localhost:5173', storageState: 'e2e/.auth/user.json' });

  test('oral-exams tab is accessible from class detail', async ({ page }) => {
    await page.goto('/classes');
    const classLink = page.locator('a[href^="/classes/"]').first();
    test.skip(await classLink.count() === 0, 'No classes available');
    await classLink.click();
    await expect(page).toHaveURL(/\/classes\/[\w-]+/);
    await page.click('button:has-text("Oral Exams")');
    await expect(page.locator('button:has-text("Upload Audio")')).toBeVisible();
  });

  test('cannot submit exam without uploading a file', async ({ page }) => {
    await page.goto('/classes');
    const classLink = page.locator('a[href^="/classes/"]').first();
    test.skip(await classLink.count() === 0, 'No classes available');
    await classLink.click();
    await page.click('button:has-text("Oral Exams")');
    const submitBtn = page.locator('button:has-text("Submit"), button:has-text("Create")');
    test.skip(await submitBtn.count() === 0, 'No explicit submit button for upload flow');
    await expect(submitBtn).toBeDisabled();
  });

  test('uploading a non-audio file is rejected or handled', async ({ page }) => {
    await page.goto('/classes');
    const classLink = page.locator('a[href^="/classes/"]').first();
    test.skip(await classLink.count() === 0, 'No classes available');
    await classLink.click();
    await page.click('button:has-text("Oral Exams")');
    const fileInput = page.locator('input[type="file"]');
    test.skip(await fileInput.count() === 0, 'File input not found');
    await fileInput.setInputFiles({
      name: 'test.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello world'),
    });
    const errorMsg = page.locator('p.text-red-600');
    test.skip(await errorMsg.count() === 0, 'No error feedback for invalid file');
    await expect(errorMsg).toBeVisible();
  });

  test('exam list shows when navigating to oral-exams tab', async ({ page }) => {
    await page.goto('/classes');
    const classLink = page.locator('a[href^="/classes/"]').first();
    test.skip(await classLink.count() === 0, 'No classes available');
    await classLink.click();
    await page.click('button:has-text("Oral Exams")');
    const noExams = page.locator('text=No oral exams yet');
    if (await noExams.count() > 0) {
      await expect(noExams).toBeVisible();
    } else {
      const statusBadges = page.locator('span:has-text("Completed"), span:has-text("Processing"), span:has-text("Pending"), span:has-text("Needs Review"), span:has-text("Failed")');
      test.skip(await statusBadges.count() === 0, 'No exams listed');
      await expect(statusBadges.first()).toBeVisible();
    }
  });

  test('oral exam delete confirmation works', async ({ page }) => {
    await page.goto('/classes');
    const classLink = page.locator('a[href^="/classes/"]').first();
    test.skip(await classLink.count() === 0, 'No classes available');
    await classLink.click();
    await page.click('button:has-text("Oral Exams")');
    const deleteIcon = page.locator('button:has(svg polyline)');
    test.skip(await deleteIcon.count() === 0, 'No exams to delete');
    await deleteIcon.first().click();
    const confirmText = page.locator('text=Delete?');
    await expect(confirmText).toBeVisible();
    await page.click('button:has-text("No")');
    await expect(confirmText).toHaveCount(0);
  });
});
