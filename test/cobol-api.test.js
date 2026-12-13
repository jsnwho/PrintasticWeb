const assert = require("node:assert/strict");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const test = require("node:test");

const port = 3127;
const baseUrl = `http://127.0.0.1:${port}`;

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("Printastic server did not start");
}

test("COBOL API calculation and validation", async t => {
  const server = spawn(process.execPath, ["backend/server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore"
  });

  t.after(() => server.kill("SIGTERM"));
  await waitForServer();

  const productsResponse = await fetch(`${baseUrl}/api/products`);
  const products = await productsResponse.json();
  assert.equal(productsResponse.status, 200);
  assert.equal(products.products.find(p => p.id === "square-instant").stock, 100);

  const calculationResponse = await fetch(`${baseUrl}/api/orders/calculate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [
        { productId: "square-instant", quantity: 3 },
        { productId: "mini-instant", quantity: 2 }
      ]
    })
  });
  const calculation = await calculationResponse.json();
  assert.equal(calculationResponse.status, 200);
  assert.equal(calculation.calculationEngine, "GnuCOBOL");
  assert.equal(calculation.items[0].subtotal, 30);
  assert.equal(calculation.items[1].subtotal, 30);
  assert.equal(calculation.total, 60);

  for (const quantity of [0, -1, 1.5, "", "abc", 101]) {
    const response = await fetch(`${baseUrl}/api/orders/calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ productId: "square-instant", quantity }]
      })
    });
    assert.equal(response.status, 400);
  }

  const invalidProductResponse = await fetch(`${baseUrl}/api/orders/calculate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{ productId: "unknown", quantity: 1 }]
    })
  });
  assert.equal(invalidProductResponse.status, 400);

  const purchaseResponse = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer: { name: "Test Buyer", email: "buyer@example.com" },
      items: [
        { productId: "square-instant", quantity: 3 },
        { productId: "mini-instant", quantity: 2 }
      ]
    })
  });
  const purchase = await purchaseResponse.json();
  assert.equal(purchaseResponse.status, 201);
  assert.equal(purchase.order.status, "Confirmed");
  assert.equal(purchase.order.total, 60);

  const updatedProducts = await (await fetch(`${baseUrl}/api/products`)).json();
  assert.equal(updatedProducts.products.find(p => p.id === "square-instant").stock, 97);
  assert.equal(updatedProducts.products.find(p => p.id === "mini-instant").stock, 98);
});

test("Personalization uploads and COBOL checkout", async t => {
  const personalizationPort = 3128;
  const personalizationUrl = `http://127.0.0.1:${personalizationPort}`;
  const server = spawn(process.execPath, ["backend/server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(personalizationPort) },
    stdio: "ignore"
  });

  t.after(() => server.kill("SIGTERM"));
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      if ((await fetch(`${personalizationUrl}/api/health`)).ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }

  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64"
  );
  const form = new FormData();
  form.append("photos", new Blob([png], { type: "image/png" }), "test-photo.png");

  const uploadResponse = await fetch(`${personalizationUrl}/api/personalizations/upload`, {
    method: "POST",
    body: form
  });
  const upload = await uploadResponse.json();
  assert.equal(uploadResponse.status, 201);
  assert.equal(upload.photos.length, 1);

  const unsupportedForm = new FormData();
  unsupportedForm.append("photos", new Blob(["not an image"], { type: "text/plain" }), "test.txt");
  const unsupportedResponse = await fetch(`${personalizationUrl}/api/personalizations/upload`, {
    method: "POST",
    body: unsupportedForm
  });
  assert.equal(unsupportedResponse.status, 400);

  const personalization = {
    formatId: "square-instant",
    border: "classic-white",
    photos: [{
      reference: upload.photos[0].reference,
      caption: "Summer 2026",
      date: "2026",
      message: "Made with love",
      border: "classic-white",
      zoom: 1.2,
      positionX: 50,
      positionY: 50
    }]
  };

  const calculateResponse = await fetch(`${personalizationUrl}/api/orders/calculate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      items: [{
        productId: "square-instant",
        quantity: 1,
        personalization
      }]
    })
  });
  const calculation = await calculateResponse.json();
  assert.equal(calculateResponse.status, 200);
  assert.equal(calculation.calculationEngine, "GnuCOBOL");
  assert.equal(calculation.items[0].quantity, 1);
  assert.equal(calculation.total, 10);
  assert.equal(calculation.items[0].personalization.photos[0].caption, "Summer 2026");

  const purchaseResponse = await fetch(`${personalizationUrl}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer: { name: "Personalized Buyer", email: "personal@example.com" },
      items: [{
        productId: "square-instant",
        quantity: 1,
        personalization
      }]
    })
  });
  const purchase = await purchaseResponse.json();
  assert.equal(purchaseResponse.status, 201);
  assert.equal(purchase.order.status, "Confirmed");
  assert.equal(purchase.order.items[0].quantity, 1);
  assert.equal(purchase.order.total, 10);
  assert.equal(purchase.order.items[0].personalization.photos[0].caption, "Summer 2026");

  const script = fs.readFileSync("frontend/js/app.js", "utf8");
  assert.match(script, /action === "remove-photo"/);
  assert.match(script, /draft\.photos\.splice\(index, 1\)/);
  assert.match(script, /Maximum of 10 photos per set/);
  assert.match(script, /attemptedCount/);
});

test("Cart personalizer includes independent Live Preview cards", () => {
  const html = fs.readFileSync("frontend/index.html", "utf8");
  const script = fs.readFileSync("frontend/js/app.js", "utf8");
  const css = fs.readFileSync("frontend/css/style.css", "utf8");
  assert.match(html, /id="personalization-cards"/);
  assert.doesNotMatch(html, /Copies of each unique photo/);
  assert.match(script, /renderPersonalizationCards/);
  assert.match(script, /buildCardLivePreview/);
  assert.match(script, /activeCardPhotoIndices/);
  assert.match(css, /\.card-live-preview/);
  assert.match(css, /\.card-preview-frame\.mini/);
  assert.match(css, /\.card-preview-frame\.wide/);
});
