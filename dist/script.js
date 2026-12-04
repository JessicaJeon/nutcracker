/* 통인익스프레스 보관이사 안내 페이지 — 움직임과 작은 기능 */
(function () {
  var root = document.documentElement;
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 0) 흐릿하게 내려오는 글자 (BlurText 효과를 일반 자바스크립트로 옮긴 것)
  //    data-blur 가 붙은 글자를 단어마다 나눠서, 앞 단어부터 차례로 내려오며 또렷해지게 해요.
  //    화면 읽기 프로그램에는 원래 문장이 한 번에 읽히도록 숨은 원문을 따로 둬요.
  document.querySelectorAll("[data-blur]").forEach(function (el) {
    var start = parseFloat(el.getAttribute("data-blur-start")) || 0;
    var stagger = parseFloat(el.getAttribute("data-blur-stagger"));
    if (isNaN(stagger)) stagger = 0.2;
    var distance = el.getAttribute("data-blur-distance");
    var count = 0;

    function wrap(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) { // 글자
          var parts = child.textContent.split(/(\s+)/);
          var frag = document.createDocumentFragment();
          parts.forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            var w = document.createElement("span");
            w.className = "blur-word";
            w.textContent = part;
            w.style.setProperty("--delay", (start + count * stagger).toFixed(2) + "s");
            if (distance) w.style.setProperty("--bd", distance + "px");
            count++;
            frag.appendChild(w);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1 && child.tagName !== "BR") {
          wrap(child); // <em>, <span> 안의 글자도 단어로 나눠요 (강조 색은 그대로)
        }
      });
    }

    var original = el.textContent.replace(/\s+/g, " ").trim();
    var visual = document.createElement("span");
    visual.setAttribute("aria-hidden", "true");
    while (el.firstChild) visual.appendChild(el.firstChild);
    wrap(visual);
    var sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = original;
    el.appendChild(sr);
    el.appendChild(visual);
    el.classList.add("blur-ready");
  });

  // 1) 첫 화면 등장 (카드 → 버튼 차례로)
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { root.classList.add("is-ready"); });
  });

  // 1-1) 휴대폰·태블릿 메뉴 열고 닫기
  var menuBtn = document.getElementById("menuToggle");
  var menu = document.getElementById("mobileMenu");
  var headerEl = document.getElementById("siteHeader");
  function setMenu(open) {
    if (!menuBtn || !menu) return;
    menu.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
    headerEl.classList.toggle("menu-open", open);
  }
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () { setMenu(menu.hidden); });
    menu.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false); }); // 메뉴를 고르면 닫기
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { setMenu(false); menuBtn.focus(); } });
    document.addEventListener("click", function (e) { if (!menu.hidden && !headerEl.contains(e.target)) setMenu(false); }); // 바깥을 누르면 닫기
    window.addEventListener("resize", function () { if (window.innerWidth > 1100) setMenu(false); });
  }

  // 1-2) 문의 전 체크리스트: 체크 표시를 이 브라우저에 저장해서 다시 열어도 남아 있게
  document.querySelectorAll(".prep-list input[data-check]").forEach(function (box) {
    var key = "tongin-check-" + box.getAttribute("data-check");
    try { box.checked = localStorage.getItem(key) === "1"; } catch (err) {}
    box.addEventListener("change", function () {
      try { localStorage.setItem(key, box.checked ? "1" : "0"); } catch (err) {}
    });
  });

  // 2) 스크롤하면 상단 메뉴에 흐린 유리 배경
  var header = document.getElementById("siteHeader");
  function onScroll() {
    if (!header) return;
    header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  // 3) 스크롤 등장: 같은 묶음의 카드는 0.08초 간격으로
  var items = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
  var groups = new Map();
  items.forEach(function (el) {
    var parent = el.parentElement;
    var list = groups.get(parent) || [];
    list.push(el);
    groups.set(parent, list);
  });
  groups.forEach(function (list) {
    list.forEach(function (el, i) { el.style.setProperty("--d", (i * 0.08).toFixed(2) + "s"); });
  });

  function showAll() { items.forEach(function (el) { el.classList.add("is-in"); }); }

  if (reduceMotion || !("IntersectionObserver" in window)) {
    showAll();
  } else {
    root.classList.add("js-reveal"); // 스크립트가 있을 때만 숨겼다가 보여줘요
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -5% 0px", threshold: 0 });
    items.forEach(function (el) { io.observe(el); });

    // 안전장치: 화면 안에 있는데도 안 나타난 요소가 있으면 바로 보여주기
    function sweep() {
      var vh = window.innerHeight;
      items.forEach(function (el) {
        if (el.classList.contains("is-in")) return;
        var r = el.getBoundingClientRect();
        if (r.top < vh && r.bottom > 0) el.classList.add("is-in");
      });
    }
    window.addEventListener("load", function () { setTimeout(sweep, 600); });
    window.addEventListener("scroll", function () { requestAnimationFrame(sweep); }, { passive: true });
  }

  // 4) 어두운 섹션 카드: 마우스를 따라오는 은은한 빛 (마우스가 있는 기기만)
  var canHover = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (canHover && !reduceMotion) {
    document.querySelectorAll(".glass").forEach(function (card) {
      card.addEventListener("pointermove", function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty("--mx", (e.clientX - r.left) + "px");
        card.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
  }

  // 5) 자주 묻는 질문: 하나를 열면 나머지는 닫기 (읽기 편하게)
  var faqs = document.querySelectorAll(".faq-list details");
  faqs.forEach(function (d) {
    d.addEventListener("toggle", function () {
      if (!d.open) return;
      faqs.forEach(function (other) { if (other !== d) other.open = false; });
    });
  });

  // 6) 작업 사진 갤러리
  //    images 폴더의 work-01.jpg, work-02.jpg … 를 이름 순서대로 찾아서 보여줘요.
  //    번호가 끊기는 곳에서 멈춰요 (예: work-03이 없으면 work-04부터는 찾지 않아요).
  //    사진 설명(alt)은 아래 WORK_ALTS에 사진에 보이는 모습만 적어 주세요.
  var WORK_ALTS = {
    // "work-01": "포장한 상자가 실내창고 선반에 쌓여 있는 모습",
  };
  var MAX_WORK = 30;
  var EXTS = ["jpg", "jpeg", "png", "webp"];
  var grid = document.getElementById("galleryGrid");
  var photos = [];

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function emptyTile(name) {
    var li = document.createElement("li");
    li.className = "g-item g-empty";
    li.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>사진 자리 · ' + name;
    return li;
  }

  function renderEmpty() {
    grid.innerHTML = "";
    for (var i = 1; i <= 4; i++) grid.appendChild(emptyTile("work-" + pad(i) + ".jpg"));
  }

  function renderPhotos() {
    grid.innerHTML = "";
    photos.forEach(function (p, i) {
      var li = document.createElement("li");
      li.className = "g-item reveal is-in";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "g-btn";
      btn.setAttribute("aria-label", p.alt + " 크게 보기");
      var img = document.createElement("img");
      img.src = p.src;
      img.alt = p.alt;
      // 사진은 갤러리 근처까지 스크롤했을 때 찾아서 불러와요 (지연 로딩). 여기서는 이미 받아 둔 사진을 바로 보여줘요.
      img.decoding = "async";
      btn.appendChild(img);
      btn.addEventListener("click", function () { openLightbox(i, btn); });
      li.appendChild(btn);
      grid.appendChild(li);
    });
  }

  // 한 장씩 차례로 찾기: 같은 번호에서 jpg → jpeg → png → webp 순서로 시도
  function probe(n) {
    if (n > MAX_WORK) return done();
    var base = "work-" + pad(n);
    var k = 0;
    (function tryExt() {
      if (k >= EXTS.length) return done();
      var src = "images/" + base + "." + EXTS[k];
      var test = new Image();
      test.onload = function () {
        photos.push({ src: src, alt: WORK_ALTS[base] || ("작업 사진 " + n) });
        probe(n + 1);
      };
      test.onerror = function () { k++; tryExt(); };
      test.src = src;
    })();
  }
  function done() { if (photos.length) renderPhotos(); }

  if (grid) {
    renderEmpty();
    // 갤러리 근처까지 스크롤했을 때 사진을 찾기 시작해요 (첫 화면이 느려지지 않게)
    if ("IntersectionObserver" in window) {
      var gio = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { gio.disconnect(); probe(1); }
      }, { rootMargin: "600px 0px" });
      gio.observe(grid);
    } else {
      probe(1);
    }
  }

  // 7) 사진 크게 보기: 좌우 버튼, 키보드 화살표, 손가락 밀기, 닫기
  var lb = document.getElementById("lightbox");
  var lbImg = lb ? lb.querySelector(".lb-img") : null;
  var lbCount = lb ? lb.querySelector(".lb-count") : null;
  var current = 0;
  var lastFocus = null;

  function show(i) {
    current = (i + photos.length) % photos.length;
    lbImg.src = photos[current].src;
    lbImg.alt = photos[current].alt;
    lbCount.textContent = (current + 1) + " / " + photos.length;
  }
  function openLightbox(i, opener) {
    if (!lb || !photos.length) return;
    lastFocus = opener || null;
    show(i);
    lb.hidden = false;
    document.body.classList.add("lb-open");
    lb.querySelector(".lb-close").focus();
  }
  function closeLightbox() {
    lb.hidden = true;
    document.body.classList.remove("lb-open");
    if (lastFocus) lastFocus.focus();
  }

  if (lb) {
    lb.querySelector(".lb-close").addEventListener("click", closeLightbox);
    lb.querySelector(".lb-prev").addEventListener("click", function () { show(current - 1); });
    lb.querySelector(".lb-next").addEventListener("click", function () { show(current + 1); });
    lb.addEventListener("click", function (e) { if (e.target === lb) closeLightbox(); });
    document.addEventListener("keydown", function (e) {
      if (lb.hidden) return;
      if (e.key === "Escape") closeLightbox();
      else if (e.key === "ArrowLeft") show(current - 1);
      else if (e.key === "ArrowRight") show(current + 1);
    });
    var startX = null;
    lb.addEventListener("touchstart", function (e) { startX = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener("touchend", function (e) {
      if (startX === null) return;
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
      startX = null;
    });
  }

  // 8) 이사 만족도 조사: 숨은 창으로 구글폼에 보내고, 이 페이지에 감사 문구를 보여줘요
  var survey = document.getElementById("surveyForm");
  if (survey) {
    var frame = document.getElementById("surveyFrame");
    var done = document.getElementById("surveyDone");
    var sent = false;
    survey.addEventListener("submit", function () { sent = true; });
    frame.addEventListener("load", function () {
      if (!sent) return;
      sent = false;
      done.hidden = false;
      survey.reset();
      setTimeout(function () { done.hidden = true; }, 6000);
    });
  }

  // 9) 사진 자리: 이미 캐시된 사진이 깨졌을 때도 빈 자리 틀을 보여주기
  document.querySelectorAll(".ph img").forEach(function (img) {
    if (img.complete && img.naturalWidth === 0) img.parentNode.classList.add("is-empty");
  });
})();
