import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');
const { ProductsService } = require('../dist/modules/products/products.service.js');

test('ProductsService live PostgreSQL CRUD, offer validation, price history, and cross-store isolation', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('DATABASE_URL not configured');
    return;
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const emittedEvents = [];
  const realtimeStub = {
    emitStoreEvent: (storeId, payload) => emittedEvents.push({ storeId, payload }),
  };
  const productsService = new ProductsService(prisma, realtimeStub);

  const uniqueSuffix = Date.now();
  let storeAId = null;
  let storeBId = null;
  let ownerAId = null;
  let ownerBId = null;

  try {
    const storeA = await prisma.store.create({
      data: {
        store_name: `Test Store A ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeAId = storeA.id;

    const storeB = await prisma.store.create({
      data: {
        store_name: `Test Store B ${uniqueSuffix}`,
        preferred_language: 'EN_TA',
        status: 'ACTIVE',
      },
    });
    storeBId = storeB.id;

    const ownerA = await prisma.user.create({
      data: {
        store_id: storeAId,
        full_name: 'Owner Test A',
        email: `test-owner-a-${uniqueSuffix}@smartprice.local`,
        password_hash: 'test-hash-not-used-for-login',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
    });
    ownerAId = ownerA.id;

    const ownerB = await prisma.user.create({
      data: {
        store_id: storeBId,
        full_name: 'Owner Test B',
        email: `test-owner-b-${uniqueSuffix}@smartprice.local`,
        password_hash: 'test-hash-not-used-for-login',
        role: 'STORE_OWNER',
        status: 'ACTIVE',
      },
    });
    ownerBId = ownerB.id;

    const catA = await prisma.category.create({
      data: {
        store_id: storeAId,
        category_name: 'Groceries / மளிகை',
        sort_order: 1,
        is_active: true,
      },
    });

    // 1. Add Product (bilingual Tamil + English + image)
    const sampleDataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const created = await productsService.createProduct(storeAId, ownerAId, {
      product_name: 'Idli Rice / இட்லி அரிசி',
      category_id: catA.id,
      unit: '1 KG',
      selling_price: 55.0,
      offer_price: 50.0,
      sku: `IDLI-${uniqueSuffix}`,
      image_url: sampleDataUri,
      display_enabled: true,
    });

    assert.equal(created.product_name, 'Idli Rice / இட்லி அரிசி');
    assert.equal(created.selling_price, 55);
    assert.equal(created.offer_price, 50);
    assert.equal(created.image_url, sampleDataUri);
    assert.equal(created.store_id, storeAId);

    // Reject invalid image_url scheme
    await assert.rejects(
      () =>
        productsService.createProduct(storeAId, ownerAId, {
          product_name: 'Bad Image Product',
          category_id: catA.id,
          unit: '1 KG',
          selling_price: 20,
          image_url: 'javascript:alert(1)',
        }),
      (err) => err.status === 400,
    );

    // 2. Verify record in PostgreSQL
    const dbProduct = await prisma.product.findUnique({
      where: { id: created.id },
      include: { current_price: true },
    });
    assert.ok(dbProduct);
    assert.equal(Number(dbProduct.current_price.selling_price), 55);

    // 3. Edit Product & update/clear image_url
    const edited = await productsService.updateProduct(storeAId, ownerAId, created.id, {
      product_name: 'Premium Idli Rice / உயர்தர இட்லி அரிசி',
      category_id: catA.id,
      unit: '5 KG',
      sku: `IDLI-${uniqueSuffix}-5KG`,
      image_url: 'https://cdn.example.com/premium-idli-rice.jpg',
      display_enabled: true,
    });
    assert.equal(edited.product_name, 'Premium Idli Rice / உயர்தர இட்லி அரிசி');
    assert.equal(edited.unit, '5 KG');
    assert.equal(edited.image_url, 'https://cdn.example.com/premium-idli-rice.jpg');

    const clearedImg = await productsService.updateProduct(storeAId, ownerAId, created.id, {
      product_name: 'Premium Idli Rice / உயர்தர இட்லி அரிசி',
      category_id: catA.id,
      unit: '5 KG',
      image_url: null,
      display_enabled: true,
    });
    assert.equal(clearedImg.image_url, null);

    // 4. Reject invalid offer price >= selling price
    await assert.rejects(
      () =>
        productsService.updateProductPrice(storeAId, ownerAId, created.id, {
          selling_price: 250,
          offer_price: 250,
          confirm_change: true,
        }),
      (err) => err.status === 422,
    );

    // 5. Update Price with confirmation & verify Price History
    const priceRes = await productsService.updateProductPrice(
      storeAId,
      ownerAId,
      created.id,
      {
        selling_price: 260,
        offer_price: 245,
        confirm_change: true,
      },
    );
    assert.equal(priceRes.selling_price, 260);
    assert.equal(priceRes.offer_price, 245);
    assert.ok(typeof priceRes.update_id === 'string' && priceRes.update_id.length > 0);
    assert.ok(typeof priceRes.dataset_version === 'number' && priceRes.dataset_version >= 1);

    const history = await productsService.getProductPriceHistory(storeAId, created.id);
    assert.equal(history.length, 2);
    assert.equal(priceRes.update_id, history[0].id);
    assert.equal(history[0].old_selling_price, 55);
    assert.equal(history[0].new_selling_price, 260);
    assert.equal(history[0].old_offer_price, 50);
    assert.equal(history[0].new_offer_price, 245);
    assert.equal(history[0].changed_by, ownerAId);

    // 5b. Edit Product selling_price & offer_price -> updates existing product, preserves history & emits sync
    await assert.rejects(
      () =>
        productsService.updateProduct(storeAId, ownerAId, created.id, {
          product_name: 'Premium Idli Rice / உயர்தர இட்லி அரிசி',
          category_id: catA.id,
          unit: '5 KG',
          selling_price: 270,
          offer_price: 275,
          display_enabled: true,
        }),
      (err) => err.status === 422,
    );

    const editedWithOffer = await productsService.updateProduct(
      storeAId,
      ownerAId,
      created.id,
      {
        product_name: 'Premium Idli Rice / உயர்தர இட்லி அரிசி',
        category_id: catA.id,
        unit: '5 KG',
        selling_price: 270,
        offer_price: 240,
        display_enabled: true,
      },
    );
    assert.equal(editedWithOffer.id, created.id);
    assert.equal(editedWithOffer.selling_price, 270);
    assert.equal(editedWithOffer.offer_price, 240);

    const historyAfterEditOffer = await productsService.getProductPriceHistory(
      storeAId,
      created.id,
    );
    assert.equal(historyAfterEditOffer.length, 3);
    assert.equal(historyAfterEditOffer[0].old_selling_price, 260);
    assert.equal(historyAfterEditOffer[0].new_selling_price, 270);
    assert.equal(historyAfterEditOffer[0].old_offer_price, 245);
    assert.equal(historyAfterEditOffer[0].new_offer_price, 240);

    const editedOfferCleared = await productsService.updateProduct(
      storeAId,
      ownerAId,
      created.id,
      {
        product_name: 'Premium Idli Rice / உயர்தர இட்லி அரிசி',
        category_id: catA.id,
        unit: '5 KG',
        selling_price: 270,
        offer_price: null,
        display_enabled: true,
      },
    );
    assert.equal(editedOfferCleared.id, created.id);
    assert.equal(editedOfferCleared.selling_price, 270);
    assert.equal(editedOfferCleared.offer_price, null);

    // 6. Activate / Deactivate product
    const deactivated = await productsService.updateProductStatus(
      storeAId,
      ownerAId,
      created.id,
      { is_active: false },
    );
    assert.equal(deactivated.is_active, false);

    // 7. Search & Filter
    const searchRes = await productsService.listProducts(storeAId, {
      search: 'இட்லி',
      status: 'INACTIVE',
    });
    assert.equal(searchRes.total, 1);

    // 8. Cross-store isolation: Store B cannot access, edit, or update price of Store A product
    await assert.rejects(
      () => productsService.getProductById(storeBId, created.id),
      (err) => err.status === 404,
    );
    await assert.rejects(
      () =>
        productsService.updateProductPrice(storeBId, ownerBId, created.id, {
          selling_price: 100,
          offer_price: null,
          confirm_change: true,
        }),
      (err) => err.status === 404,
    );
    const storeBList = await productsService.listProducts(storeBId, {});
    assert.equal(storeBList.total, 0);

    assert.ok(emittedEvents.some((e) => e.payload.event === 'product.price.updated'));

    // 9. SRS 7.1 non-negative vs published > 0 price rule
    await assert.rejects(
      () =>
        productsService.createProduct(storeAId, ownerAId, {
          product_name: '   ',
          category_id: catA.id,
          unit: '1 KG',
          selling_price: 50,
          display_enabled: true,
        }),
      (err) => err.status === 400,
    );

    await assert.rejects(
      () =>
        productsService.createProduct(storeAId, ownerAId, {
          product_name: 'Published Zero Product',
          category_id: catA.id,
          unit: 'Piece',
          selling_price: 0,
          display_enabled: true,
        }),
      (err) => err.status === 422,
    );

    const hiddenZero = await productsService.createProduct(storeAId, ownerAId, {
      product_name: 'Hidden Draft Product',
      category_id: catA.id,
      unit: 'Pack',
      selling_price: 0,
      display_enabled: false,
    });
    assert.equal(hiddenZero.selling_price, 0);

    // Cannot publish to screen while selling_price is 0
    await assert.rejects(
      () =>
        productsService.updateProductStatus(storeAId, ownerAId, hiddenZero.id, {
          is_active: true,
          display_enabled: true,
        }),
      (err) => err.status === 422,
    );

    // 10. Soft deletion preserves price history & audit logs while removing from active catalogue
    await assert.rejects(
      () => productsService.softDeleteProduct(storeBId, ownerBId, created.id),
      (err) => err.status === 404,
    );

    const deletedRes = await productsService.softDeleteProduct(
      storeAId,
      ownerAId,
      created.id,
    );
    assert.equal(deletedRes.id, created.id);
    assert.ok(deletedRes.deleted_at);

    await assert.rejects(
      () => productsService.getProductById(storeAId, created.id),
      (err) => err.status === 404,
    );

    const preservedHistory = await prisma.priceHistory.findMany({
      where: { store_id: storeAId, product_id: created.id },
    });
    assert.equal(preservedHistory.length, 4);

    const deleteAudit = await prisma.auditLog.findFirst({
      where: { store_id: storeAId, action: 'PRODUCT_DELETED', entity_id: created.id },
    });
    assert.ok(deleteAudit);
    assert.ok(emittedEvents.some((e) => e.payload.event === 'product.disabled'));
  } finally {
    // Clean up ONLY the temporary test stores/records created by this test
    if (storeAId) {
      await prisma.auditLog.deleteMany({ where: { store_id: storeAId } });
      await prisma.priceHistory.deleteMany({ where: { store_id: storeAId } });
      await prisma.productPrice.deleteMany({
        where: { product: { store_id: storeAId } },
      });
      await prisma.product.deleteMany({ where: { store_id: storeAId } });
      await prisma.category.deleteMany({ where: { store_id: storeAId } });
      await prisma.user.deleteMany({ where: { store_id: storeAId } });
      await prisma.store.deleteMany({ where: { id: storeAId } });
    }
    if (storeBId) {
      await prisma.user.deleteMany({ where: { store_id: storeBId } });
      await prisma.store.deleteMany({ where: { id: storeBId } });
    }
    await prisma.$disconnect();
  }
});
