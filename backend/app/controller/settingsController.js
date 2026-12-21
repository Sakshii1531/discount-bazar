import Joi from "joi";
import Setting from "../models/setting.js";
import Seller from "../models/seller.js";
import handleResponse from "../utils/helper.js";
import { buildKey, getOrSet, getTTL, invalidate } from "../services/cacheService.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import { normalizeFinanceSettings } from "../services/finance/financeSettingsService.js";
import {
  DEFAULT_PRODUCT_APPROVAL_CONFIG,
  normalizeProductApprovalConfig,
} from "../services/productModerationService.js";
import { isMediaUrl } from "../utils/mediaUrl.js";
import {
  parseCustomerCoordinates,
  getNearbySellerIdsForCustomer,
} from "../services/customerVisibilityService.js";

/** Allowed keys for settings update (strip unknown keys) */
const ALLOWED_KEYS = [
  "appName",
  "supportEmail",
  "supportPhone",
  "currencySymbol",
  "currencyCode",
  "timezone",
  "logoUrl",
  "faviconUrl",
  "primaryColor",
  "secondaryColor",
  "companyName",
  "taxId",
  "address",
  "aboutUsText",
  "privacyPolicyText",
  "termsConditionsText",
  "refundPolicyText",
  "deliveryPolicyText",
  "facebook",
  "twitter",
  "instagram",
  "linkedin",
  "youtube",
  "playStoreLink",
  "appStoreLink",
  "metaTitle",
  "metaDescription",
  "metaKeywords",
  "keywords",
  "returnDeliveryCommission",
  "deliveryPricingMode",
  "pricingMode",
  "customerBaseDeliveryFee",
  "riderBasePayout",
  "baseDeliveryCharge",
  "baseDistanceCapacityKm",
  "incrementalKmSurcharge",
  "deliveryPartnerRatePerKm",
  "fleetCommissionRatePerKm",
  "fixedDeliveryFee",
  "globalDeliveryTimeMinutes",
  "zeroDeliveryTimeMessage",
  "handlingFeeStrategy",
  "globalTaxRate",
  "minOrderValue",
  "minOrderValueAfterCoupon",
  "codEnabled",
  "onlineEnabled",
  "lowStockAlertsEnabled",
  "posCommissionEnabled",
  "posCouponsEnabled",
  "productApproval",
  "communication",
];

function flattenForMongoSet(prefix, value, target) {
  if (value === undefined) return;

  const isPlainObject =
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date);

  if (!isPlainObject) {
    target[prefix] = value;
    return;
  }

  const keys = Object.keys(value);
  if (!keys.length) {
    target[prefix] = value;
    return;
  }

  for (const key of keys) {
    flattenForMongoSet(`${prefix}.${key}`, value[key], target);
  }
}

/** Joi schema for validating settings update payload */
const hexColor = Joi.string()
  .trim()
  .allow("")
  .pattern(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
  .messages({ "string.pattern.base": "{#label} must be a hex colour like #08f7a7" });

const updateSettingsSchema = Joi.object({
  appName: Joi.string().allow("").max(200),
  supportEmail: Joi.string().email().allow("").max(200),
  supportPhone: Joi.string().allow("").max(50),
  currencySymbol: Joi.string().allow("").max(10),
  currencyCode: Joi.string().allow("").max(10),
  timezone: Joi.string().allow("").max(100),
  logoUrl: Joi.string().allow("").max(2000),
  faviconUrl: Joi.string().allow("").max(2000),
  // Brand colours become CSS variables in every app: hex only ("" = default).
  primaryColor: hexColor,
  secondaryColor: hexColor,
  companyName: Joi.string().allow("").max(200),
  taxId: Joi.string().allow("").max(100),
  address: Joi.string().allow("").max(500),
  aboutUsText: Joi.string().allow(""),
  privacyPolicyText: Joi.string().allow(""),
  termsConditionsText: Joi.string().allow(""),
  refundPolicyText: Joi.string().allow(""),
  deliveryPolicyText: Joi.string().allow(""),
  facebook: Joi.string().allow("").max(500),
  twitter: Joi.string().allow("").max(500),
  instagram: Joi.string().allow("").max(500),
  linkedin: Joi.string().allow("").max(500),
  youtube: Joi.string().allow("").max(500),
  playStoreLink: Joi.string().allow("").max(500),
  appStoreLink: Joi.string().allow("").max(500),
  metaTitle: Joi.string().allow("").max(200),
  metaDescription: Joi.string().allow("").max(500),
  metaKeywords: Joi.string().allow("").max(1000),
  keywords: Joi.array().items(Joi.string().max(200)),
  returnDeliveryCommission: Joi.number().min(0),
  deliveryPricingMode: Joi.string().valid("fixed_price", "distance_based"),
  pricingMode: Joi.string().valid("fixed_price", "distance_based"),
  customerBaseDeliveryFee: Joi.number().min(0),
  riderBasePayout: Joi.number().min(0),
  baseDeliveryCharge: Joi.number().min(0),
  baseDistanceCapacityKm: Joi.number().min(0),
  incrementalKmSurcharge: Joi.number().min(0),
  deliveryPartnerRatePerKm: Joi.number().min(0),
  fleetCommissionRatePerKm: Joi.number().min(0),
  fixedDeliveryFee: Joi.number().min(0),
  globalDeliveryTimeMinutes: Joi.number().integer().min(0).max(10080),
  zeroDeliveryTimeMessage: Joi.string().trim().max(60).allow(""),
  handlingFeeStrategy: Joi.string().valid(
    "highest_category_fee",
    "sum_of_category_fees",
    "max_single_fee",
    "per_item_fee",
  ),
  globalTaxRate: Joi.number().min(0).max(100),
  minOrderValue: Joi.number().min(0).max(100000).precision(2),
  minOrderValueAfterCoupon: Joi.boolean(),
  codEnabled: Joi.boolean(),
  onlineEnabled: Joi.boolean(),
  lowStockAlertsEnabled: Joi.boolean(),
  posCommissionEnabled: Joi.boolean(),
  posCouponsEnabled: Joi.boolean(),
  productApproval: Joi.object({
    sellerCreateRequiresApproval: Joi.boolean(),
    sellerEditRequiresApproval: Joi.boolean(),
  }).unknown(false),
  communication: Joi.object({
    chatEnabled: Joi.boolean(),
    callEnabled: Joi.boolean(),
    messageMaxLength: Joi.number().integer().min(50).max(2000),
    pushPreviewEnabled: Joi.boolean(),
    riderAssignmentDelayMinutes: Joi.number().integer().min(1).max(240),
    pickupDelayEscalationMinutes: Joi.number().integer().min(1).max(240),
    messageRetentionDays: Joi.number().integer().min(1).max(3650),
  }).unknown(false),
}).unknown(false);

/**
 * GET /api/settings (public)
 * Returns current platform settings for frontend (no auth required).
 * For multi-tenant: later use req.tenantId ?? null in query.
 */
export const getPublicSettings = async (req, res) => {
  try {
    const tenantId = req.tenantId ?? null;
    const filter = tenantId
      ? { tenantId }
      : { $or: [{ tenantId: null }, { tenantId: { $exists: false } }] };
    const cacheKey = buildKey("platform", "settings", tenantId ? String(tenantId) : "default");

    let settings = await getOrSet(
      cacheKey,
      async () => {
        const existing = await Setting.findOne(filter)
          .select(
            "appName supportEmail supportPhone currencySymbol currencyCode timezone logoUrl faviconUrl primaryColor secondaryColor companyName taxId address aboutUsText privacyPolicyText termsConditionsText refundPolicyText deliveryPolicyText facebook twitter instagram linkedin youtube playStoreLink appStoreLink metaTitle metaDescription metaKeywords keywords returnDeliveryCommission deliveryPricingMode pricingMode customerBaseDeliveryFee riderBasePayout baseDeliveryCharge baseDistanceCapacityKm incrementalKmSurcharge deliveryPartnerRatePerKm fleetCommissionRatePerKm fixedDeliveryFee globalDeliveryTimeMinutes zeroDeliveryTimeMessage handlingFeeStrategy globalTaxRate minOrderValue minOrderValueAfterCoupon codEnabled onlineEnabled lowStockAlertsEnabled posCommissionEnabled posCouponsEnabled productApproval createdAt",
          )
          .lean();
        return existing || null;
      },
      getTTL("settings"),
    );

    if (!settings) {
      const created = await Setting.create({ tenantId });
      settings = created.toObject();
      await invalidate("cache:platform:settings:*");
    }

    settings.productApproval = normalizeProductApprovalConfig(settings || {});
    // Same delivery values checkout uses (defaults filled in), so storefront and
    // seller previews match what the customer is charged.
    const finance = normalizeFinanceSettings(settings);
    settings.globalDeliveryTimeMinutes = finance.globalDeliveryTimeMinutes;
    settings.zeroDeliveryTimeMessage = finance.zeroDeliveryTimeMessage;
    settings.minOrderValue = finance.minOrderValue;
    settings.minOrderValueAfterCoupon = finance.minOrderValueAfterCoupon;

    return handleResponse(res, 200, "Settings fetched successfully", settings);
  } catch (error) {
    return handleResponse(res, 500, error.message);
  }
};

/**
 * PUT /api/settings (admin only)
 * Updates platform settings. Uses upsert. Validates payload with Joi.
 */
export const updateSettings = async (req, res) => {
  try {
    const raw = req.body || {};
    const payload = {};
    for (const key of ALLOWED_KEYS) {
      if (Object.prototype.hasOwnProperty.call(raw, key)) {
        payload[key] = raw[key];
      }
    }

    const { error, value } = updateSettingsSchema.validate(payload, {
      stripUnknown: true,
    });
    if (error) {
      return handleResponse(
        res,
        400,
        error.details.map((d) => d.message).join("; "),
      );
    }
    const tenantId = req.tenantId ?? null;
    const filter = tenantId
      ? { tenantId }
      : { $or: [{ tenantId: null }, { tenantId: { $exists: false } }] };
    const toSet = {};
    for (const [key, v] of Object.entries(value)) {
      if (v === undefined) continue;
      flattenForMongoSet(key, v, toSet);
    }
    if (Object.keys(toSet).length === 0) {
      const current = await Setting.findOne(filter).lean();
      const result = current || {};
      result.productApproval = normalizeProductApprovalConfig(result);
      return handleResponse(res, 200, "Settings unchanged", result);
    }

    if (value.codEnabled === false || value.onlineEnabled === false) {
      const current = (await Setting.findOne(filter).select("codEnabled onlineEnabled").lean()) || {};
      const codOn = value.codEnabled ?? current.codEnabled ?? true;
      const onlineOn = value.onlineEnabled ?? current.onlineEnabled ?? true;
      if (codOn === false && onlineOn === false) {
        return handleResponse(res, 400, "Keep at least one payment method (Online or Cash on Delivery) enabled");
      }
    }

    const settings = await Setting.findOneAndUpdate(
      filter,
      { $set: toSet },
      { new: true, upsert: true },
    );
    await invalidate("cache:platform:settings:*");

    const result = settings?.toObject?.() || settings || {};
    if (!result.productApproval) {
      result.productApproval = { ...DEFAULT_PRODUCT_APPROVAL_CONFIG };
    } else {
      result.productApproval = normalizeProductApprovalConfig(result);
    }

    return handleResponse(res, 200, "Settings updated successfully", result);
  } catch (err) {
    return handleResponse(res, 500, err.message);
  }
};

/**
 * POST /api/settings/upload (admin only)
 * Uploads logo or favicon image to Cloudinary. Returns the public URL.
 * Request: multipart/form-data with field "image". Optional query ?type=logo|favicon for folder naming.
 */
export const uploadSettingsImage = async (req, res) => {
  try {
    const type = (req.query.type || "logo").toLowerCase();
    if (type !== "logo" && type !== "favicon") {
      return handleResponse(res, 400, "type must be logo or favicon");
    }

    if (req.file) {
      const url = await uploadToCloudinary(req.file.buffer, "settings", {
        mimeType: req.file.mimetype,
        resourceType: "image",
      });
      await invalidate("cache:platform:settings:*");
      return handleResponse(res, 200, "Image uploaded", { url, type });
    }

    const providedUrl = String(req.body?.url || req.body?.imageUrl || "").trim();
    if (!providedUrl || !isMediaUrl(providedUrl)) {
      return handleResponse(res, 400, "A valid image URL is required");
    }

    await invalidate("cache:platform:settings:*");
    return handleResponse(res, 200, "Image URL accepted", { url: providedUrl, type });
  } catch (error) {
    return handleResponse(res, 500, error.message);
  }
};

/**
 * GET /api/settings/check-serviceability?pincode=XXXXXX
 * GET /api/settings/check-serviceability?lat=..&lng=..
 * Public endpoint to check if delivery is available for a PIN-code, or for
 * coordinates (some store's service radius covers them).
 */
export const checkPincodeServiceability = async (req, res) => {
  try {
    const { pincode, lat, lng } = req.query;
    if (!pincode && (lat !== undefined || lng !== undefined)) {
      const coords = parseCustomerCoordinates({ lat, lng });
      if (!coords.valid) {
        return handleResponse(res, 400, "Valid lat and lng are required");
      }
      const nearby = await getNearbySellerIdsForCustomer(coords.lat, coords.lng);
      const serviceable = nearby.length > 0;
      return handleResponse(res, 200, serviceable ? "Serviceable" : "Not Serviceable", {
        serviceable,
        message: serviceable
          ? "Great! Delivery is available in your area."
          : "Your area is not serviceable yet.",
      });
    }
    if (!pincode) {
      return handleResponse(res, 400, "PIN-code is required");
    }

    const cleanPincode = String(pincode).trim();
    if (!/^\d{6}$/.test(cleanPincode)) {
      return handleResponse(res, 400, "PIN-code must be exactly 6 numeric digits");
    }

    // Find if there is any active, verified, and approved seller with this pincode or address containing pincode
    const seller = await Seller.findOne({
      isActive: true,
      isVerified: true,
      applicationStatus: "approved",
      $or: [
        { pincode: cleanPincode },
        { address: { $regex: cleanPincode, $options: "i" } }
      ]
    }).select("shopName");

    if (seller) {
      return handleResponse(res, 200, "Serviceable", {
        serviceable: true,
        message: `Great! Delivery is available in your area.`,
      });
    } else {
      return handleResponse(res, 200, "Not Serviceable", {
        serviceable: false,
        message: "Sorry, delivery is not available in this area yet.",
      });
    }
  } catch (error) {
    return handleResponse(res, 500, error.message);
  }
};
