import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORDER_PATH = path.resolve(__dirname, "..", "data", "order.json");

const baseOrder = JSON.parse(fs.readFileSync(ORDER_PATH, "utf8"));

const DEMO_ITEM_10 = {
  supplierName: "Тройник ПВХ для наружной канализации DN160/110, 45°",
  supplierSku: "DEMO-010",
  unitPriceKopecks: 145000,
  lineTotalKopecks: 580000,
  shippingEta: "5-7 рабочих дней после оплаты",
  status: "matched",
  isDemoSimulated: true,
};

const STEPS = [
  {
    key: "received",
    label: "Заявка получена",
    payment: { status: "not_billed", label: "Счёт не выставлен", tone: "neutral" },
    summary: "Заявка зарегистрирована и передана менеджеру. Скоро начнём подбор товаров поставщиков.",
    buyerAction: "Действий от вас пока не требуется.",
    actionRequired: false,
    isDemoSimulated: false,
    invoice: {
      available: false,
      isPreliminary: false,
      statusNote: "Счёт сформируется после подбора первых позиций.",
    },
  },
  {
    key: "in_progress",
    label: "Идёт подбор товаров",
    payment: { status: "unpaid", label: "Не оплачен", tone: "warning" },
    summary:
      "Подобраны 9 из 10 позиций. По позиции \"Тройник DN160/110 45°\" уточняем наличие и цену у поставщиков.",
    buyerAction:
      "Можно проверить подобранные товары и скачать предварительный счёт, либо дождаться финального расчёта по всем 10 позициям.",
    actionRequired: false,
    isDemoSimulated: false,
    invoice: {
      available: true,
      isPreliminary: true,
      statusNote: "Предварительный счёт на 9 подобранных позиций. Позиция 10 в него не включена.",
    },
  },
  {
    key: "ready",
    label: "Предложение готово",
    payment: { status: "unpaid", label: "Ожидает оплаты", tone: "warning" },
    summary: "Все 10 позиций подобраны, итоговая стоимость зафиксирована.",
    buyerAction: "Требуется действие: проверьте состав предложения, скачайте счёт и оплатите заказ.",
    actionRequired: true,
    isDemoSimulated: true,
    invoice: {
      available: true,
      isPreliminary: false,
      statusNote: "Итоговый счёт сформирован по всем 10 позициям. В демо-режиме скачивается учебный PDF.",
    },
  },
  {
    key: "paid_fulfilling",
    label: "Комплектуем заказ",
    payment: { status: "paid", label: "Оплачен", tone: "success" },
    summary: "Оплата поступила. Заказ передан поставщикам в комплектацию по указанным срокам отгрузки.",
    buyerAction: "Действий от вас не требуется. Уведомим, когда заказ будет готов к выдаче.",
    actionRequired: false,
    isDemoSimulated: true,
    invoice: {
      available: true,
      isPreliminary: false,
      statusNote: "Счёт оплачен. Копию документа можно скачать в любой момент.",
    },
  },
  {
    key: "completed",
    label: "Готово к отгрузке",
    payment: { status: "paid", label: "Оплачен", tone: "success" },
    summary: "Все позиции укомплектованы и готовы к отгрузке со склада.",
    buyerAction: "Требуется действие: согласуйте время доставки или самовывоза с менеджером.",
    actionRequired: true,
    isDemoSimulated: true,
    invoice: {
      available: true,
      isPreliminary: false,
      statusNote: "Счёт оплачен. Документ доступен для скачивания.",
    },
  },
];

export const ALLOWED_STATES = STEPS.map((step) => step.key);

// Копируем и приводим позиции заявки к выбранному демо-этапу без мутации исходного JSON.
function buildItemsForState(stateKey) {
  return baseOrder.items.map((raw) => {
    const item = { ...raw };

    if (stateKey === "received") {
      return {
        ...item,
        supplierName: null,
        supplierSku: null,
        unitPriceKopecks: null,
        lineTotalKopecks: null,
        shippingEta: null,
        status: "pending",
      };
    }

    if (stateKey === "in_progress") {
      return item;
    }

    // Для этапов ready, paid_fulfilling и completed подставляем условное предложение для 10-й позиции.
    if (item.status === "pending" && item.id === 10) {
      return {
        ...item,
        ...DEMO_ITEM_10,
      };
    }

    return item;
  });
}

export function getOrderByState(stateKey = "in_progress") {
  const activeIndex = STEPS.findIndex((step) => step.key === stateKey);
  if (activeIndex === -1) {
    return null;
  }

  const active = STEPS[activeIndex];
  const items = buildItemsForState(stateKey);

  // Считаем количество подобранных позиций и сумму строго по оценённым строкам.
  let processedCount = 0;
  let totalKopecks = 0;
  for (const item of items) {
    if (item.status === "matched" && typeof item.lineTotalKopecks === "number") {
      processedCount += 1;
      totalKopecks += item.lineTotalKopecks;
    }
  }

  const steps = STEPS.map((step, index) => ({
    key: step.key,
    label: step.label,
    stepState: index < activeIndex ? "done" : index === activeIndex ? "current" : "upcoming",
  }));

  return {
    number: baseOrder.number,
    currency: baseOrder.currency,
    payer: { ...baseOrder.payer },
    state: active.key,
    demoStates: STEPS.map(({ key, label }) => ({ key, label })),
    processing: {
      key: active.key,
      label: active.label,
      summary: active.summary,
      buyerAction: active.buyerAction,
      actionRequired: active.actionRequired,
      isDemoSimulated: active.isDemoSimulated,
    },
    payment: { ...active.payment },
    steps,
    processedCount,
    totalCount: items.length,
    totalKopecks,
    invoice: {
      ...baseOrder.invoice,
      available: active.invoice.available,
      isPreliminary: active.invoice.isPreliminary,
      statusNote: active.invoice.statusNote,
      downloadUrl: "/api/order/invoice",
      previewUrl: "/materials/invoice-demo.pdf",
    },
    items,
  };
}
