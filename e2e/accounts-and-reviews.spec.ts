import { expect, signIn, test } from './helpers';

test('a new player signs up, sets their taste and platforms, and gets personal picks', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Username').fill('Dana_Plays');
  await page.getByLabel('Email').fill('dana@example.test');
  await page.getByLabel('Password').fill('a-long-test-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page).toHaveURL(/\/me\?welcome=1/);
  await expect(page.getByRole('heading', { name: 'Welcome, dana_plays!' })).toBeVisible();

  await page.locator('#taste-story').fill('10');
  await page.locator('#taste-graphics').fill('1');
  await page.getByText('Nintendo Switch', { exact: true }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved. Your picks are updated everywhere.')).toBeVisible();

  await page.getByRole('link', { name: 'see your picks' }).click();
  await expect(page.getByRole('heading', { name: 'Picked for dana_plays' })).toBeVisible();
  await expect(page.getByText(/for you$/).first()).toBeVisible();
});

test('sign-up rejects a taken username and a short password before calling the server', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Username').fill('ana');
  await page.getByLabel('Email').fill('another@example.test');
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Use at least 8 characters')).toBeVisible();

  await page.getByLabel('Password').fill('a-long-test-password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('That username is taken')).toBeVisible();
});

test('wrong passwords get a clear message', async ({ page }) => {
  await page.goto('/signin');
  await page.getByLabel('Email').fill('ana@example.test');
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('That email and password don’t match.')).toBeVisible();
});

test('a player writes, edits and deletes their review', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await signIn(page, 'cleo', '/games/horizon-zero-dawn');
  await expect(page.getByText('No reviews yet')).toBeVisible();

  await page.getByRole('button', { name: 'Write a review' }).click();
  await page.getByRole('button', { name: 'Post review' }).click();
  await expect(page.getByText('Give your review a title')).toBeVisible();

  await page.locator('#rating').fill('9');
  await page.locator('#story_rating').fill('10');
  await page.getByLabel('Headline').fill('Robot dinosaurs!');
  await page.getByRole('button', { name: 'Post review' }).click();

  const mine = page.getByRole('listitem').filter({ hasText: 'Robot dinosaurs!' });
  await expect(mine).toBeVisible();
  await expect(mine.getByText('You', { exact: true })).toBeVisible();
  await expect(mine.getByLabel('Rated 9 out of 10')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write a review' })).toHaveCount(0);

  await mine.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Headline').fill('Robot dinosaurs, still great');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Robot dinosaurs, still great')).toBeVisible();

  await page.getByRole('listitem').filter({ hasText: 'Robot dinosaurs, still great' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No reviews yet')).toBeVisible();
});

test('reviews from squadmates are marked, and admins can remove any review', async ({ page }) => {
  await signIn(page, 'ana', '/games/doom-2016');
  const bens = page.getByRole('listitem').filter({ hasText: 'Pure speed' });
  await expect(bens.getByText('Squad')).toBeVisible();
  await expect(bens.getByRole('button', { name: 'Remove (admin)' })).toBeVisible();
});

test('protected pages send you to sign in and then back', async ({ page }) => {
  await page.goto('/me');
  await expect(page).toHaveURL(/\/signin\?next=%2Fme/);
  await page.getByLabel('Email').fill('ben@example.test');
  await page.getByLabel('Password').fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/me$/);
});

test('sign-in ignores redirects to other sites', async ({ page }) => {
  await signIn(page, 'ben', '//evil.example/steal');
  await expect(page).toHaveURL(/localhost:4173\/$/);
});
