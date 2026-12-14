const API = "/api";

const cart = new Map();
let products = [];
let currentQuote = null;
let completedOrder = null;
let orderSubmissionInProgress = false;
let activePhotoIndex = 0;
let replacingPhotoIndex = null;
let personalizationDraft = null;
let editingCartKey = null;
const personalizationDrafts = new Map();
const activeCardPhotoIndices = new Map();

const grid = document.getElementById("product-grid");
const cartItems = document.getElementById("cart-items");
const cartCount = document.getElementById("cart-count");
const summaryCount = document.getElementById("summary-count");
const summaryTotal = document.getElementById("summary-total");
const calculateButton = document.getElementById("calculate-button");
const quoteResult = document.getElementById("quote-result");
const checkoutForm = document.getElementById("checkout-form");
const orderResult = document.getElementById("order-result");
const customerEmail = document.getElementById("customer-email");
const openPersonalizerButton = document.getElementById("open-personalizer");

const personalizer = document.getElementById("personalizer");
const personalizationCards = document.getElementById("personalization-cards");
const formatOptions = document.getElementById("format-options");
const photoUpload = document.getElementById("photo-upload");
const replacePhoto = document.getElementById("replace-photo");
const photoList = document.getElementById("photo-list");
const uploadError = document.getElementById("upload-error");
const borderStyle = document.getElementById("border-style");
const copiesInput = document.getElementById("copies-per-photo");
const physicalCount = document.getElementById("physical-count");
const printPreview = document.getElementById("print-preview");
const personalizationSummary = document.getElementById("personalization-summary");

const money = amount =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP"
  }).format(amount);

function getDraftProduct() {
  return products.find(product => product.id === personalizationDraft.formatId);
}

function createDraft(formatId) {
  return {
    formatId: formatId || (products[0] && products[0].id),
    border: "classic-white",
    copiesPerPhoto: 1,
    photos: []
  };
}

function getPhysicalQuantity() {
  if (!personalizationDraft) return 0;
  return personalizationDraft.photos.length * personalizationDraft.copiesPerPhoto;
}

function getEstimatedSubtotal() {
  return Array.from(cart.values()).reduce((total, entry) => {
    if (entry.kind === "personalized") {
      const product = products.find(item => item.id === entry.productId);
      return total + (product ? product.price * entry.quantity : 0);
    }
    const product = products.find(item => item.id === entry.productId);
    return total + (product ? product.price * entry.quantity : 0);
  }, 0);
}

function invalidateQuote() {
  currentQuote = null;
  quoteResult.innerHTML = "";
  checkoutForm.hidden = true;
  orderResult.innerHTML = "";
  summaryTotal.textContent = cart.size
    ? `${money(getEstimatedSubtotal())} estimated`
    : "No items yet";
}

function renderProducts() {
  grid.innerHTML = products.map(product => {
    const directEntry = cart.get(`standard:${product.id}`);
    const quantity = directEntry ? directEntry.quantity : 0;
    const outOfStock = product.stock <= 0;

    return `
      <article class="product-card">
        <div class="product-art"><img src="${product.image}" alt="${product.name}"></div>
        <div class="product-info">
          <h3>${product.name}</h3>
          <p class="product-description">${product.description}</p>
          <p class="product-size">${product.size}</p>
          <p class="product-price">${money(product.price)} / ${product.unit}</p>
          <p class="stock-note">${outOfStock ? "Out of stock" : `${product.stock} available`}</p>
          <button type="button" class="add-button" data-add-id="${product.id}" ${outOfStock || quantity >= product.stock || completedOrder ? "disabled" : ""}>
            <span class="button-icon bag-icon" aria-hidden="true"></span>
            ${quantity > 0 ? `ADD ANOTHER · ${quantity} IN BAG` : "ADD TO CART"}
          </button>
        </div>
      </article>
    `;
  }).join("");
}

function renderCart() {
  const entries = Array.from(cart.entries());
  const count = entries.reduce((total, [, entry]) => total + entry.quantity, 0);

  const hasUnpersonalizedItems = entries.some(([, entry]) => entry.kind === "standard");
  cartCount.textContent = count;
  summaryCount.textContent = count;
  calculateButton.disabled = entries.length === 0 || hasUnpersonalizedItems;

  if (!entries.length) {
    cartItems.innerHTML = '<p class="empty-cart">Your bag is currently empty. Let\'s find something lovely.</p>';
  } else {
    cartItems.innerHTML = entries.map(([cartKey, entry], index) => {
      const product = products.find(item => item.id === entry.productId);
      const quotedItem = currentQuote ? currentQuote.items[index] : null;
      const subtotal = quotedItem ? quotedItem.subtotal : product.price * entry.quantity;

      if (entry.kind === "personalized") {
        const personalizations = entry.personalization;
        const detailText = personalizations.photos.map((photo, photoIndex) =>
          `<div>Photo ${photoIndex + 1}: ${photo.caption || "No caption"}${photo.date ? ` · ${photo.date}` : ""}</div>`
        ).join("");

        return `
          <div class="cart-row" data-cart-index="${index}">
            <div class="cart-product">
              <h3>${product.name} · Personalized</h3>
              <p>${personalizations.photos.length} unique photos · ${entry.quantity} physical prints</p>
              <div class="cart-personalization-details">${detailText}</div>
              <strong class="line-subtotal">${money(subtotal)}</strong>
            </div>
            <button type="button" class="remove-button" data-action="review-personalized" data-cart-key="${cartKey}">Review</button>
            <button type="button" class="remove-button" data-action="remove" data-cart-key="${cartKey}">Remove</button>
          </div>
        `;
      }

      return `
        <div class="cart-row" data-cart-index="${index}">
          <div class="cart-product">
            <h3>${product.name}</h3>
            <p>${money(product.price)} / ${product.unit}</p>
            <strong class="line-subtotal">${money(subtotal)}</strong>
          </div>
          <div class="quantity-control" aria-label="Quantity for ${product.name}">
            <button type="button" data-action="minus" data-cart-key="${cartKey}" aria-label="Decrease ${product.name} quantity">−</button>
            <input class="quantity-input" type="number" min="1" max="${product.stock}" step="1" value="${entry.quantity}" data-action="quantity" data-cart-key="${cartKey}" aria-label="Quantity for ${product.name}">
            <button type="button" data-action="plus" data-cart-key="${cartKey}" ${entry.quantity >= product.stock ? "disabled" : ""} aria-label="Increase ${product.name} quantity">+</button>
          </div>
          <button type="button" class="remove-button" data-action="remove" data-cart-key="${cartKey}" aria-label="Remove ${product.name}">Remove</button>
        </div>
      `;
    }).join("");
  }

  renderPersonalizationCards();
  invalidateQuote();
}

function getOrderItems() {
  return Array.from(cart.values()).map(entry => {
    if (entry.kind === "personalized") {
      const personalization = entry.personalization;
      return {
        productId: entry.productId,
        quantity: entry.quantity,
        personalization: {
          formatId: personalization.formatId,
          border: personalization.border,
          photos: personalization.photos.map(photo => ({
            reference: photo.reference,
            caption: photo.caption || "",
            date: photo.date || "",
            message: photo.message || "",
            border: photo.border || personalization.border,
            zoom: Number(photo.zoom),
            positionX: Number(photo.positionX),
            positionY: Number(photo.positionY)
          }))
        }
      };
    }
    return { productId: entry.productId, quantity: entry.quantity };
  });
}

grid.addEventListener("click", event => {
  if (completedOrder) return;
  const button = event.target.closest("[data-add-id]");
  if (!button) return;
  const productId = button.dataset.addId;
  const product = products.find(item => item.id === productId);
  const cartKey = `standard:${productId}`;
  const entry = cart.get(cartKey) || { kind: "standard", productId, quantity: 0 };
  if (entry.quantity >= product.stock) return;
  entry.quantity += 1;
  cart.set(cartKey, entry);
  renderProducts();
  renderCart();
});

cartItems.addEventListener("click", event => {
  if (completedOrder) return;
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, cartKey } = button.dataset;
  const entry = cart.get(cartKey);

  if (action === "remove") {
    cart.delete(cartKey);
  } else if (action === "review-personalized" && entry) {
    personalizationDraft = JSON.parse(JSON.stringify(entry.personalization));
    openPersonalizer();
  } else if (entry && action === "plus") {
    const product = products.find(item => item.id === entry.productId);
    if (entry.quantity < product.stock) entry.quantity += 1;
  } else if (entry && action === "minus") {
    entry.quantity -= 1;
    if (entry.quantity <= 0) cart.delete(cartKey);
  }
  renderCart();
  renderProducts();
});

cartItems.addEventListener("change", event => {
  if (completedOrder) return;
  const input = event.target.closest("input[data-action='quantity']");
  if (!input) return;
  const entry = cart.get(input.dataset.cartKey);
  if (!entry) return;
  const product = products.find(item => item.id === entry.productId);
  const quantity = Number(input.value);
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > product.stock) {
    input.value = entry.quantity;
    quoteResult.innerHTML = `<p class="error-message">${quantity > product.stock ? `Only ${product.stock} prints are available.` : "Quantity must be a positive whole number."}</p>`;
    return;
  }
  entry.quantity = quantity;
  renderCart();
  renderProducts();
});

calculateButton.addEventListener("click", async () => {
  if (completedOrder) return;
  const hasUnpersonalizedItems = Array.from(cart.values()).some(entry => entry.kind === "standard");
  if (hasUnpersonalizedItems) {
    quoteResult.innerHTML = '<p class="error-message">Personalize every Shopping Bag variation before checkout.</p>';
    return;
  }
  calculateButton.disabled = true;
  calculateButton.textContent = "CALCULATING...";
  try {
    const response = await fetch(`${API}/orders/calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: getOrderItems() })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    currentQuote = data;
    summaryTotal.textContent = money(data.total);
    data.items.forEach((item, index) => {
      const subtotal = cartItems.querySelector(`[data-cart-index="${index}"] .line-subtotal`);
      if (subtotal) subtotal.textContent = money(item.subtotal);
    });
    quoteResult.innerHTML = `
      ${data.items.map(item => `
        <div class="summary-line"><span>${item.name} × ${item.quantity}</span><strong>${money(item.subtotal)}</strong></div>
      `).join("")}
      <p class="quote-total">Total: ${money(data.total)}</p>
    `;
    checkoutForm.hidden = false;
  } catch (error) {
    currentQuote = null;
    quoteResult.innerHTML = `<p class="error-message">${error.message}</p>`;
    checkoutForm.hidden = true;
  } finally {
    const hasUnpersonalizedItems = Array.from(cart.values()).some(entry => entry.kind === "standard");
    calculateButton.disabled = cart.size === 0 || hasUnpersonalizedItems;
    calculateButton.textContent = "CALCULATE ORDER";
  }
});

function renderOrderReceipt(order) {
  const date = new Intl.DateTimeFormat("en-PH", {
    dateStyle: "long",
    timeStyle: "short"
  }).format(new Date(order.createdAt));
  const borderNames = {
    "classic-white": "Classic White border",
    "minimal-border": "Minimal Border",
    "full-photo": "Full Photo / No Caption Area"
  };
  const setNumbers = new Map();
  const lineItems = order.items.map(item => {
    let setLabel = "";
    if (item.personalization) {
      const setNumber = (setNumbers.get(item.productId) || 0) + 1;
      setNumbers.set(item.productId, setNumber);
      setLabel = `Set ${setNumber}`;
    }
    const variation = [
      item.size,
      item.unit,
      setLabel,
      item.personalization
        ? `${item.personalization.photos.length} personalized photo${item.personalization.photos.length === 1 ? "" : "s"} · ${borderNames[item.personalization.border] || "Custom border"}`
        : ""
    ].filter(Boolean).map(escapePersonalizationHtml).join(" · ");

    return `
      <article class="receipt-item">
        <div class="receipt-item-heading">
          <div>
            <h4>${escapePersonalizationHtml(item.name)}</h4>
            <p>${variation}</p>
          </div>
          <strong>Qty ${item.quantity}</strong>
        </div>
        <div class="receipt-item-prices">
          <span>${money(item.price)} × ${item.quantity}</span>
          <strong>${money(item.subtotal)}</strong>
        </div>
      </article>
    `;
  }).join("");

  const emailNotice = order.emailReceiptRequested && order.emailDeliveryStatus === "unavailable"
    ? `<p class="receipt-email-notice">Email delivery is not configured, so your receipt is available here instead.</p>`
    : "";
  const emailLine = order.customer.email
    ? `<p>${escapePersonalizationHtml(order.customer.email)}</p>`
    : "";

  return `
    <section class="order-receipt" aria-labelledby="receipt-heading">
      <div class="receipt-brand">
        <span class="brand">Printastic</span>
        <span>ORDER RECEIPT</span>
      </div>
      <h2 id="receipt-heading">Thank you, ${escapePersonalizationHtml(order.customer.name)}.</h2>
      <p class="receipt-confirmation">Your order is confirmed.</p>
      <dl class="receipt-meta">
        <div><dt>Order reference</dt><dd>${escapePersonalizationHtml(order.orderId)}</dd></div>
        <div><dt>Order date</dt><dd>${escapePersonalizationHtml(date)}</dd></div>
        <div><dt>Status</dt><dd>${escapePersonalizationHtml(order.status)}</dd></div>
      </dl>
      <div class="receipt-customer">
        <h3>Customer</h3>
        <p>${escapePersonalizationHtml(order.customer.name)}</p>
        ${emailLine}
      </div>
      <div class="receipt-items">
        <h3>Order details</h3>
        ${lineItems}
      </div>
      <dl class="receipt-totals">
        <div><dt>Subtotal</dt><dd>${money(order.subtotal)}</dd></div>
        <div><dt>Discounts</dt><dd>−${money(order.discounts)}</dd></div>
        <div><dt>Fees</dt><dd>${money(order.fees)}</dd></div>
        <div class="receipt-grand-total"><dt>Order total</dt><dd>${money(order.total)}</dd></div>
      </dl>
      ${emailNotice}
      <button type="button" class="primary-button full-button" id="continue-shopping">Continue Shopping</button>
    </section>
  `;
}

function continueShopping() {
  const previewUrls = new Set();
  for (const entry of cart.values()) {
    for (const photo of entry.personalization?.photos || []) {
      previewUrls.add(photo.previewUrl);
    }
  }
  for (const draft of personalizationDrafts.values()) {
    for (const photo of draft.photos) previewUrls.add(photo.previewUrl);
  }
  previewUrls.forEach(url => URL.revokeObjectURL(url));

  completedOrder = null;
  currentQuote = null;
  orderSubmissionInProgress = false;
  cart.clear();
  personalizationDrafts.clear();
  activeCardPhotoIndices.clear();
  personalizationDraft = null;
  editingCartKey = null;
  checkoutForm.reset();
  customerEmail.required = false;
  checkoutForm.hidden = true;
  orderResult.innerHTML = "";
  calculateButton.hidden = false;
  cartItems.inert = false;
  grid.inert = false;
  openPersonalizerButton.disabled = false;
  renderCart();
  renderProducts();
  grid.scrollIntoView({ behavior: "smooth", block: "start" });
}

orderResult.addEventListener("click", event => {
  if (event.target.closest("#continue-shopping")) continueShopping();
});

checkoutForm.querySelectorAll('input[name="receipt-email"]').forEach(input => {
  input.addEventListener("change", () => {
    customerEmail.required = checkoutForm.elements["receipt-email"].value === "yes";
  });
});
customerEmail.required = checkoutForm.elements["receipt-email"].value === "yes";

checkoutForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (orderSubmissionInProgress || completedOrder) return;
  if (!currentQuote) {
    alert("Please calculate your order first.");
    return;
  }
  const emailReceiptRequested = checkoutForm.elements["receipt-email"].value === "yes";
  const customer = {
    name: document.getElementById("customer-name").value.trim(),
    email: customerEmail.value.trim()
  };
  const submitButton = checkoutForm.querySelector("button");
  orderSubmissionInProgress = true;
  submitButton.disabled = true;
  submitButton.textContent = "PLACING PURCHASE...";
  try {
    const response = await fetch(`${API}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer, emailReceiptRequested, items: getOrderItems() })
    });
    const data = await response.json();
    if (!response.ok || !data.success || !data.order) {
      throw new Error(data.message || "Unable to place your order.");
    }
    completedOrder = data.order;
    orderResult.innerHTML = renderOrderReceipt(completedOrder);
    checkoutForm.hidden = true;
    calculateButton.hidden = true;
    cartItems.inert = true;
    grid.inert = true;
    personalizer.hidden = true;
    openPersonalizerButton.disabled = true;
    orderResult.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (error) {
    orderResult.innerHTML = `<p class="error-message">${escapePersonalizationHtml(error.message)}</p>`;
    return;
  } finally {
    if (!completedOrder) {
      orderSubmissionInProgress = false;
      submitButton.disabled = false;
      submitButton.textContent = "PLACE PURCHASE";
    }
  }

  orderSubmissionInProgress = false;
  try {
    await loadProducts();
  } catch (error) {
    const warning = document.createElement("p");
    warning.className = "error-message";
    warning.textContent = `Your order is confirmed, but product availability could not be refreshed: ${error.message}`;
    orderResult.querySelector(".order-receipt").append(warning);
  }
});

if (false) {
function renderFormats() {
  formatOptions.innerHTML = products.map(product => {
    const type = product.id === "square-instant" ? "square" : product.id === "mini-instant" ? "mini" : "wide";
    return `
      <button type="button" class="format-option ${personalizationDraft.formatId === product.id ? "selected" : ""}" data-format-id="${product.id}">
        <div class="format-example"><i class="${type}"></i></div>
        <strong>${product.name}</strong>
        <span>${product.size}</span>
        <span>${money(product.price)} / print</span>
      </button>
    `;
  }).join("");
}

function openPersonalizer() {
  if (!personalizationDraft) personalizationDraft = createDraft();
  personalizer.hidden = false;
  personalizationSummary.hidden = true;
  document.getElementById("personalizer-editor-actions").hidden = false;
  borderStyle.value = personalizationDraft.border;
  copiesInput.value = personalizationDraft.copiesPerPhoto;
  renderFormats();
  renderPhotoList();
  updatePreview();
  personalizer.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderPhotoList() {
  if (!personalizationDraft.photos.length) {
    photoList.innerHTML = '<p class="empty-cart">No photos uploaded yet.</p>';
    physicalCount.textContent = "0 unique photos · 0 physical prints";
    return;
  }

  photoList.innerHTML = personalizationDraft.photos.map((photo, index) => `
    <div class="photo-editor" data-photo-index="${index}">
      <img class="photo-editor-thumbnail" src="${photo.previewUrl}" alt="Uploaded photo ${index + 1}">
      <div class="photo-editor-fields">
        <input type="text" maxlength="40" data-field="caption" value="${escapeHtml(photo.caption)}" placeholder="Caption (40 chars)">
        <input type="text" maxlength="20" data-field="date" value="${escapeHtml(photo.date)}" placeholder="Date">
        <input type="text" maxlength="80" data-field="message" value="${escapeHtml(photo.message)}" placeholder="Name or special message">
        <div class="crop-controls">
          <label>Zoom</label><input type="range" min="1" max="3" step="0.1" data-field="zoom" value="${photo.zoom}">
          <label>Horizontal</label><input type="range" min="0" max="100" step="1" data-field="positionX" value="${photo.positionX}">
          <label>Vertical</label><input type="range" min="0" max="100" step="1" data-field="positionY" value="${photo.positionY}">
        </div>
      </div>
      <div class="photo-editor-actions">
        <button type="button" data-action="select-photo">Preview this photo</button>
        <button type="button" data-action="replace-photo">Replace</button>
        <button type="button" data-action="remove-photo">Remove</button>
      </div>
    </div>
  `).join("");

  physicalCount.textContent =
    `${personalizationDraft.photos.length} unique photo${personalizationDraft.photos.length === 1 ? "" : "s"} · ${getPhysicalQuantity()} physical print${getPhysicalQuantity() === 1 ? "" : "s"}`;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function updatePreview() {
  if (!personalizationDraft) return;
  const product = getDraftProduct();
  if (!product) return;
  const photo = personalizationDraft.photos[activePhotoIndex] || personalizationDraft.photos[0];
  const format = personalizationDraft.formatId === "square-instant"
    ? "square"
    : personalizationDraft.formatId === "mini-instant"
      ? "mini"
      : "wide";
  const border = photo ? (photo.border || personalizationDraft.border) : personalizationDraft.border;
  const borderClass = border === "minimal-border"
    ? "minimal-border"
    : border === "full-photo"
      ? "full-photo"
      : "";
  const caption = photo
    ? [photo.caption, photo.date, photo.message].filter(Boolean).join("  ·  ")
    : "Your photo preview";

  printPreview.innerHTML = `
    <div class="print-preview-frame ${format} ${borderClass}">
      <div class="preview-image-wrap">
        ${photo
          ? `<img src="${photo.previewUrl}" alt="Personalized print preview" style="transform:scale(${photo.zoom});object-position:${photo.positionX}% ${photo.positionY}%">`
          : `<div style="display:grid;place-items:center;height:100%;color:#777466">Upload a photo</div>`}
      </div>
      <div class="preview-caption">${escapeHtml(caption)}</div>
    </div>
  `;
  if (!personalizationDraft.photos.length) {
    physicalCount.textContent = "0 unique photos · 0 physical prints";
  }
}

document.getElementById("open-personalizer").addEventListener("click", () => {
  if (!personalizationDraft) personalizationDraft = createDraft();
  openPersonalizer();
});

document.getElementById("close-personalizer").addEventListener("click", () => {
  personalizer.hidden = true;
});

formatOptions.addEventListener("click", event => {
  const button = event.target.closest("[data-format-id]");
  if (!button) return;
  personalizationDraft.formatId = button.dataset.formatId;
  renderFormats();
  updatePreview();
});

photoUpload.addEventListener("change", async event => {
  const files = Array.from(event.target.files || []);
  event.target.value = "";
  uploadError.textContent = "";
  if (!files.length) return;
  if (personalizationDraft.photos.length + files.length > 10) {
    uploadError.textContent = "You can upload a maximum of 10 photos.";
    return;
  }

  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      uploadError.textContent = `${file.name} is not a supported JPG, PNG, or WebP image.`;
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      uploadError.textContent = `${file.name} is larger than 10 MB.`;
      return;
    }
  }

  const formData = new FormData();
  files.forEach(file => formData.append("photos", file));
  try {
    const response = await fetch(`${API}/personalizations/upload`, { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    data.photos.forEach((uploaded, index) => {
      personalizationDraft.photos.push({
        reference: uploaded.reference,
        previewUrl: URL.createObjectURL(files[index]),
        caption: "",
        date: "",
        message: "",
        border: personalizationDraft.border,
        zoom: 1,
        positionX: 50,
        positionY: 50
      });
    });
    renderPhotoList();
    updatePreview();
  } catch (error) {
    uploadError.textContent = error.message;
  }
});

replacePhoto.addEventListener("change", async event => {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file || replacingPhotoIndex === null) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    uploadError.textContent = `${file.name} is not a supported JPG, PNG, or WebP image.`;
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    uploadError.textContent = `${file.name} is larger than 10 MB.`;
    return;
  }

  const formData = new FormData();
  formData.append("photos", file);
  try {
    const response = await fetch(`${API}/personalizations/upload`, { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    const photo = personalizationDraft.photos[replacingPhotoIndex];
    URL.revokeObjectURL(photo.previewUrl);
    photo.reference = data.photos[0].reference;
    photo.previewUrl = URL.createObjectURL(file);
    renderPhotoList();
    updatePreview();
  } catch (error) {
    uploadError.textContent = error.message;
  } finally {
    replacingPhotoIndex = null;
  }
});

photoList.addEventListener("click", event => {
  const editor = event.target.closest("[data-photo-index]");
  if (!editor) return;
  const index = Number(editor.dataset.photoIndex);
  if (event.target.closest('[data-action="remove-photo"]')) {
    URL.revokeObjectURL(personalizationDraft.photos[index].previewUrl);
    personalizationDraft.photos.splice(index, 1);
    activePhotoIndex = Math.min(activePhotoIndex, Math.max(0, personalizationDraft.photos.length - 1));
  } else if (event.target.closest('[data-action="replace-photo"]')) {
    replacingPhotoIndex = index;
    replacePhoto.click();
  } else if (event.target.closest('[data-action="select-photo"]')) {
    activePhotoIndex = index;
  }
  renderPhotoList();
  updatePreview();
});

photoList.addEventListener("input", event => {
  const editor = event.target.closest("[data-photo-index]");
  if (!editor) return;
  const index = Number(editor.dataset.photoIndex);
  const photo = personalizationDraft.photos[index];
  const field = event.target.dataset.field;
  if (!field) return;
  photo[field] = field === "caption" || field === "date" || field === "message"
    ? event.target.value
    : Number(event.target.value);
  activePhotoIndex = index;
  updatePreview();
});

borderStyle.addEventListener("change", event => {
  personalizationDraft.border = event.target.value;
  personalizationDraft.photos.forEach(photo => { photo.border = event.target.value; });
  updatePreview();
});

copiesInput.addEventListener("change", event => {
  const quantity = Number(event.target.value);
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    event.target.value = personalizationDraft.copiesPerPhoto;
    uploadError.textContent = "Copies per photo must be a positive whole number.";
    return;
  }
  personalizationDraft.copiesPerPhoto = quantity;
  renderPhotoList();
  updatePreview();
});

document.getElementById("copies-minus").addEventListener("click", () => {
  personalizationDraft.copiesPerPhoto = Math.max(1, personalizationDraft.copiesPerPhoto - 1);
  copiesInput.value = personalizationDraft.copiesPerPhoto;
  renderPhotoList();
});

document.getElementById("copies-plus").addEventListener("click", () => {
  personalizationDraft.copiesPerPhoto = Math.min(100, personalizationDraft.copiesPerPhoto + 1);
  copiesInput.value = personalizationDraft.copiesPerPhoto;
  renderPhotoList();
});

document.getElementById("review-personalization").addEventListener("click", () => {
  if (!personalizationDraft.photos.length) {
    uploadError.textContent = "Upload at least one photo before reviewing.";
    return;
  }
  if (!personalizationDraft.formatId) return;
  const product = getDraftProduct();
  const photosText = personalizationDraft.photos.map((photo, index) =>
    `<div>Photo ${index + 1}: ${escapeHtml(photo.caption || "No caption")}${photo.date ? ` · ${escapeHtml(photo.date)}` : ""}</div>`
  ).join("");
  const physicalQuantity = getPhysicalQuantity();
  personalizationSummary.innerHTML = `
    <p class="eyebrow">PERSONALIZATION SUMMARY</p>
    <div class="personalization-summary-grid">
      <div><strong>Format</strong><br>${product.name} · ${product.size}</div>
      <div><strong>Unique photos</strong><br>${personalizationDraft.photos.length}</div>
      <div><strong>Copies per photo</strong><br>${personalizationDraft.copiesPerPhoto}</div>
      <div><strong>Physical prints</strong><br>${physicalQuantity}</div>
      <div><strong>Border style</strong><br>${borderStyle.options[borderStyle.selectedIndex].text}</div>
      <div><strong>Unit price</strong><br>${money(product.price)}</div>
    </div>
    <div class="cart-personalization">${photosText}</div>
    <p><strong>Subtotal:</strong> ${money(product.price * physicalQuantity)}</p>
    <div class="personalization-summary-actions">
      <button type="button" class="secondary-button" id="edit-personalization">Edit Personalization</button>
      <button type="button" class="primary-button" id="add-personalized-to-bag">Add to Shopping Bag</button>
    </div>
  `;
  personalizationSummary.hidden = false;
  document.getElementById("personalizer-editor-actions").hidden = true;
  personalizationSummary.scrollIntoView({ behavior: "smooth", block: "center" });
});

personalizationSummary.addEventListener("click", event => {
  if (event.target.closest("#edit-personalization")) {
    personalizationSummary.hidden = true;
    document.getElementById("personalizer-editor-actions").hidden = false;
  }
  if (event.target.closest("#add-personalized-to-bag")) {
    const product = getDraftProduct();
    const quantity = getPhysicalQuantity();
    if (!quantity) return;
    const cartKey = `personalized:${crypto.randomUUID()}`;
    cart.set(cartKey, {
      kind: "personalized",
      productId: product.id,
      quantity,
      personalization: JSON.parse(JSON.stringify(personalizationDraft))
    });
    personalizationDraft = createDraft();
    personalizationSummary.hidden = true;
    document.getElementById("personalizer-editor-actions").hidden = false;
    personalizer.hidden = true;
    renderCart();
    renderProducts();
  }
});

}

const cardReplaceInput = document.createElement("input");
cardReplaceInput.type = "file";
cardReplaceInput.accept = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
cardReplaceInput.hidden = true;
document.body.appendChild(cardReplaceInput);
let replacingCardPhoto = null;

function escapePersonalizationHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function ensurePersonalizationDraft(productId) {
  if (!personalizationDrafts.has(productId)) {
    personalizationDrafts.set(productId, {
      formatId: productId,
      border: "classic-white",
      photos: []
    });
  }
  return personalizationDrafts.get(productId);
}

function getRemainingStandardQuantity(productId) {
  const entry = cart.get(`standard:${productId}`);
  return entry ? entry.quantity : 0;
}

function getCartPersonalizedSets(productId) {
  return Array.from(cart.entries()).filter(([, entry]) =>
    entry.kind === "personalized" && entry.productId === productId
  );
}

function buildCardLivePreview(productId, draft) {
  const product = products.find(item => item.id === productId);
  if (!product) return "";

  const format = productId === "square-instant"
    ? "square"
    : productId === "mini-instant"
      ? "mini"
      : "wide";
  const activeIndex = activeCardPhotoIndices.get(productId) || 0;
  const photo = draft.photos[activeIndex] || draft.photos[0] || null;
  const border = photo ? (photo.border || draft.border) : draft.border;
  const borderClass = border === "minimal-border"
    ? "minimal-border"
    : border === "full-photo"
      ? "full-photo"
      : "classic-white";
  const previewTextFields = ["caption", "date", "message"];
  const hasPreviewText = photo && previewTextFields.some(field => photo[field]);

  const photoButtons = draft.photos.map((_, index) => `
    <button type="button" class="preview-photo-button ${index === activeIndex ? "selected" : ""}" data-card-action="preview-photo" data-product-id="${productId}" data-photo-index="${index}">
      Photo ${index + 1}
    </button>
  `).join("");

  return `
    <div class="card-live-preview" data-live-preview="${productId}">
      <p class="eyebrow">LIVE PREVIEW</p>
      <div class="card-preview-stage">
        <div class="card-preview-frame ${format} ${borderClass}">
          <div class="card-preview-image">
            ${photo
              ? `<img src="${photo.previewUrl}" alt="${product.name} live preview" style="transform:scale(${Number(photo.zoom) || 1});object-position:${Number(photo.positionX ?? 50)}% ${Number(photo.positionY ?? 50)}%">`
              : `<div class="card-preview-placeholder">Upload a photo</div>`}
          </div>
          <div class="card-preview-caption" ${hasPreviewText ? "" : "hidden"}>
            <span data-preview-field="caption">${escapePersonalizationHtml(photo?.caption)}</span>
            <span data-preview-field="date">${escapePersonalizationHtml(photo?.date)}</span>
            <span data-preview-field="message">${escapePersonalizationHtml(photo?.message)}</span>
          </div>
        </div>
      </div>
      ${draft.photos.length > 1 ? `<div class="preview-photo-switcher">${photoButtons}</div>` : ""}
    </div>
  `;
}

function updateCardLivePreview(productId) {
  const preview = personalizationCards.querySelector(`[data-live-preview="${productId}"]`);
  if (!preview) return;
  const draft = ensurePersonalizationDraft(productId);
  preview.outerHTML = buildCardLivePreview(productId, draft).trim();
}

function updateCardLivePreviewText(productId, photo) {
  const preview = personalizationCards.querySelector(`[data-live-preview="${productId}"]`);
  if (!preview) return;

  const caption = preview.querySelector(".card-preview-caption");
  if (!caption) return;

  ["caption", "date", "message"].forEach(field => {
    const text = caption.querySelector(`[data-preview-field="${field}"]`);
    if (text) text.textContent = photo[field] || "";
  });
  caption.hidden = !["caption", "date", "message"].some(field => photo[field]);
}

function renderPersonalizationCards() {
  if (!personalizationCards) return;

  const productIds = new Set();
  cart.forEach(entry => productIds.add(entry.productId));

  if (!productIds.size) {
    personalizationCards.innerHTML = '<p class="empty-cart">Add a print variation to your Shopping Bag to start personalizing.</p>';
    return;
  }

  personalizationCards.innerHTML = Array.from(productIds).map(productId => {
    const product = products.find(item => item.id === productId);
    if (!product) return "";

    const draft = ensurePersonalizationDraft(productId);
    const remaining = getRemainingStandardQuantity(productId);
    const editingEntry = editingCartKey ? cart.get(editingCartKey) : null;
    const isEditing = editingEntry && editingEntry.productId === productId;
    const personalizedSets = getCartPersonalizedSets(productId);
    const setCount = personalizedSets.length;

    const photoList = draft.photos.map((photo, index) => `
      <div class="personalization-photo" data-photo-index="${index}" data-product-id="${productId}">
        <img src="${photo.previewUrl}" alt="${product.name} photo ${index + 1}">
        <div class="personalization-photo-controls">
          <div class="personalization-photo-fields">
            <input type="text" maxlength="20" data-photo-field="date" value="${escapePersonalizationHtml(photo.date)}" placeholder="Date">
            <input type="text" maxlength="80" data-photo-field="message" value="${escapePersonalizationHtml(photo.message)}" placeholder="Name or message">
          </div>
          <div class="personalization-photo-positioning">
            <label>Zoom <input type="range" min="1" max="3" step="0.1" data-photo-field="zoom" value="${photo.zoom}"></label>
            <label>Horizontal <input type="range" min="0" max="100" step="1" data-photo-field="positionX" value="${photo.positionX}"></label>
            <label>Vertical <input type="range" min="0" max="100" step="1" data-photo-field="positionY" value="${photo.positionY}"></label>
          </div>
        </div>
        <div class="personalization-photo-actions">
          <button type="button" data-card-action="preview-photo" data-product-id="${productId}" data-photo-index="${index}">Preview</button>
          <button type="button" data-card-action="replace-photo" data-product-id="${productId}" data-photo-index="${index}">Replace</button>
          <button type="button" data-card-action="remove-photo" data-product-id="${productId}" data-photo-index="${index}">Remove</button>
        </div>
      </div>
    `).join("");

    const existingSetsText = personalizedSets.map(([cartKey, entry], index) => `
      <button type="button" class="personalized-set-link" data-card-action="edit-set" data-cart-key="${cartKey}" data-product-id="${productId}">
        Set ${index + 1}: ${entry.quantity} print${entry.quantity === 1 ? "" : "s"}
      </button>
    `).join("");

    return `
      <article class="personalization-card" data-product-id="${productId}">
        <div class="personalization-card-header">
          <div>
            <p class="eyebrow">${setCount ? `${setCount} SAVED SET${setCount === 1 ? "" : "S"}` : "GET IT PERSONALIZED"}</p>
            <h3>${product.name}</h3>
          </div>
          <strong>${remaining ? `${remaining} piece${remaining === 1 ? "" : "s"} remaining` : "Set complete"}</strong>
        </div>
        ${buildCardLivePreview(productId, draft)}
        <div class="personalization-card-body">
          <p class="personalization-rule">Maximum of 10 photos per set. To order more than 10 prints, save this set, then create another set.</p>
          <div class="personalized-set-list">${existingSetsText}</div>
          ${remaining > 0 || isEditing ? `
            <section class="personalization-step personalization-step-upload" aria-labelledby="upload-step-${productId}">
              <div class="personalization-step-heading">
                <span class="personalization-step-number">STEP 01</span>
                <h4 id="upload-step-${productId}">Upload Your Photos</h4>
              </div>
              <label class="upload-drop card-upload" for="card-upload-${productId}">
                <strong>Choose photos to upload</strong>
                <span>JPG, PNG or WebP · up to 10 MB each</span>
              </label>
              <input id="card-upload-${productId}" type="file" data-card-upload="${productId}" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple hidden>
            </section>
            <section class="personalization-step personalization-step-border" aria-labelledby="border-step-${productId}">
              <div class="personalization-step-heading">
                <span class="personalization-step-number">STEP 02</span>
                <h4 id="border-step-${productId}">Choose Your Border Style</h4>
              </div>
              <label class="control-label" for="card-border-${productId}">Border style <span>Customize the finish of your print</span></label>
              <select id="card-border-${productId}" class="personalizer-select" data-card-border="${productId}">
                <option value="classic-white" ${draft.border === "classic-white" ? "selected" : ""}>Classic White</option>
                <option value="minimal-border" ${draft.border === "minimal-border" ? "selected" : ""}>Minimal Border</option>
                <option value="full-photo" ${draft.border === "full-photo" ? "selected" : ""}>Full Photo / No Caption Area</option>
              </select>
            </section>
            <section class="personalization-step personalization-step-photos" aria-labelledby="photos-step-${productId}">
              <div class="personalization-step-heading">
                <span class="personalization-step-number">STEP 03</span>
                <h4 id="photos-step-${productId}">Customize Each Photo</h4>
              </div>
              <p class="physical-count">${draft.photos.length} uploaded · ${draft.photos.length} physical print${draft.photos.length === 1 ? "" : "s"}</p>
              <div class="personalization-photo-list">${photoList}</div>
            </section>
            <button type="button" class="primary-button" data-card-action="save-set" data-product-id="${productId}" ${draft.photos.length < 1 ? "disabled" : ""}>Save Personalized Set</button>
          ` : `
            <button type="button" class="secondary-button" data-card-action="create-set" data-product-id="${productId}">Create Another Set</button>
          `}
        </div>
      </article>
    `;
  }).join("");
}

personalizationCards.addEventListener("change", async event => {
  const uploadInput = event.target.closest("[data-card-upload]");
  const borderSelect = event.target.closest("[data-card-border]");

  if (borderSelect) {
    const productId = borderSelect.dataset.cardBorder;
    const draft = ensurePersonalizationDraft(productId);
    draft.border = borderSelect.value;
    draft.photos.forEach(photo => { photo.border = borderSelect.value; });
    updateCardLivePreview(productId);
    return;
  }

  if (!uploadInput) return;
  const productId = uploadInput.dataset.cardUpload;
  const draft = ensurePersonalizationDraft(productId);
  const remaining = getRemainingStandardQuantity(productId);
  const files = Array.from(uploadInput.files || []);
  uploadInput.value = "";
  if (!files.length) return;

  const attemptedCount = draft.photos.length + files.length;

  if (attemptedCount > 10) {
    quoteResult.innerHTML = '<p class="error-message">Maximum of 10 photos per set. Save this set, then create another set.</p>';
    return;
  }

  if (!editingCartKey && attemptedCount > remaining) {
    quoteResult.innerHTML = `<p class="error-message">You currently have ${remaining} piece${remaining === 1 ? "" : "s"} of this variation in your bag, but you're trying to upload ${attemptedCount} photos. Please add ${attemptedCount - remaining} more piece${attemptedCount - remaining === 1 ? "" : "s"} to your bag or remove an extra photo.</p>`;
    return;
  }

  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      quoteResult.innerHTML = `<p class="error-message">${file.name} is not a supported JPG, PNG, or WebP image.</p>`;
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      quoteResult.innerHTML = `<p class="error-message">${file.name} is larger than 10 MB.</p>`;
      return;
    }
  }

  const formData = new FormData();
  files.forEach(file => formData.append("photos", file));
  try {
    const response = await fetch("/api/personalizations/upload", { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    data.photos.forEach((uploaded, index) => {
      draft.photos.push({
        reference: uploaded.reference,
        previewUrl: URL.createObjectURL(files[index]),
        caption: "",
        date: "",
        message: "",
        border: draft.border,
        zoom: 1,
        positionX: 50,
        positionY: 50
      });
    });
    activeCardPhotoIndices.set(productId, draft.photos.length - 1);
    renderPersonalizationCards();
  } catch (error) {
    quoteResult.innerHTML = `<p class="error-message">${error.message}</p>`;
  }
});

personalizationCards.addEventListener("input", event => {
  const field = event.target.closest("[data-photo-field]");
  if (!field) return;
  const photoEditor = event.target.closest("[data-photo-index]");
  const productId = photoEditor.dataset.productId;
  const index = Number(photoEditor.dataset.photoIndex);
  const draft = ensurePersonalizationDraft(productId);
  const photoField = field.dataset.photoField;
  draft.photos[index][photoField] = ["caption", "date", "message"].includes(photoField)
    ? field.value
    : Number(field.value);
  const selectedPhotoIndex = activeCardPhotoIndices.get(productId) || 0;
  activeCardPhotoIndices.set(productId, index);

  if (["caption", "date", "message"].includes(photoField) && selectedPhotoIndex === index) {
    updateCardLivePreviewText(productId, draft.photos[index]);
  } else {
    updateCardLivePreview(productId);
  }
});

personalizationCards.addEventListener("click", event => {
  const actionButton = event.target.closest("[data-card-action]");
  if (!actionButton) return;
  const action = actionButton.dataset.cardAction;
  const productId = actionButton.dataset.productId;
  const draft = ensurePersonalizationDraft(productId);

  if (action === "preview-photo") {
    activeCardPhotoIndices.set(productId, Number(actionButton.dataset.photoIndex));
    updateCardLivePreview(productId);
  }

  if (action === "remove-photo") {
    const index = Number(actionButton.dataset.photoIndex);
    if (!Number.isSafeInteger(index) || !draft.photos[index]) return;

    URL.revokeObjectURL(draft.photos[index].previewUrl);
    draft.photos.splice(index, 1);

    const currentIndex = activeCardPhotoIndices.get(productId) || 0;
    const nextIndex = draft.photos.length
      ? Math.min(index < currentIndex ? currentIndex - 1 : currentIndex, draft.photos.length - 1)
      : 0;
    activeCardPhotoIndices.set(productId, nextIndex);
    renderPersonalizationCards();
  }

  if (action === "replace-photo") {
    const index = Number(actionButton.dataset.photoIndex);
    if (!Number.isSafeInteger(index) || !draft.photos[index]) return;
    replacingCardPhoto = { productId, index };
    cardReplaceInput.click();
  }

  if (action === "edit-set") {
    const entry = cart.get(actionButton.dataset.cartKey);
    if (!entry) return;
    personalizationDrafts.set(productId, JSON.parse(JSON.stringify(entry.personalization)));
    activeCardPhotoIndices.set(productId, 0);
    editingCartKey = actionButton.dataset.cartKey;
    renderPersonalizationCards();
  }

  if (action === "create-set") {
    draft.photos = [];
    editingCartKey = null;
    const standardKey = `standard:${productId}`;
    const entry = cart.get(standardKey) || { kind: "standard", productId, quantity: 0 };
    entry.quantity += 1;
    cart.set(standardKey, entry);
    renderCart();
    renderProducts();
  }

  if (action === "save-set") {
    if (!draft.photos.length || draft.photos.length > 10) {
      quoteResult.innerHTML = '<p class="error-message">Upload between 1 and 10 photos for each personalized set.</p>';
      return;
    }

    if (editingCartKey) {
      const entry = cart.get(editingCartKey);
      if (entry) {
        entry.quantity = draft.photos.length;
        entry.personalization = JSON.parse(JSON.stringify(draft));
      }
      editingCartKey = null;
    } else {
      const remaining = getRemainingStandardQuantity(productId);
      if (draft.photos.length > remaining) {
        quoteResult.innerHTML = '<p class="error-message">This set exceeds the remaining pieces in the Shopping Bag.</p>';
        return;
      }
      const cartKey = `personalized:${crypto.randomUUID()}`;
      cart.set(cartKey, {
        kind: "personalized",
        setId: `SET-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        personalizationStatus: "complete",
        productId,
        quantity: draft.photos.length,
        personalization: JSON.parse(JSON.stringify(draft))
      });
      const standardKey = `standard:${productId}`;
      const standardEntry = cart.get(standardKey);
      standardEntry.quantity -= draft.photos.length;
      if (standardEntry.quantity <= 0) cart.delete(standardKey);
    }

    personalizationDrafts.set(productId, { formatId: productId, border: "classic-white", photos: [] });
    renderCart();
    renderProducts();
  }
});

cardReplaceInput.addEventListener("change", async event => {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file || !replacingCardPhoto) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    quoteResult.innerHTML = `<p class="error-message">${file.name} is not a supported JPG, PNG, or WebP image.</p>`;
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    quoteResult.innerHTML = `<p class="error-message">${file.name} is larger than 10 MB.</p>`;
    return;
  }

  const formData = new FormData();
  formData.append("photos", file);
  try {
    const response = await fetch("/api/personalizations/upload", { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message);
    const draft = ensurePersonalizationDraft(replacingCardPhoto.productId);
    const photo = draft.photos[replacingCardPhoto.index];
    URL.revokeObjectURL(photo.previewUrl);
    photo.reference = data.photos[0].reference;
    photo.previewUrl = URL.createObjectURL(file);
    const replacedIndex = replacingCardPhoto.index;
    activeCardPhotoIndices.set(replacingCardPhoto.productId, replacedIndex);
    renderPersonalizationCards();
  } catch (error) {
    quoteResult.innerHTML = `<p class="error-message">${error.message}</p>`;
  } finally {
    replacingCardPhoto = null;
  }
});

document.getElementById("open-personalizer").addEventListener("click", () => {
  personalizer.hidden = false;
  renderPersonalizationCards();
  personalizer.scrollIntoView({ behavior: "smooth", block: "start" });
});

document.getElementById("close-personalizer").addEventListener("click", () => {
  personalizer.hidden = true;
});

async function loadProducts() {
  const response = await fetch(`${API}/products`);
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error("Unable to load products.");
  products = data.products;
  renderProducts();
  renderPersonalizationCards();
}

async function initialize() {
  try {
    await loadProducts();
    renderCart();
  } catch (error) {
    grid.innerHTML = `<p class="error-message">${error.message}</p>`;
  }
}

initialize();
