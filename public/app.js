const appEl = document.getElementById("app");
const demoButtonsEl = document.getElementById("demo-buttons");

const rubFormatter = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 2,
});

let currentOrder = null;
let currentFilter = "all";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatMoney(kopecks) {
  if (typeof kopecks !== "number") {
    return "";
  }
  const rubles = kopecks / 100;
  return `${rubFormatter.format(rubles)} ₽`;
}

function formatPositionsWord(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "позиция";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "позиции";
  return "позиций";
}

function getInitialState() {
  const params = new URLSearchParams(window.location.search);
  return params.get("state") || "in_progress";
}

function updateUrlState(stateKey) {
  const url = new URL(window.location.href);
  if (stateKey === "in_progress") {
    url.searchParams.delete("state");
  } else {
    url.searchParams.set("state", stateKey);
  }
  window.history.replaceState({}, "", url);
}

function renderDemoButtons(demoStates, activeState) {
  demoButtonsEl.innerHTML = demoStates
    .map((state) => {
      const selected = state.key === activeState;
      return `<button type="button" class="demo-btn" role="tab" aria-selected="${selected}" data-state="${escapeHtml(state.key)}">${escapeHtml(state.label)}</button>`;
    })
    .join("");
}

function renderPendingCallout(order, pendingItems) {
  if (order.state !== "in_progress" || pendingItems.length === 0) {
    return "";
  }

  const first = pendingItems[0];
  const detail =
    pendingItems.length === 1
      ? `1 позиция ещё на подборе: ${escapeHtml(first.clientName)} (${escapeHtml(first.quantity)} ${escapeHtml(first.unit)}).`
      : `На подборе ещё ${pendingItems.length} ${formatPositionsWord(pendingItems.length)}.`;

  return `
    <div class="pending-callout">
      <strong>Итог предварительный и может измениться</strong>
      ${detail} Она не включена в текущую сумму и предварительный счёт. После подбора итог обновится.
    </div>
  `;
}

function renderItemsRows(items) {
  if (items.length === 0) {
    return `<tr><td colspan="6" class="items-empty">По выбранному фильтру позиций нет.</td></tr>`;
  }

  return items
    .map((item) => {
      const isPending = item.status !== "matched";
      const rowClass = isPending ? "row-pending" : "";

      const supplierBlock = isPending
        ? `
          <div class="item-supplier-block is-pending">
            <div class="item-supplier-line">
              <span class="item-arrow" aria-hidden="true">↳</span>
              <span class="mini-badge pending">Ожидает подбора</span>
            </div>
            <div class="pending-text">Подбираем товар и цену у поставщиков</div>
          </div>
        `
        : `
          <div class="item-supplier-block">
            <div class="item-supplier-line">
              <span class="item-arrow" aria-hidden="true">↳</span>
              <span class="item-role">Подобрано</span>
              <span class="sku-badge">${escapeHtml(item.supplierSku)}</span>
              ${item.isDemoSimulated ? `<span class="mini-badge demo">демо</span>` : ""}
            </div>
            <div>${escapeHtml(item.supplierName)}</div>
          </div>
        `;

      const priceCell = isPending
        ? `<span class="muted-value">Уточняется</span>`
        : `<span class="tabular">${escapeHtml(formatMoney(item.unitPriceKopecks))}</span>`;

      const sumCell = isPending
        ? `<span class="muted-value">Уточняется</span>`
        : `<strong class="tabular">${escapeHtml(formatMoney(item.lineTotalKopecks))}</strong>`;

      const etaCell = isPending
        ? `<span class="muted-value">После подбора</span>`
        : escapeHtml(item.shippingEta || "Уточняется");

      return `
        <tr class="${rowClass}">
          <td class="cell-num tabular">${escapeHtml(item.id)}</td>
          <td class="cell-name">
            <div class="item-client-row">
              <span class="item-role">Заявка</span>
              <span class="item-client-name">${escapeHtml(item.clientName)}</span>
            </div>
            ${supplierBlock}
          </td>
          <td class="num tabular" data-label="Кол-во">${escapeHtml(item.quantity)} ${escapeHtml(item.unit)}</td>
          <td class="num" data-label="Цена">${priceCell}</td>
          <td class="num" data-label="Сумма">${sumCell}</td>
          <td class="cell-eta" data-label="Отгрузка">${etaCell}</td>
        </tr>
      `;
    })
    .join("");
}

function renderOrder(order) {
  currentOrder = order;
  renderDemoButtons(order.demoStates, order.state);

  const pendingItems = order.items.filter((item) => item.status !== "matched");
  const matchedItems = order.items.filter((item) => item.status === "matched");

  const filteredItems =
    currentFilter === "matched"
      ? matchedItems
      : currentFilter === "pending"
        ? pendingItems
        : order.items;

  const progressPercent = order.totalCount
    ? Math.round((order.processedCount / order.totalCount) * 100)
    : 0;

  const stepperHtml = order.steps
    .map((step, index) => {
      const marker = step.stepState === "done" ? "✓" : String(index + 1);
      return `
        <li class="step is-${escapeHtml(step.stepState)}" ${step.stepState === "current" ? 'aria-current="step"' : ""}>
          <span class="step-dot" aria-hidden="true">${marker}</span>
          <span class="step-label">${escapeHtml(step.label)}</span>
        </li>
      `;
    })
    .join("");

  const totalAmountHtml =
    order.processedCount === 0
      ? `<div class="total-amount is-pending">Сумма рассчитывается</div>
         <div class="total-caption">Пока ни одна позиция не оценена (0 из ${escapeHtml(order.totalCount)})</div>`
      : pendingItems.length > 0
        ? `<div class="total-amount tabular">${escapeHtml(formatMoney(order.totalKopecks))}</div>
           <div class="total-caption">Предварительный итог по ${escapeHtml(order.processedCount)} из ${escapeHtml(order.totalCount)} позиций</div>`
        : `<div class="total-amount tabular">${escapeHtml(formatMoney(order.totalKopecks))}</div>
           <div class="total-caption">Итоговая сумма по всем ${escapeHtml(order.totalCount)} позициям</div>`;

  const invoiceActionsHtml = order.invoice.available
    ? `
      <a class="btn btn-primary" href="${escapeHtml(order.invoice.downloadUrl)}" download="invoice-${escapeHtml(order.invoice.number)}.pdf">
        Скачать счёт PDF
      </a>
      <a class="btn btn-link" href="${escapeHtml(order.invoice.previewUrl)}" target="_blank" rel="noopener">
        Открыть в новой вкладке
      </a>
    `
    : `
      <button type="button" class="btn btn-disabled" disabled aria-disabled="true">
        Счёт пока не сформирован
      </button>
    `;

  const footerNote =
    order.processedCount === 0
      ? "Позиции ожидают подбора и оценки у поставщиков."
      : pendingItems.length > 0
        ? `Сумма указана по ${order.processedCount} оценённым позициям. Не включено: ${pendingItems.length} ${formatPositionsWord(pendingItems.length)}.`
        : `Оценены все ${order.totalCount} позиций заявки.`;

  const footerTotalValue =
    order.processedCount === 0 ? "Уточняется" : formatMoney(order.totalKopecks);

  const demoSimulationNote = order.processing.isDemoSimulated
    ? `<div class="demo-note">Для демонстрации этого этапа позиция №10 заполнена условным предложением (5 800 ₽). В исходных данных заявки она ожидает подбора.</div>`
    : "";

  const paymentTone = ["neutral", "warning", "success"].includes(order.payment.tone)
    ? order.payment.tone
    : "neutral";

  appEl.innerHTML = `
    <div class="stack">
      <section class="card">
        <div class="order-header">
          <div class="order-title-group">
            <span class="order-subtitle">Кабинет покупателя</span>
            <h1 class="order-title tabular">Заявка №${escapeHtml(order.number)}</h1>
          </div>
          <div class="order-statuses">
            <div class="status-pill tone-primary">
              <span class="status-pill-axis">Обработка:</span>
              <span class="status-pill-value">${escapeHtml(order.processing.label)}</span>
            </div>
            <div class="status-pill tone-${paymentTone}">
              <span class="status-pill-axis">Оплата:</span>
              <span class="status-pill-value">${escapeHtml(order.payment.label)}</span>
            </div>
          </div>
        </div>

        <div class="progress-row">
          <span class="progress-text tabular">Подобрано ${escapeHtml(order.processedCount)} из ${escapeHtml(order.totalCount)} позиций</span>
          <div class="progress-track" role="progressbar" aria-valuenow="${progressPercent}" aria-valuemin="0" aria-valuemax="100" aria-label="Прогресс подбора позиций">
            <div class="progress-fill ${order.processedCount === order.totalCount ? "is-complete" : ""}" style="width: ${progressPercent}%"></div>
          </div>
        </div>
      </section>

      <section class="card" aria-label="Этапы обработки заявки">
        <ol class="stepper">${stepperHtml}</ol>

        <div class="status-details">
          <div class="status-box">
            <div class="status-box-title">Что происходит сейчас</div>
            <p>${escapeHtml(order.processing.summary)}</p>
          </div>
          <div class="status-box ${order.processing.actionRequired ? "is-action" : ""}">
            <div class="status-box-title">
              <span>Что нужно от вас</span>
              ${order.processing.actionRequired ? `<span class="mini-badge action">Требуется действие</span>` : ""}
            </div>
            <p>${escapeHtml(order.processing.buyerAction)}</p>
          </div>
        </div>

        ${demoSimulationNote}
      </section>

      <section class="summary-grid">
        <div class="card">
          <h2 class="card-heading">Итог и счёт</h2>
          ${totalAmountHtml}
          ${renderPendingCallout(order, pendingItems)}
          <div class="summary-meta">
            Учебная сумма, без отдельного начисления НДС. Сроки отгрузки по позициям: 2-3 и 5-7 раб. дн. после оплаты.
          </div>

          <div class="invoice-block">
            <div class="invoice-header">
              <span class="invoice-title tabular">Счёт ${escapeHtml(order.invoice.number)}</span>
              ${order.invoice.isPreliminary ? `<span class="mini-badge pending">Предварительный</span>` : ""}
            </div>
            <p class="invoice-note">${escapeHtml(order.invoice.statusNote)}</p>
            <div class="invoice-actions">${invoiceActionsHtml}</div>
            <div class="training-note">${escapeHtml(order.invoice.note)}</div>
          </div>
        </div>

        <div class="card">
          <h2 class="card-heading">Плательщик</h2>
          <dl class="payer-list">
            <dt>Компания</dt>
            <dd class="payer-name">${escapeHtml(order.payer.name)}</dd>
            <dt>ИНН</dt>
            <dd class="tabular">${escapeHtml(order.payer.inn)}</dd>
            <dt>КПП</dt>
            <dd class="tabular">${escapeHtml(order.payer.kpp)}</dd>
            <dt>Адрес</dt>
            <dd>${escapeHtml(order.payer.address)}</dd>
            <dt>Email</dt>
            <dd>${escapeHtml(order.payer.email)}</dd>
          </dl>
          <div class="payer-note">${escapeHtml(order.payer.note)}</div>
        </div>
      </section>

      <section class="card items-card" aria-label="Товарные позиции">
        <div class="items-header">
          <h2 class="card-heading">Товарные позиции</h2>
          <div class="filter-tabs" role="group" aria-label="Фильтр позиций">
            <button type="button" class="filter-tab" data-filter="all" aria-pressed="${currentFilter === "all"}">
              Все (${escapeHtml(order.items.length)})
            </button>
            <button type="button" class="filter-tab" data-filter="matched" aria-pressed="${currentFilter === "matched"}">
              Подобраны (${escapeHtml(matchedItems.length)})
            </button>
            <button type="button" class="filter-tab" data-filter="pending" aria-pressed="${currentFilter === "pending"}">
              Ожидают подбора (${escapeHtml(pendingItems.length)})
            </button>
          </div>
        </div>

        <table class="items-table">
          <colgroup>
            <col class="col-num" />
            <col />
            <col class="col-qty" />
            <col class="col-price" />
            <col class="col-sum" />
            <col class="col-eta" />
          </colgroup>
          <thead>
            <tr>
              <th>№</th>
              <th>Позиция заявки и товар поставщика</th>
              <th class="num">Кол-во</th>
              <th class="num">Цена</th>
              <th class="num">Сумма</th>
              <th>Отгрузка</th>
            </tr>
          </thead>
          <tbody>
            ${renderItemsRows(filteredItems)}
          </tbody>
        </table>

        <div class="items-footer">
          <span class="items-footer-note">${escapeHtml(footerNote)}</span>
          <span class="items-footer-total">
            <span>Итого:</span>
            <strong class="tabular">${escapeHtml(footerTotalValue)}</strong>
          </span>
        </div>
      </section>
    </div>
  `;
}

function renderError(message, stateKey) {
  appEl.innerHTML = `
    <div class="card state-message">
      <p>${escapeHtml(message)}</p>
      <button type="button" class="btn btn-primary" id="retry-btn">Повторить</button>
    </div>
  `;
  const retryBtn = document.getElementById("retry-btn");
  if (retryBtn) {
    retryBtn.addEventListener("click", () => loadOrder(stateKey));
  }
}

async function loadOrder(stateKey) {
  try {
    const response = await fetch(`/api/order?state=${encodeURIComponent(stateKey)}`, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      if (response.status === 400 && stateKey !== "in_progress") {
        updateUrlState("in_progress");
        await loadOrder("in_progress");
        return;
      }
      throw new Error(`Ошибка сервера (${response.status})`);
    }

    const order = await response.json();
    updateUrlState(order.state);
    renderOrder(order);
  } catch (err) {
    renderError(err instanceof Error ? err.message : "Не удалось загрузить заявку", stateKey);
  }
}

demoButtonsEl.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-state]");
  if (!button) return;
  const stateKey = button.getAttribute("data-state");
  if (!stateKey || (currentOrder && currentOrder.state === stateKey)) return;
  currentFilter = "all";
  loadOrder(stateKey);
});

appEl.addEventListener("click", (event) => {
  const tab = event.target.closest("button[data-filter]");
  if (!tab || !currentOrder) return;
  const filter = tab.getAttribute("data-filter");
  if (!filter || filter === currentFilter) return;
  currentFilter = filter;
  renderOrder(currentOrder);
});

loadOrder(getInitialState());
