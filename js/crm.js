(() => {
  "use strict";

  const STORAGE_KEY = "bighouse.crm.v1";
  const state = loadState();
  let activeView = "dashboard";
  let agendaDate = new Date();
  let toastTimer;
  let pendingDelete = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [
    ...root.querySelectorAll(selector),
  ];
  const isoDate = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };
  const todayISO = () => isoDate(new Date());
  const parseDate = (value) => {
    if (!value) return null;
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day);
  };
  const dateLabel = (value, options = { day: "2-digit", month: "short" }) => {
    const date = parseDate(value);
    return date ? new Intl.DateTimeFormat("pt-BR", options).format(date) : "—";
  };
  const money = (value) =>
    new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(Number(value) || 0);
  const escapeHTML = (value = "") =>
    String(value).replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const initials = (name = "?") =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase() || "?";
  const uid = () =>
    globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return {
        clients: Array.isArray(saved?.clients) ? saved.clients : [],
        staff: Array.isArray(saved?.staff) ? saved.staff : [],
        appointments: Array.isArray(saved?.appointments)
          ? saved.appointments
          : [],
        attendance: Array.isArray(saved?.attendance) ? saved.attendance : [],
        payments: Array.isArray(saved?.payments) ? saved.payments : [],
      };
    } catch {
      return {
        clients: [],
        staff: [],
        appointments: [],
        attendance: [],
        payments: [],
      };
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      showToast(
        "Não foi possível salvar. Verifique o espaço disponível no navegador.",
      );
      return false;
    }
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
  }

  function setView(view) {
    if (!$("#view-" + view)) return;
    activeView = view;
    $$(".view").forEach((section) =>
      section.classList.toggle("active", section.id === `view-${view}`),
    );
    $$(".nav-link").forEach((button) =>
      button.classList.toggle("active", button.dataset.view === view),
    );
    const current =
      $(".nav-link.active")
        ?.textContent.trim()
        .replace(/\s+\d+$/, "") || "Visão geral";
    $("#crumbCurrent").textContent = current;
    $("#sidebar").classList.remove("open");
    if (view === "agenda") renderAgenda();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function paymentStatus(client) {
    if (!client.dueDate) return "due";
    const due = parseDate(client.dueDate);
    const today = parseDate(todayISO());
    const days = Math.round((due - today) / 86400000);
    if (days < 0) return "overdue";
    if (days <= 7) return "due";
    return "paid";
  }

  function statusMarkup(status) {
    const labels = {
      paid: "Em dia",
      due: "Vencendo",
      overdue: "Pendente",
      present: "Presença",
      absence: "Falta",
    };
    return `<span class="status-pill status-${status}">${labels[status] || escapeHTML(status)}</span>`;
  }

  function clientById(id) {
    return state.clients.find((client) => client.id === id);
  }
  function weekStart(date = new Date()) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return start;
  }
  function paidInRange(start, end) {
    const startKey = isoDate(start);
    const endKey = isoDate(end);
    return state.payments.filter(
      (payment) => payment.date >= startKey && payment.date <= endKey,
    );
  }
  function sumPayments(payments) {
    return payments.reduce(
      (sum, payment) => sum + Number(payment.amount || 0),
      0,
    );
  }

  function renderDashboard() {
    const today = new Date();
    const todayKey = todayISO();
    const week = weekStart(today);
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const dayPayments = paidInRange(today, today);
    const weekPayments = paidInRange(week, today);
    const monthPayments = paidInRange(monthStart, today);
    const counts = { paid: 0, due: 0, overdue: 0 };
    state.clients.forEach((client) => counts[paymentStatus(client)]++);
    $("#revenueToday").textContent = money(sumPayments(dayPayments));
    $("#revenueTodayMeta").textContent =
      `${dayPayments.length} ${dayPayments.length === 1 ? "pagamento confirmado" : "pagamentos confirmados"}`;
    $("#revenueWeek").textContent = money(sumPayments(weekPayments));
    $("#revenueWeekMeta").textContent =
      `${weekPayments.length} recebimentos desde segunda-feira`;
    $("#revenueMonth").textContent = money(sumPayments(monthPayments));
    $("#revenueMonthMeta").textContent =
      `${monthPayments.length} ${monthPayments.length === 1 ? "pagamento registrado" : "pagamentos registrados"}`;
    $("#activeClients").textContent = state.clients.length;
    $("#clientHealth").textContent = state.clients.length
      ? `${counts.paid} em dia · ${counts.overdue} pendentes`
      : "Cadastre seu primeiro cliente";
    $("#statusTotal").textContent = state.clients.length;
    $("#paidCount").textContent = counts.paid;
    $("#dueCount").textContent = counts.due;
    $("#overdueCount").textContent = counts.overdue;
    $("#clientNavCount").textContent = state.clients.length;

    const total = state.clients.length || 1;
    const paidDeg = (counts.paid / total) * 360;
    const dueDeg = (counts.due / total) * 360;
    $("#statusDonut").style.background =
      `conic-gradient(var(--green) 0deg ${paidDeg}deg, #f4c34c ${paidDeg}deg ${paidDeg + dueDeg}deg, var(--red) ${paidDeg + dueDeg}deg 360deg)`;

    const recent = [...state.clients]
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, 5);
    $("#recentClients").innerHTML = recent
      .map(
        (client) => `
      <tr><td>${personCell(client.name, client.phone)}</td><td>${escapeHTML(client.plan)}</td><td>${dateLabel(client.dueDate)}</td><td>${statusMarkup(paymentStatus(client))}</td><td><button class="icon-button" data-action="edit-client" data-id="${client.id}" aria-label="Editar ${escapeHTML(client.name)}">⋯</button></td></tr>
    `,
      )
      .join("");
    $("#recentEmpty").hidden = recent.length > 0;
    renderTodayAgenda();
    renderRevenueChart();
  }

  function renderRevenueChart() {
    const days = Number($("#revenuePeriod").value || 7);
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - days + 1);
    const payments = paidInRange(start, end);
    const bins = [];
    const binCount = days === 7 ? 7 : 10;
    for (let index = 0; index < binCount; index++) {
      const from = new Date(start);
      const to = new Date(start);
      from.setDate(start.getDate() + Math.floor((index * days) / binCount));
      to.setDate(
        start.getDate() + Math.floor(((index + 1) * days) / binCount) - 1,
      );
      bins.push({ from, to, amount: 0 });
    }
    payments.forEach((payment) => {
      const paymentDate = parseDate(payment.date);
      const index = bins.findIndex(
        (bin) => paymentDate >= bin.from && paymentDate <= bin.to,
      );
      if (index >= 0) bins[index].amount += Number(payment.amount || 0);
    });
    const maximum = Math.max(1, ...bins.map((bin) => bin.amount));
    $("#chartTotal").textContent = money(sumPayments(payments));
    $("#revenueChart").innerHTML = bins
      .map((bin) => {
        const height = bin.amount
          ? Math.max(5, (bin.amount / maximum) * 100)
          : 2;
        const label =
          days === 7
            ? new Intl.DateTimeFormat("pt-BR", { weekday: "short" })
                .format(bin.from)
                .replace(".", "")
            : `${String(bin.from.getDate()).padStart(2, "0")}/${String(bin.from.getMonth() + 1).padStart(2, "0")}`;
        return `<div class="bar-column" title="${escapeHTML(dateLabel(isoDate(bin.from), { day: "2-digit", month: "long" }))}: ${money(bin.amount)}"><div class="bar-track"><div class="bar-fill" style="height:${height}%"></div></div><span class="bar-label">${label}</span></div>`;
      })
      .join("");
  }

  function personCell(name, detail) {
    return `<div class="person-cell"><span class="person-avatar">${escapeHTML(initials(name))}</span><div><strong>${escapeHTML(name)}</strong><small>${escapeHTML(detail || "")}</small></div></div>`;
  }

  function renderTodayAgenda() {
    const items = state.appointments
      .filter((item) => item.date === todayISO())
      .sort((a, b) => a.time.localeCompare(b.time))
      .slice(0, 4);
    $("#todayAgenda").innerHTML = items
      .map(
        (item) => `
      <div class="agenda-mini-item"><span class="time">${escapeHTML(item.time)}</span><div class="agenda-mini-copy"><strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.person || (item.kind === "team" ? "Equipe" : "Cliente"))}</small></div></div>
    `,
      )
      .join("");
    $("#agendaEmpty").hidden = items.length > 0;
  }

  function renderClients() {
    const query = $("#clientSearch").value.trim().toLocaleLowerCase("pt-BR");
    const filter = $("#clientFilter").value;
    const clients = [...state.clients]
      .filter((client) => {
        const text =
          `${client.name} ${client.phone} ${client.email} ${client.plan}`.toLocaleLowerCase(
            "pt-BR",
          );
        return (
          (!query || text.includes(query)) &&
          (filter === "all" || paymentStatus(client) === filter)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    $("#clientsTable").innerHTML = clients
      .map(
        (client) => `
      <tr><td>${personCell(client.name, client.email)}</td><td>${escapeHTML(client.phone || "—")}</td><td>${escapeHTML(client.plan)}</td><td>${money(client.amount)}</td><td>${dateLabel(client.dueDate, { day: "2-digit", month: "short", year: "numeric" })}</td><td>${statusMarkup(paymentStatus(client))}</td><td><div class="row-actions"><button class="icon-button" data-action="pay-client" data-id="${client.id}" title="Registrar pagamento" aria-label="Registrar pagamento de ${escapeHTML(client.name)}">＄</button><button class="icon-button" data-action="edit-client" data-id="${client.id}" title="Editar cliente" aria-label="Editar ${escapeHTML(client.name)}">✎</button><button class="icon-button delete" data-action="delete-client" data-id="${client.id}" title="Excluir cliente" aria-label="Excluir ${escapeHTML(client.name)}">×</button></div></td></tr>
    `,
      )
      .join("");
    $("#clientsEmpty").hidden = clients.length > 0;
    $("#clientResultCount").textContent =
      `${clients.length} ${clients.length === 1 ? "cliente" : "clientes"}`;
    fillClientSelects();
  }

  function fillClientSelects() {
    const options = state.clients
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map(
        (client) =>
          `<option value="${client.id}">${escapeHTML(client.name)}</option>`,
      )
      .join("");
    ["#attendanceClient", "#paymentClient"].forEach((selector) => {
      const select = $(selector);
      const previous = select.value;
      select.innerHTML =
        options || '<option value="">Cadastre um cliente primeiro</option>';
      if (previous && state.clients.some((client) => client.id === previous))
        select.value = previous;
      select.disabled = state.clients.length === 0;
    });
  }

  function renderAgenda() {
    const selected = isoDate(agendaDate);
    $("#agendaDateLabel").textContent = new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(agendaDate);
    const events = state.appointments
      .filter((item) => item.date === selected)
      .sort((a, b) => a.time.localeCompare(b.time));
    const hours = Array.from(
      { length: 17 },
      (_, index) => `${String(index + 6).padStart(2, "0")}:00`,
    );
    $("#agendaTimeline").innerHTML = hours
      .map((hour) => {
        const inHour = events.filter(
          (event) => event.time.slice(0, 2) === hour.slice(0, 2),
        );
        return `<div class="agenda-row"><span class="agenda-hour">${hour}</span><div class="agenda-slot">${inHour
          .map(
            (event) => `
        <div class="agenda-event ${event.kind === "team" ? "team-event" : ""}"><div class="agenda-event-copy"><strong>${escapeHTML(event.title)} · ${escapeHTML(event.time)}</strong><small>${escapeHTML(event.person || (event.kind === "team" ? "Equipe" : "Cliente"))}${event.notes ? ` · ${escapeHTML(event.notes)}` : ""}</small></div><button class="event-delete" data-action="delete-appointment" data-id="${event.id}" aria-label="Excluir compromisso">×</button></div>
      `,
          )
          .join("")}</div></div>`;
      })
      .join("");
    $("#agendaViewEmpty").hidden = events.length > 0;
  }

  function renderTeam() {
    const employees = state.staff.filter(
      (person) => person.role === "Funcionário",
    ).length;
    $("#staffTotal").textContent = state.staff.length;
    $("#employeeTotal").textContent = employees;
    $("#providerTotal").textContent = state.staff.length - employees;
    $("#staffGrid").innerHTML = state.staff
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .map(
        (person) => `
      <article class="staff-card"><div class="staff-card-top"><div class="staff-info"><span class="person-avatar">${escapeHTML(initials(person.name))}</span><div><h3>${escapeHTML(person.name)}</h3><p>${escapeHTML(person.job)}</p></div></div><span class="role-label">${escapeHTML(person.role)}</span></div><div class="staff-contact">${person.phone ? `<span>☎ &nbsp;${escapeHTML(person.phone)}</span>` : ""}${person.email ? `<span>✉ &nbsp;${escapeHTML(person.email)}</span>` : ""}${person.notes ? `<span>✦ &nbsp;${escapeHTML(person.notes)}</span>` : ""}</div><div class="staff-card-actions"><button class="icon-button" data-action="edit-staff" data-id="${person.id}" aria-label="Editar ${escapeHTML(person.name)}">&#9998;</button><button class="icon-button delete" data-action="delete-staff" data-id="${person.id}" aria-label="Excluir ${escapeHTML(person.name)}">×</button></div></article>
    `,
      )
      .join("");
    $("#staffEmpty").hidden = state.staff.length > 0;
  }

  function renderAttendance() {
    const month = todayISO().slice(0, 7);
    const monthRecords = state.attendance.filter((record) =>
      record.date.startsWith(month),
    );
    const todayRecords = state.attendance.filter(
      (record) => record.date === todayISO(),
    );
    $("#attendanceToday").textContent = todayRecords.length;
    $("#absenceMonth").textContent = monthRecords.filter(
      (record) => record.type === "absence",
    ).length;
    $("#presenceMonth").textContent = monthRecords.filter(
      (record) => record.type === "present",
    ).length;
    const query = $("#attendanceSearch")
      .value.trim()
      .toLocaleLowerCase("pt-BR");
    const filter = $("#attendanceFilter").value;
    const records = [...state.attendance]
      .filter((record) => {
        const client = clientById(record.clientId);
        const text =
          `${client?.name || "Cliente removido"} ${record.note || ""}`.toLocaleLowerCase(
            "pt-BR",
          );
        return (
          (!query || text.includes(query)) &&
          (filter === "all" || record.type === filter)
        );
      })
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          (b.createdAt || "").localeCompare(a.createdAt || ""),
      );
    $("#attendanceTable").innerHTML = records
      .map((record) => {
        const name = clientById(record.clientId)?.name || "Cliente removido";
        return `<tr><td>${personCell(name, "")}</td><td>${dateLabel(record.date, { day: "2-digit", month: "short", year: "numeric" })}</td><td>${statusMarkup(record.type)}</td><td>${escapeHTML(record.note || "—")}</td><td>${new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(record.createdAt || Date.now()))}</td><td><button class="icon-button delete" data-action="delete-attendance" data-id="${record.id}" aria-label="Excluir registro">×</button></td></tr>`;
      })
      .join("");
    $("#attendanceEmpty").hidden = records.length > 0;
  }

  function renderPayments() {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const week = weekStart(now);
    const todayPayments = paidInRange(now, now);
    const weekPayments = paidInRange(week, now);
    const monthPayments = paidInRange(monthStart, now);
    const overdue = state.clients.filter(
      (client) => paymentStatus(client) === "overdue",
    );
    $("#financeToday").textContent = money(sumPayments(todayPayments));
    $("#financeWeek").textContent = money(sumPayments(weekPayments));
    $("#financeMonth").textContent = money(sumPayments(monthPayments));
    $("#financeMonthCount").textContent =
      `${monthPayments.length} ${monthPayments.length === 1 ? "pagamento" : "pagamentos"}`;
    $("#openBalance").textContent = money(
      overdue.reduce((sum, client) => sum + Number(client.amount || 0), 0),
    );
    $("#openBalanceMeta").textContent =
      `${overdue.length} ${overdue.length === 1 ? "plano pendente" : "planos pendentes"}`;
    $("#pendingBadge").textContent = overdue.length;
    $("#pendingList").innerHTML = overdue
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .map(
        (client) => `
      <div class="pending-item"><div><strong>${escapeHTML(client.name)}</strong><small>Venceu em ${dateLabel(client.dueDate, { day: "2-digit", month: "short", year: "numeric" })}</small></div><span class="pending-amount">${money(client.amount)}</span></div>
    `,
      )
      .join("");
    $("#pendingEmpty").hidden = overdue.length > 0;
    const period = $("#paymentPeriod").value;
    const payments = [...state.payments]
      .filter(
        (payment) =>
          period === "all" ||
          (period === "month"
            ? payment.date >= isoDate(monthStart)
            : payment.date >= isoDate(week)),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
    $("#paymentsTable").innerHTML = payments
      .map((payment) => {
        const client = clientById(payment.clientId);
        return `<tr><td>${personCell(client?.name || "Cliente removido", payment.reference || "Mensalidade")}</td><td>${dateLabel(payment.date, { day: "2-digit", month: "short", year: "numeric" })}</td><td>${escapeHTML(payment.method || "—")}</td><td><strong>${money(payment.amount)}</strong></td></tr>`;
      })
      .join("");
    $("#paymentsEmpty").hidden = payments.length > 0;
  }

  function renderAll() {
    renderDashboard();
    renderClients();
    renderAgenda();
    renderTeam();
    renderAttendance();
    renderPayments();
  }

  function openDialog(id, record = null) {
    const dialog = $("#" + id);
    const form = $("form", dialog);
    form.reset();
    form.dataset.editId = record?.id || "";
    if (record) {
      Object.entries(record).forEach(([key, value]) => {
        if (form.elements[key]) form.elements[key].value = value ?? "";
      });
    }
    if (id === "clientModal") {
      $(".modal-heading h2", dialog).textContent = record
        ? "Editar cliente"
        : "Novo cliente";
      $("button[type=submit]", form).textContent = record
        ? "Salvar alterações"
        : "Salvar cliente";
      if (!record)
        form.elements.dueDate.value = isoDate(
          new Date(new Date().setDate(new Date().getDate() + 30)),
        );
    }
    if (id === "staffModal") {
      $(".modal-heading h2", dialog).textContent = record
        ? "Editar cadastro"
        : "Adicionar pessoa";
      $("button[type=submit]", form).textContent = record
        ? "Salvar alterações"
        : "Salvar cadastro";
    }
    if (id === "appointmentModal" && !record) {
      form.elements.date.value = isoDate(agendaDate);
      form.elements.time.value = "09:00";
    }
    if (id === "attendanceModal" && !record)
      form.elements.date.value = todayISO();
    if (id === "paymentModal") {
      fillClientSelects();
      if (!state.clients.length) {
        showToast("Cadastre um cliente antes de registrar um pagamento.");
        return;
      }
      if (record?.id) form.elements.clientId.value = record.id;
      const selected = clientById(form.elements.clientId.value);
      if (selected) form.elements.amount.value = selected.amount || "";
      form.elements.date.value = todayISO();
    }
    if (id === "attendanceModal") {
      fillClientSelects();
      if (!state.clients.length) {
        showToast("Cadastre um cliente antes de registrar a frequência.");
        return;
      }
    }
    if (id === "clientModal" && record) {
      form.elements.name.value = record.name || "";
      form.elements.phone.value = record.phone || "";
      form.elements.email.value = record.email || "";
      form.elements.plan.value = record.plan || "Mensal";
      form.elements.amount.value = record.amount || "";
      form.elements.dueDate.value = record.dueDate || "";
      form.elements.notes.value = record.notes || "";
    }
    dialog.showModal();
  }

  function closeDialog(form) {
    form.closest("dialog")?.close();
    form.reset();
    delete form.dataset.editId;
  }

  function handleClientSubmit(form) {
    const data = Object.fromEntries(new FormData(form));
    const existing = state.clients.find(
      (client) => client.id === form.dataset.editId,
    );
    if (existing)
      Object.assign(existing, data, { amount: Number(data.amount) || 0 });
    else
      state.clients.push({
        id: uid(),
        ...data,
        amount: Number(data.amount) || 0,
        createdAt: new Date().toISOString(),
      });
    if (!persist()) return;
    closeDialog(form);
    renderAll();
    showToast(
      existing
        ? "Cadastro do cliente atualizado."
        : "Cliente cadastrado com sucesso.",
    );
  }

  function handleStaffSubmit(form) {
    const data = Object.fromEntries(new FormData(form));
    const existing = state.staff.find(
      (person) => person.id === form.dataset.editId,
    );
    if (existing) Object.assign(existing, data);
    else
      state.staff.push({
        id: uid(),
        ...data,
        createdAt: new Date().toISOString(),
      });
    if (!persist()) return;
    closeDialog(form);
    renderTeam();
    showToast(
      existing
        ? "Cadastro da equipe atualizado."
        : "Pessoa adicionada à equipe.",
    );
  }

  function handleAppointmentSubmit(form) {
    const data = Object.fromEntries(new FormData(form));
    state.appointments.push({
      id: uid(),
      ...data,
      createdAt: new Date().toISOString(),
    });
    if (!persist()) return;
    closeDialog(form);
    renderAll();
    showToast("Compromisso adicionado à agenda.");
  }

  function handleAttendanceSubmit(form) {
    const data = Object.fromEntries(new FormData(form));
    state.attendance.push({
      id: uid(),
      ...data,
      createdAt: new Date().toISOString(),
    });
    if (!persist()) return;
    closeDialog(form);
    renderAll();
    showToast(
      data.type === "absence" ? "Falta registrada." : "Presença registrada.",
    );
  }

  function addPlanDuration(date, plan) {
    const duration =
      plan === "Anual"
        ? 12
        : plan === "Semestral"
          ? 6
          : plan === "Trimestral"
            ? 3
            : 1;
    const next = new Date(
      date.getFullYear(),
      date.getMonth() + duration,
      date.getDate(),
    );
    if (next.getDate() !== date.getDate()) next.setDate(0);
    return next;
  }

  function handlePaymentSubmit(form) {
    const data = Object.fromEntries(new FormData(form));
    const client = clientById(data.clientId);
    if (!client) {
      showToast("Selecione um cliente válido.");
      return;
    }
    const amount = Number(data.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast("Informe um valor válido para o pagamento.");
      return;
    }
    state.payments.push({
      id: uid(),
      ...data,
      amount,
      createdAt: new Date().toISOString(),
    });
    const today = parseDate(data.date) || parseDate(todayISO());
    const currentDue = parseDate(client.dueDate);
    const startingDate = currentDue && currentDue > today ? currentDue : today;
    client.dueDate = isoDate(addPlanDuration(startingDate, client.plan));
    if (!persist()) return;
    closeDialog(form);
    renderAll();
    showToast(`Pagamento de ${money(amount)} registrado para ${client.name}.`);
  }

  function askDelete(type, id) {
    pendingDelete = { type, id };
    const labels = {
      client: "cliente",
      staff: "pessoa da equipe",
      appointment: "compromisso",
      attendance: "registro de frequência",
    };
    $("#confirmMessage").textContent =
      `Deseja excluir este ${labels[type] || "registro"}? Esta ação não pode ser desfeita.`;
    $("#confirmDialog").showModal();
  }

  function deleteRecord(type, id) {
    const collections = {
      client: "clients",
      staff: "staff",
      appointment: "appointments",
      attendance: "attendance",
    };
    const collection = state[collections[type]];
    if (!collection) return;
    const index = collection.findIndex((record) => record.id === id);
    if (index < 0) return;
    const deleted = collection.splice(index, 1)[0];
    if (type === "client") {
      state.attendance = state.attendance.filter(
        (record) => record.clientId !== id,
      );
      state.payments = state.payments.filter(
        (record) => record.clientId !== id,
      );
    }
    if (!persist()) {
      collection.splice(index, 0, deleted);
      return;
    }
    renderAll();
    showToast("Registro excluído.");
  }

  function runGlobalSearch() {
    const query = $("#globalSearch").value.trim();
    if (!query) return;
    const match = state.clients.find((client) =>
      `${client.name} ${client.phone} ${client.email}`
        .toLocaleLowerCase("pt-BR")
        .includes(query.toLocaleLowerCase("pt-BR")),
    );
    if (match) {
      setView("clients");
      $("#clientSearch").value = query;
      renderClients();
      return;
    }
    const staffMatch = state.staff.some((person) =>
      `${person.name} ${person.job} ${person.email}`
        .toLocaleLowerCase("pt-BR")
        .includes(query.toLocaleLowerCase("pt-BR")),
    );
    if (staffMatch) {
      setView("team");
      showToast("Pessoa encontrada na equipe.");
    } else showToast("Nenhum cliente ou funcionário encontrado.");
  }

  function bindEvents() {
    $$(".nav-link").forEach((button) =>
      button.addEventListener("click", () => setView(button.dataset.view)),
    );
    $$("[data-view]")
      .filter((node) => !node.classList.contains("nav-link"))
      .forEach((button) =>
        button.addEventListener("click", () => setView(button.dataset.view)),
      );
    $$('[data-open="clientModal"]').forEach((button) =>
      button.addEventListener("click", () => openDialog("clientModal")),
    );
    $$('[data-open="staffModal"]').forEach((button) =>
      button.addEventListener("click", () => openDialog("staffModal")),
    );
    $$('[data-open="appointmentModal"]').forEach((button) =>
      button.addEventListener("click", () => openDialog("appointmentModal")),
    );
    $$('[data-open="attendanceModal"]').forEach((button) =>
      button.addEventListener("click", () => openDialog("attendanceModal")),
    );
    $$('[data-open="paymentModal"]').forEach((button) =>
      button.addEventListener("click", () => openDialog("paymentModal")),
    );
    $("#mobileMenu").addEventListener("click", () =>
      $("#sidebar").classList.toggle("open"),
    );
    $("#revenuePeriod").addEventListener("change", renderRevenueChart);
    $("#clientSearch").addEventListener("input", renderClients);
    $("#clientFilter").addEventListener("change", renderClients);
    $("#attendanceSearch").addEventListener("input", renderAttendance);
    $("#attendanceFilter").addEventListener("change", renderAttendance);
    $("#paymentPeriod").addEventListener("change", renderPayments);
    $("#agendaPrev").addEventListener("click", () => {
      agendaDate.setDate(agendaDate.getDate() - 1);
      renderAgenda();
    });
    $("#agendaNext").addEventListener("click", () => {
      agendaDate.setDate(agendaDate.getDate() + 1);
      renderAgenda();
    });
    $("#agendaToday").addEventListener("click", () => {
      agendaDate = new Date();
      renderAgenda();
    });
    $("#globalSearch").addEventListener("keydown", (event) => {
      if (event.key === "Enter") runGlobalSearch();
    });
    $("#globalSearch").addEventListener("focus", () =>
      $("#globalSearch").closest(".search-box").classList.add("focused"),
    );
    document.addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        $("#globalSearch").focus();
      }
      if (event.key === "Escape") $("#sidebar").classList.remove("open");
    });

    $("#clientForm").addEventListener("submit", (event) => {
      event.preventDefault();
      handleClientSubmit(event.currentTarget);
    });
    $("#staffForm").addEventListener("submit", (event) => {
      event.preventDefault();
      handleStaffSubmit(event.currentTarget);
    });
    $("#appointmentForm").addEventListener("submit", (event) => {
      event.preventDefault();
      handleAppointmentSubmit(event.currentTarget);
    });
    $("#attendanceForm").addEventListener("submit", (event) => {
      event.preventDefault();
      handleAttendanceSubmit(event.currentTarget);
    });
    $("#paymentForm").addEventListener("submit", (event) => {
      event.preventDefault();
      handlePaymentSubmit(event.currentTarget);
    });
    $("#confirmDialog").addEventListener("close", () => {
      if ($("#confirmDialog").returnValue === "confirm" && pendingDelete)
        deleteRecord(pendingDelete.type, pendingDelete.id);
      pendingDelete = null;
    });
    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const { action, id } = button.dataset;
      if (action === "edit-client") openDialog("clientModal", clientById(id));
      if (action === "edit-staff")
        openDialog(
          "staffModal",
          state.staff.find((person) => person.id === id),
        );
      if (action === "pay-client") openDialog("paymentModal", { id });
      if (action === "delete-client") askDelete("client", id);
      if (action === "delete-staff") askDelete("staff", id);
      if (action === "delete-appointment") askDelete("appointment", id);
      if (action === "delete-attendance") askDelete("attendance", id);
    });
  }

  function initialize() {
    const today = new Date();
    $("#todayChip").textContent = new Intl.DateTimeFormat("pt-BR", {
      weekday: "short",
      day: "2-digit",
      month: "short",
    })
      .format(today)
      .replaceAll(".", "");
    $("#footerYear").textContent = today.getFullYear();
    bindEvents();
    renderAll();
  }

  initialize();
})();
