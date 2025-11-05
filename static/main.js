// static/main.js (полностью)
document.addEventListener("DOMContentLoaded", () => {
  let map;
  try {
    map = L.map("map").setView([43.238949, 76.889709], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(map);
  } catch (e) {
    console.error("Ошибка карты:", e);
    return;
  }

  let userMarker = null;
  let allCircles = [];
  // Chart.js chart instance
  let placesChart = null;
  // Flag to know if Chart.js loaded
  let chartJsLoaded = false;

  // Dynamically load Chart.js if needed
  function loadChartJsIfNeeded(callback) {
    if (chartJsLoaded) {
      callback();
      return;
    }
    const src = "https://cdn.jsdelivr.net/npm/chart.js@4.3.0/dist/chart.umd.min.js";
    const s = document.createElement("script");
    s.src = src;
    s.onload = () => {
      chartJsLoaded = true;
      callback();
    };
    s.onerror = () => {
      console.warn("Не удалось загрузить Chart.js — диаграмма не будет показана.");
      callback();
    };
    document.head.appendChild(s);
  }

  // Ensure chart container exists below places-box (create once)
  function ensureChartContainer() {
    let placesBox = document.getElementById("places-box");
    if (!placesBox) {
      console.warn("places-box не найден — диаграмма не создаётся.");
      return null;
    }
    // If chart container already exists, return it
    let existing = document.getElementById("chart-container");
    if (existing) return existing;

    // create container with canvas and animation wrapper
    const cont = document.createElement("div");
    cont.id = "chart-container";
    cont.style.marginTop = "12px";
    cont.style.padding = "8px";
    cont.style.background = "rgba(255,255,255,0.95)";
    cont.style.borderRadius = "8px";
    cont.style.boxShadow = "0 4px 12px rgba(0,0,0,0.08)";
    cont.style.transition = "transform 400ms ease, opacity 400ms ease";
    cont.style.opacity = "0";
    cont.style.transform = "translateY(8px)";

    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.style.marginBottom = "6px";
    title.style.color = "#111";
    title.textContent = "📊 Анализ по типам культурных объектов";
    cont.appendChild(title);

    const canvas = document.createElement("canvas");
    canvas.id = "placesChartCanvas";
    canvas.style.width = "100%";
    canvas.style.maxHeight = "260px";
    cont.appendChild(canvas);

    // small legend hint
    const hint = document.createElement("div");
    hint.style.fontSize = "12px";
    hint.style.marginTop = "6px";
    hint.style.color = "#333";
    hint.textContent = "Наведите на сектор для детализации. Анимация при появлении.";
    cont.appendChild(hint);

    placesBox.appendChild(cont);

    // trigger appear animation shortly
    requestAnimationFrame(() => {
      cont.style.opacity = "1";
      cont.style.transform = "translateY(0)";
    });

    return cont;
  }

  // Build data counts from data.places (object of arrays)
  function buildChartData(placesObj) {
    const counts = {};
    for (const [cat, items] of Object.entries(placesObj || {})) {
      counts[cat] = (counts[cat] || 0) + (Array.isArray(items) ? items.length : 0);
    }
    // Sort categories by count desc
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const labels = entries.map(e => e[0]);
    const values = entries.map(e => e[1]);
    return { labels, values };
  }

  // Create or update Chart.js doughnut
  function renderPlacesChart(placesObj) {
    loadChartJsIfNeeded(() => {
      if (!chartJsLoaded || typeof Chart === "undefined") {
        // can't show chart
        return;
      }

      const container = ensureChartContainer();
      if (!container) return;

      const { labels, values } = buildChartData(placesObj);
      // If no data -> show message and hide chart if exists
      if (!labels.length) {
        // remove canvas/chart if exists
        const c = document.getElementById("placesChartCanvas");
        if (c && placesChart) {
          try { placesChart.destroy(); } catch (e) {}
          placesChart = null;
        }
        container.style.opacity = "0";
        container.style.transform = "translateY(8px)";
        return;
      }

      const ctx = document.getElementById("placesChartCanvas").getContext("2d");

      // nice color palette (consistent and readable)
      const palette = [
        "#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd",
        "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf"
      ];
      const backgroundColors = labels.map((_, i) => palette[i % palette.length]);

      const data = {
        labels,
        datasets: [{
          data: values,
          backgroundColor: backgroundColors,
          hoverOffset: 12,      // hover "выдвиг" сектора
          borderColor: "#fff",
          borderWidth: 2
        }]
      };

      const config = {
        type: "doughnut",
        data,
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: {
            animateRotate: true,
            duration: 800,
            easing: "easeOutQuart"
          },
          plugins: {
            legend: {
              display: true,
              position: "bottom",
              labels: {
                boxWidth: 12,
                padding: 12,
                color: "#222",
                usePointStyle: true
              }
            },
            tooltip: {
              enabled: true,
              callbacks: {
                label: (ctx) => {
                  const label = ctx.label || "";
                  const value = ctx.parsed || 0;
                  const total = ctx.chart._metasets ? ctx.chart._metasets[0].total : ctx.dataset.data.reduce((s, n) => s + n, 0);
                  const percent = total ? Math.round((value / total) * 100) : 0;
                  return `${label}: ${value} (${percent}%)`;
                }
              }
            }
          },
          hover: {
            mode: "nearest",
            intersect: true
          }
        }
      };

      // If chart exists - update dataset nicely
      if (placesChart) {
        placesChart.data.labels = labels;
        placesChart.data.datasets[0].data = values;
        placesChart.data.datasets[0].backgroundColor = backgroundColors;
        placesChart.update();
      } else {
        placesChart = new Chart(ctx, config);
      }

      // Appear animation (soft scale)
      container.style.transition = "transform 500ms cubic-bezier(.2,.9,.3,1), opacity 500ms ease";
      container.style.opacity = "1";
      container.style.transform = "translateY(0)";
    });
  }

  // === Геолокация button ===
  function locateUser() {
    const btn = document.getElementById("locate-btn");
    btn.classList.add("active");
    if (!navigator.geolocation) {
      alert("Геолокация не поддерживается.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        map.setView([lat, lon], 14);
        if (userMarker) map.removeLayer(userMarker);
        userMarker = L.marker([lat, lon], { title: "Моё местоположение" })
          .addTo(map)
          .bindPopup("📍 Моё местоположение")
          .openPopup();
        btn.classList.remove("active");
      },
      (err) => {
        console.warn(err);
        alert("Не удалось определить местоположение.");
        btn.classList.remove("active");
      }
    );
  }

  // === Click handler ===
  map.on("click", async (e) => {
    const { lat, lng } = e.latlng;
    const addrEl = document.getElementById("address");
    const placesEl = document.getElementById("places");
    const aiEl = document.getElementById("ai");

    addrEl.textContent = "📍 Загрузка...";
    placesEl.innerHTML = "<p>🔍 Поиск объектов поблизости...</p>";
    aiEl.innerHTML = "";

    const circleMarker = L.circle([lat, lng], {
      color: "gray",
      fillColor: "#ccc",
      fillOpacity: 0.2,
      radius: 1000
    }).addTo(map);
    allCircles.push(circleMarker);

    try {
      const resp = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat, lon: lng }),
      });
      const data = await resp.json();

      addrEl.textContent = data.address || "❌ Адрес не найден";

      if (data.places && typeof data.places === "object") {
        const culturalCategories = [
          "музе", "театр", "галер", "центр", "библиот", "памят", "кино", "концерт", "парк"
        ];

        let html = "";
        for (const [cat, items] of Object.entries(data.places)) {
          const lowerCat = cat.toLowerCase();
          const isCultural = culturalCategories.some(c => lowerCat.includes(c));
          if (!isCultural) continue;

          if (items && items.length) {
            // details по умолчанию свернуты
            html += `<details><summary><b>${cat}</b> (${items.length})</summary><ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join("")}</ul></details>`;
          }
        }
        placesEl.innerHTML = html || "<p>Культурные объекты не найдены.</p>";
      }

      const totalPlaces = Object.values(data.places || {}).reduce((a, b) => a + b.length, 0);
      let color = "red";
      if (totalPlaces > 20) color = "green";
      else if (totalPlaces >= 5) color = "orange";

      circleMarker.setStyle({
        color: color,
        fillColor: color,
        fillOpacity: 0.3
      });

      circleMarker.bindPopup(
        `🎯 Культурная активность: <b style="color:${color}">${color === "green" ? "высокая" : color === "orange" ? "средняя" : "низкая"}</b><br>
         📊 Найдено объектов: ${totalPlaces}<br>
         📏 Радиус анализа: 1 км`
      ).openPopup();

      // save csv (as before)
      await fetch("/save_csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat,
          lon: lng,
          totalPlaces,
          level: color,
          address: data.address || "Неизвестно",
          timestamp: new Date().toISOString()
        })
      });

      // render chart from data.places
      renderPlacesChart(data.places || {});

      if (data.analysis) {
        const formatted = data.analysis
          .replace(/\*\*(.*?)\*\*/g, "<b>$1</b>")
          .replace(/(\d+\.)/g, "<br><b>$1</b>")
          .replace(/-\s/g, "– ")
          .replace(/\n/g, "<br>")
          .replace(/(Основные культурные тенденции|Предположительные интересы жителей|Какие культурные проекты стоит развивать|Какие события могут привлечь молодёжь|Краткий прогноз)/gi,
            "<hr><h4>$1</h4>");
        aiEl.innerHTML = `<div class="fade-in">${formatted}</div>`;
      }

    } catch (err) {
      console.error("Ошибка /api/analyze:", err);
      addrEl.textContent = "❌ Ошибка при загрузке данных.";
    }
  });

  // theme toggle
  const themeToggle = document.getElementById("theme-toggle");
  const saved = localStorage.getItem("theme");
  if (saved === "dark") {
    document.body.classList.add("dark");
    themeToggle.textContent = "☀️";
  }
  themeToggle.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    const dark = document.body.classList.contains("dark");
    themeToggle.textContent = dark ? "☀️" : "🌗";
    localStorage.setItem("theme", dark ? "dark" : "light");
  });

  document.getElementById("locate-btn").addEventListener("click", locateUser);

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])
    );
  }

  // legend
  const legend = L.control({ position: "bottomright" });
  legend.onAdd = function () {
    const div = L.DomUtil.create("div", "legend");
    div.innerHTML = `
      <div style="
        background:white;
        padding:8px 10px;
        border-radius:8px;
        font-size:14px;
        line-height:1.4;
        box-shadow:0 0 5px rgba(0,0,0,0.3);
        font-weight:bold;
        color:black;
        z-index:1000;
        position: relative;
      ">
        <div style="font-size:15px; text-align:center; margin-bottom:3px; color:black; font-weight:bold;">
          🎭 <b>Культурная активность</b>
        </div>
        <div style="color:black;">
          🟢 высокая<br>
          🟠 средняя<br>
          🔴 низкая<br>
          <hr style="margin:4px 0;">
        </div>
      </div>
    `;
    return div;
  };
  legend.addTo(map);

  // === 🔽 Добавляем скрытный скроллбар ===
  const style = document.createElement("style");
  style.textContent = `
    ::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    ::-webkit-scrollbar-thumb {
      background: rgba(100, 100, 100, 0.25);
      border-radius: 4px;
    }
    ::-webkit-scrollbar-thumb:hover {
      background: rgba(100, 100, 100, 0.4);
    }
    ::-webkit-scrollbar-track {
      background: transparent;
    }
  `;
  document.head.appendChild(style);

    // === 🔁 Добавляем повторное отображение данных при клике на круг ===
  map.on("layeradd", function (e) {
    if (e.layer instanceof L.Circle && !e.layer._customClickBound) {
      e.layer._customClickBound = true;
      e.layer.on("click", async function () {
        const circle = this;
        const { lat, lng } = circle.getLatLng();

        const addrEl = document.getElementById("address");
        const placesEl = document.getElementById("places");
        const aiEl = document.getElementById("ai");

        addrEl.textContent = "📍 Загрузка данных...";
        placesEl.innerHTML = "<p>🔍 Обновляем информацию...</p>";
        aiEl.innerHTML = "";

        try {
          const resp = await fetch("/api/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lat, lon: lng }),
          });
          const data = await resp.json();

          addrEl.textContent = data.address || "❌ Адрес не найден";

          if (data.places && typeof data.places === "object") {
            let html = "";
            for (const [cat, items] of Object.entries(data.places)) {
              if (items && items.length) {
                html += `<details><summary><b>${cat}</b> (${items.length})</summary><ul>${items.map(i => `<li>${escapeHtml(i)}</li>`).join("")}</ul></details>`;
              }
            }
            placesEl.innerHTML = html || "<p>Культурные объекты не найдены.</p>";
          }

          // обновить график
          renderPlacesChart(data.places || {});

          if (data.analysis) {
            const formatted = data.analysis
              .replace(/\*\*(.*?)\*\*/g, "<b>$1</b>")
              .replace(/(\d+\.)/g, "<br><b>$1</b>")
              .replace(/-\s/g, "– ")
              .replace(/\n/g, "<br>");
            aiEl.innerHTML = `<div class="fade-in">${formatted}</div>`;
          }

          circle.openPopup();
        } catch (err) {
          console.error("Ошибка при повторном анализе круга:", err);
          addrEl.textContent = "❌ Ошибка при обновлении данных.";
        }
      });
    }
  });

});
