const fs = require('fs');
const path = require('path');

function loadLocalEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === '') {
      process.env[key] = value;
    }
  }
}

loadLocalEnv();

const BASE = 'https://cook-kwees-fedex-shipping.vercel.app';
const CASE_ID = '00003008';
const PKG_ROOT = path.join(
  process.env.USERPROFILE || '',
  'Downloads',
  `TAloha_FedEx_Validation_Case${CASE_ID}`
);

const US_ACCOUNT = {
  accountNumber: String(process.env.FEDEX_TEST_ACCOUNT_NUMBER || '').trim(),
  customerName: 'TAloha Validation Test',
  street: '15 W 18TH ST FL 7',
  city: 'NEW YORK',
  state: 'NY',
  postalCode: '10011',
  country: 'US',
};

function requireTestAccount() {
  if (!US_ACCOUNT.accountNumber) {
    throw new Error('Set FEDEX_TEST_ACCOUNT_NUMBER in .env or the environment (sandbox/test account, not live billing).');
  }
}

async function waitForFedExLogo(page) {
  await page.waitForSelector('.fedex-logo-wrap img', { state: 'visible', timeout: 15000 });
  await page.waitForResponse(
    (r) => r.url().includes('Logo.png') && r.status() === 200,
    { timeout: 15000 }
  ).catch(() => null);
  await page.waitForFunction(() => {
    const img = document.querySelector('.fedex-logo-wrap img');
    return img && img.complete && img.naturalWidth > 0;
  }, { timeout: 15000 });
  await page.waitForTimeout(200);
}

async function passEula(page) {
  await page.goto(`${BASE}/eula.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.setItem('ta_fedex_eula_accepted', 'true');
    localStorage.setItem('ta_fedex_eula_version', 'v4_202406');
  });
}

async function fillUSAddress(page) {
  requireTestAccount();
  await page.fill('#accountNumber', US_ACCOUNT.accountNumber);
  await page.fill('#customerName', US_ACCOUNT.customerName);
  await page.fill('#street', US_ACCOUNT.street);
  await page.fill('#city', US_ACCOUNT.city);
  await page.fill('#state', US_ACCOUNT.state);
  await page.fill('#postalCode', US_ACCOUNT.postalCode);
  await page.selectOption('#country', US_ACCOUNT.country);
}

async function ensureRateDemoMerchant(request, storeId) {
  requireTestAccount();
  const addressBody = {
    storeId,
    accountNumber: US_ACCOUNT.accountNumber,
    customerName: US_ACCOUNT.customerName,
    address: {
      street: US_ACCOUNT.street,
      city: US_ACCOUNT.city,
      stateOrProvinceCode: US_ACCOUNT.state,
      postalCode: US_ACCOUNT.postalCode,
      countryCode: US_ACCOUNT.country,
    },
  };

  const addrRes = await request.post(`${BASE}/api/register/address`, { data: addressBody });
  const addrData = await addrRes.json();
  if (addrData.mfaBypass) return;

  const token = addrData.accountAuthToken || addrData.mfaOptions?.[0]?.accountAuthToken;
  if (!token) return;

  await request.post(`${BASE}/api/register/invoice-validate`, {
    data: {
      ...addressBody,
      accountAuthToken: token,
      invoiceDetail: {
        number: '234562278',
        currency: 'USD',
        amount: '234.00',
        date: '2026-05-15',
      },
      locale: 'en_US',
    },
  });
}

module.exports = {
  BASE,
  CASE_ID,
  PKG_ROOT,
  US_ACCOUNT,
  waitForFedExLogo,
  passEula,
  fillUSAddress,
  ensureRateDemoMerchant,
};
