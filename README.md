# cookKwees-fedex-shipping

FedEx REST middleware for Ecwid (TAloha Phase 2 Integrator).

## Production URLs

| Purpose | URL |
|---------|-----|
| App / connect UI (Ecwid iframe) | `https://cook-kwees-fedex-shipping.vercel.app/?store_id={STORE_ID}` |
| EULA | `https://cook-kwees-fedex-shipping.vercel.app/eula.html?store_id={STORE_ID}` |
| Registration | `https://cook-kwees-fedex-shipping.vercel.app/settings.html?store_id={STORE_ID}` |
| Ecwid shipping endpoint | `https://cook-kwees-fedex-shipping.vercel.app/api/shipping-v2` |

Ecwid posts `storeId` in the shipping request body. Merchants must register with that same Ecwid store ID so Redis keys match.

## Ecwid Partner App packaging checklist

### In Ecwid Developers / App Market

1. Create or open the Partner App under Technology Aloha.
2. Scopes (minimum): `add_shipping_method`, `read_store_profile` (add more if you need orders later).
3. Endpoints:
   - **iframeUrl** (Native app / settings): `https://cook-kwees-fedex-shipping.vercel.app/`
   - **shippingUrl**: `https://cook-kwees-fedex-shipping.vercel.app/api/shipping-v2`
4. Send `shippingUrl` to Ecwid API support if the dashboard requires manual enablement.
5. Listing assets: name, short/long description, icon, screenshots, support email, privacy policy URL.
6. Pricing / billing: decide free vs paid (Ecwid `charge` scope if monetizing in-app).

### Merchant flow (after install)

1. Merchant opens app in Ecwid admin → connect UI loads with `store_id`.
2. Accept FedEx EULA → register FedEx account (address + invoice/PIN).
3. Child credentials saved in Redis under `merchant:{storeId}`.
4. Checkout calls `shipping-v2` → FedEx Comprehensive Rates for that merchant.

### Regions

Approved integrator regions: **US, CAN, LAC** only until additional validation.

## Env (Vercel Production)

- `TALOHA_FEDEX_BASE_URL` = `https://apis.fedex.com`
- `TALOHA_FEDEX_CLIENT_ID` / `TALOHA_FEDEX_CLIENT_SECRET` = production keys
- Upstash `KV_*` for merchant credential storage

Phase 1 Cook Kwee’s still uses `FEDEX_*` + `/api/shipping`.
