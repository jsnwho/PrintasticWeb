const express = require("express");
const router = express.Router();
const { randomUUID } = require("node:crypto");
const { calculateOrder } = require("../services/cobolService");
const { getUploadedFile } = require("../services/uploadService");

const products = [
  {
    id: "square-instant",
    name: "Square Instant",
    category: "INSTANT PHOTO PRINTS",
    description: "Square-shaped instant photo prints.",
    price: 10,
    stock: 100,
    unit: "piece",
    size: "3.39 × 2.83 in",
    image: "assets/square-instant.png"
  },
  {
    id: "mini-instant",
    name: "Mini Instant",
    category: "INSTANT PHOTO PRINTS",
    description: "Small portrait-style instant photo prints.",
    price: 15,
    stock: 100,
    unit: "piece",
    size: "2.1 × 3.4 in",
    image: "assets/mini-instant.png"
  },
  {
    id: "wide-instant",
    name: "Wide Instant",
    category: "INSTANT PHOTO PRINTS",
    description: "Wide landscape-style instant photo prints.",
    price: 25,
    stock: 100,
    unit: "piece",
    size: "3.4 × 2.1 in",
    image: "assets/wide-instant.png"
  }
];

let orderCounter = 1001;
const orders = [];

function prepareItems(requestItems) {
  if (!Array.isArray(requestItems) || requestItems.length === 0) {
    throw new Error("Please select at least one product set.");
  }

  const prepared = [];
  const stockRequested = new Map();

  for (const item of requestItems) {
    const product = products.find(p => p.id === item.productId);

    if (!product) {
      throw new Error("Invalid product selected.");
    }

    if (!Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0) {
      throw new Error("Quantity must be a positive whole number.");
    }

    const personalization = item.personalization;
    if (personalization !== undefined) {
      if (!personalization || typeof personalization !== "object") {
        throw new Error("Invalid personalization details.");
      }

      if (personalization.formatId !== undefined && personalization.formatId !== product.id) {
        throw new Error("The selected photo set does not match the product variation.");
      }

      if (personalization.copiesPerPhoto !== undefined && personalization.copiesPerPhoto !== 1) {
        throw new Error("Each uploaded photo represents exactly one physical print.");
      }

      if (Number.isSafeInteger(item.quantity) && item.quantity > 0 &&
          item.quantity !== personalization.photos.length) {
        throw new Error("The submitted print quantity must match the number of uploaded photos in this set.");
      }

      if (!Array.isArray(personalization.photos) ||
          personalization.photos.length < 1 ||
          personalization.photos.length > 10) {
        throw new Error("Please upload between 1 and 10 photos.");
      }

      if (personalization.border &&
          !["classic-white", "minimal-border", "full-photo"].includes(personalization.border)) {
        throw new Error("Invalid border style.");
      }

      if (personalization.copiesPerPhoto !== undefined &&
          (!Number.isSafeInteger(personalization.copiesPerPhoto) ||
           personalization.copiesPerPhoto <= 0)) {
        throw new Error("Copies per photo must be a positive whole number.");
      }

      const uniqueReferences = new Set();
      for (const photo of personalization.photos) {
        if (!photo.reference || !getUploadedFile(photo.reference)) {
          throw new Error("One or more uploaded photos are no longer available.");
        }
        if (uniqueReferences.has(photo.reference)) {
          throw new Error("Each uploaded photo reference must be unique within a set.");
        }
        uniqueReferences.add(photo.reference);
        if (typeof photo.caption !== "string" ||
            photo.caption.length > 40 ||
            typeof photo.date !== "string" ||
            photo.date.length > 20 ||
            typeof photo.message !== "string" ||
            photo.message.length > 80) {
          throw new Error("Invalid personalization text.");
        }
        if (!["classic-white", "minimal-border", "full-photo"].includes(photo.border || personalization.border)) {
          throw new Error("Invalid border style.");
        }
        if (!Number.isFinite(Number(photo.zoom)) ||
            Number(photo.zoom) < 1 ||
            Number(photo.zoom) > 3 ||
            !Number.isFinite(Number(photo.positionX)) ||
            !Number.isFinite(Number(photo.positionY))) {
          throw new Error("Invalid photo positioning.");
        }
      }
    }

    const physicalQuantity = personalization
      ? personalization.photos.length
      : item.quantity;

    stockRequested.set(
      product.id,
      (stockRequested.get(product.id) || 0) + physicalQuantity
    );
    prepared.push({
      ...product,
      quantity: physicalQuantity,
      personalization: personalization || null
    });
  }

  for (const [id, quantity] of stockRequested) {
    const product = products.find(p => p.id === id);
    if (quantity > product.stock) {
      throw new Error(`Only ${product.stock} ${product.name} prints are available.`);
    }
  }

  return prepared;
}

function aggregateItemsForCobol(items) {
  const aggregated = new Map();
  for (const item of items) {
    if (!aggregated.has(item.id)) {
      aggregated.set(item.id, { ...item, quantity: 0 });
    }
    aggregated.get(item.id).quantity += item.quantity;
  }
  return Array.from(aggregated.values());
}

function getSetSubtotals(items, cobolResult) {
  const aggregate = aggregateItemsForCobol(items);
  const cobolByProduct = new Map();
  cobolResult.items.forEach((entry, index) => {
    cobolByProduct.set(aggregate[index].id, entry.subtotal);
  });

  const totalsByProduct = new Map();
  for (const item of items) {
    totalsByProduct.set(item.id, (totalsByProduct.get(item.id) || 0) + item.quantity);
  }

  return items.map(item => {
    const quantity = totalsByProduct.get(item.id);
    const aggregateSubtotal = cobolByProduct.get(item.id);
    return Number((aggregateSubtotal * item.quantity / quantity).toFixed(2));
  });
}

function getPublicProducts() {
 return products.map(({
  id, name, category, description,
  price, stock, unit, size, image
}) => ({
  id, name, category, description,
  price, stock, unit, size, image
}));
}

// GET /api/products
router.get("/products", (req, res) => {
  res.json({
    success: true,
    products: getPublicProducts()
  });
});

// POST /api/orders/calculate
router.post("/orders/calculate", async (req, res) => {
  try {
    const items = prepareItems(req.body.items);

    const cobolItems = aggregateItemsForCobol(items);
    const result = await calculateOrder(cobolItems);
    const setSubtotals = getSetSubtotals(items, result);

    const summary = items.map((item, index) => ({
      productId: item.id,
      name: item.name,
      size: item.size,
      unit: item.unit,
      price: item.price,
      quantity: item.quantity,
      subtotal: setSubtotals[index],
      personalization: item.personalization
    }));

    res.json({
      success: true,
      calculationEngine: "GnuCOBOL",
      items: summary,
      total: result.total,
      currency: "PHP"
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

// POST /api/orders
router.post("/orders", async (req, res) => {
  try {
    const customer = req.body.customer || {};
    const name = String(customer.name || "").trim();
    const email = String(customer.email || "").trim();
    const emailReceiptRequested = req.body.emailReceiptRequested === true;

    if (!name || name.length > 100) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid customer name."
      });
    }

    if ((email || emailReceiptRequested) &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    const items = prepareItems(req.body.items);

    // Check and calculate through COBOL before changing inventory.
    const cobolItems = aggregateItemsForCobol(items);
    const result = await calculateOrder(cobolItems);
    const setSubtotals = getSetSubtotals(items, result);

    // Update stock only after successful COBOL validation.
    for (const item of items) {
      const product = products.find(p => p.id === item.id);
      product.stock -= item.quantity;
    }

    const order = {
      orderId: `CP-${randomUUID().toUpperCase()}`,
      customer: { name, email },
      items: items.map((item, index) => ({
        productId: item.id,
        name: item.name,
        size: item.size,
        unit: item.unit,
        price: item.price,
        quantity: item.quantity,
        subtotal: setSubtotals[index],
        personalization: item.personalization
      })),
      subtotal: result.total,
      discounts: 0,
      fees: 0,
      total: result.total,
      status: "Confirmed",
      calculationEngine: "GnuCOBOL",
      emailReceiptRequested,
      emailDeliveryStatus: emailReceiptRequested ? "unavailable" : "not-requested",
      createdAt: new Date().toISOString()
    };

    orders.push(order);

    res.status(201).json({
      success: true,
      message: "Your order has been placed successfully!",
      order
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

// GET /api/orders (demo order history)
router.get("/orders", (req, res) => {
  res.json({ success: true, orders });
});

module.exports = router;
