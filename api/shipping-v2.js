// api/shipping-v2.js
// Multi-merchant FedEx shipping endpoint (Phase 2)
// Uses TAloha integrator credentials + per-merchant child credentials from Redis.

const axios                = require("axios");
const { getMerchant }      = require("../lib/db");
const { getMerchantToken } = require("../lib/fedex-auth");

// ─── Config ────────────────────────────────────────────────────────────────────
const ALLOWED_SERVICES = new Set([
  "FEDEX_GROUND",
  "GROUND_HOME_DELIVERY",
  "FEDEX_2_DAY",
  "FEDEX_2_DAY_AM",
  "STANDARD_OVERNIGHT",
  "PRIORITY_OVERNIGHT",
  "FIRST_OVERNIGHT",
]);

// Cook Kwee's (43389186) ships FedEx 2nd Day only — Phase 1 behavior.
const SECOND_DAY_ONLY_STORES = new Set(["43389186"]);

const SERVICE_NAMES = {
  FEDEX_GROUND:         "FedEx Ground",
  GROUND_HOME_DELIVERY: "FedEx Home Delivery",
  FEDEX_2_DAY:          "FedEx 2nd Day",
  FEDEX_2_DAY_AM:       "FedEx 2nd Day AM",
  STANDARD_OVERNIGHT:   "FedEx Standard Overnight",
  PRIORITY_OVERNIGHT:   "FedEx Priority Overnight",
  FIRST_OVERNIGHT:      "FedEx First Overnight",
};

function formatServiceName(serviceType) {
  return SERVICE_NAMES[serviceType] || serviceType;
}

// Ecwid Custom Shipping drops options that omit description or send
// transitDays as a number/null. Fulfilment type must use British spelling.
function toEcwidShippingOption(detail, ratedShipment) {
  const rate = parseFloat(ratedShipment.totalNetCharge);
  if (!Number.isFinite(rate)) return null;

  const daysRaw = detail.commit?.transitDays;
  const transit = daysRaw != null && daysRaw !== "" ? String(daysRaw) : "2";
  const dayCount = parseInt(transit, 10);
  const description =
    Number.isFinite(dayCount) && dayCount === 1
      ? "1 business day"
      : `${transit} business days`;

  return {
    title: formatServiceName(detail.serviceType),
    rate,
    transitDays: transit,
    description,
    fulfilmentType: "SHIPPING",
  };
}

// ─── Address Validation ────────────────────────────────────────────────────────
function isCompleteAddress(address) {
  return (
    address?.street &&
    address?.city &&
    address?.postalCode &&
    address?.stateOrProvinceCode &&
    address?.countryCode
  );
}

// ─── Main Handler ──────────────────────────────────────────────────────────────
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Ecwid Custom Shipping posts storeId in the body; query param also supported.
  const storeId = String(req.query.storeId || req.body?.storeId || "").trim();
  if (!storeId) {
    console.error("Missing storeId in query/body");
    return res.status(200).json({ id: req.body?.id, shippingOptions: [] });
  }

  try {
    const { id, cart } = req.body;
    const { shippingAddress, originAddress, weight } = cart;

    if (!isCompleteAddress(shippingAddress)) {
      console.log(`[${storeId}] Incomplete shipping address — skipping FedEx call`);
      return res.status(200).json({ id, shippingOptions: [] });
    }

    // Look up merchant credentials from Redis
    const merchant = await getMerchant(storeId);
    if (!merchant) {
      console.error(`[${storeId}] Merchant not found in DB`);
      return res.status(200).json({ id, shippingOptions: [] });
    }

    // Get CSP token using merchant's child credentials
    const token = await getMerchantToken(merchant.childKey, merchant.childSecret);

    // Build shipper address from Ecwid origin
    const shipperAddress = {
      streetLines:         [originAddress?.street?.trim() || ""],
      city:                originAddress?.city || "",
      stateOrProvinceCode: originAddress?.stateOrProvinceCode || "",
      postalCode:          originAddress?.postalCode || "",
      countryCode:         originAddress?.countryCode || "US",
    };

    // Build FedEx Comprehensive Rate request
    const rateRequest = {
      accountNumber: { value: merchant.accountNumber },
      requestedShipment: {
        shipper:   { address: shipperAddress },
        recipient: {
          address: {
            streetLines:         [shippingAddress.street],
            city:                shippingAddress.city,
            stateOrProvinceCode: shippingAddress.stateOrProvinceCode,
            postalCode:          shippingAddress.postalCode,
            countryCode:         shippingAddress.countryCode || "US",
            residential:         true,
          },
        },
        requestedPackageLineItems: [
          {
            weight: { units: "LB", value: weight || 1 },
          },
        ],
        pickupType:      "USE_SCHEDULED_PICKUP",
        rateRequestType: ["ACCOUNT"],
      },
    };

    console.log("FEDEX_RATE_REQUEST:", JSON.stringify(rateRequest, null, 2));

    // Call FedEx Comprehensive Rates API (per FedEx Validation Team guidance)
    const rateResponse = await axios.post(
      `${process.env.TALOHA_FEDEX_BASE_URL}/rate/v1/comprehensiverates/quotes`,
      rateRequest,
      {
        headers: {
          Authorization:  `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-locale":     "en_US",
        },
      }
    );

    console.log("FEDEX_RATE_RESPONSE:", JSON.stringify(rateResponse.data, null, 2));

    // Parse and filter rate results
    const shippingOptions = [];
    const rateDetails = rateResponse.data.output?.rateReplyDetails || [];

    for (const detail of rateDetails) {
      if (!ALLOWED_SERVICES.has(detail.serviceType)) continue;
      if (SECOND_DAY_ONLY_STORES.has(storeId) && detail.serviceType !== "FEDEX_2_DAY") continue;

      const ratedShipment = detail.ratedShipmentDetails?.[0];
      if (!ratedShipment) continue;

      const option = toEcwidShippingOption(detail, ratedShipment);
      if (option) shippingOptions.push(option);
    }

    console.log(
      `[${storeId}] Comprehensive Rates returned ${shippingOptions.length} options:`,
      JSON.stringify(shippingOptions)
    );
    return res.status(200).json({ id, shippingOptions });

  } catch (error) {
    console.error(
      `[${storeId}] FedEx API error:`,
      JSON.stringify(error.response?.data || error.message, null, 2)
    );
    return res.status(200).json({
      id: req.body?.id,
      shippingOptions: [],
    });
  }
};
