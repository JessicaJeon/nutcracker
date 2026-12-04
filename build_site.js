/* =========================================================
   소식 글 자동 만들기 (build_site.js)

   하는 일
   1) content/posts 안의 글(.md, 그리고 1회차 글쓰기방이 만든 .html)을 읽어요.
   2) dist 폴더에 '소식' 목록(news.html)과 글마다 상세 페이지(news/글이름.html)를 만들어요.
   3) 지금 웹페이지(index.html 등), images, admin, robots.txt를 dist에 복사하고
      메뉴·푸터에 '소식' 링크를 넣어요. (원본 homepage 파일은 건드리지 않아요)
   4) sitemap.xml을 새로 만들어요. (draft: true 인 글은 빼요)

   실행: 터미널에서 homepage 폴더로 이동한 뒤  node build_site.js
   Netlify에서는 netlify.toml 설정대로 배포할 때마다 자동으로 실행돼요.
   설치할 것은 없어요. (Node.js만 있으면 돼요)
   ========================================================= */

const fs = require("fs");
const path = require("path");

/* ===== 공개 주소: 한 곳에서만 바꾸면 돼요 =====
   - 비워 두면: Netlify가 알려주는 주소(URL)를 자동으로 써요.
   - 직접 정하려면: 아래 따옴표 안에 주소를 넣으세요. 예) "https://tongin-storage.netlify.app"
   - 둘 다 없으면: 대표 주소(canonical)·공유 주소는 빼고, sitemap에는 "[배포 후 입력]"이 들어가요. */
const SITE_URL_SETTING = "";
const SITE_URL = (SITE_URL_SETTING || process.env.SITE_URL || process.env.URL || "").replace(/\/+$/, "");

/* ===== 회사·페이지 정보 (회사 홈페이지·입력값에서 확인된 것만) ===== */
const SITE = {
  company: "통인익스프레스",
  department: "홍보마케팅",
  phone: "1899-0123",
  phoneHref: "tel:18990123",
  quoteUrl: "https://www.tonginexp.com/quote",
  newsTitle: "보관이사 소식",
  newsDescription: "통인익스프레스 홍보마케팅이 전하는 보관이사 소식과 이사 준비 정보예요."
};

/* ===== 소식 분류(채널) =====
   소식 페이지 위쪽 버튼에 이 순서대로 나와요. ("전체"는 자동으로 맨 앞에 붙어요)
   분류를 바꾸거나 더하려면 여기와 admin/config.yml의 분류(options)를 똑같이 고쳐 주세요.
   글에 이 목록에 없는 분류가 적혀 있으면, 그 분류 버튼이 맨 뒤에 자동으로 생겨요. */
const CATEGORIES = ["공지사항", "이사준비", "보관이사 정보", "현장 소식", "고객 이야기", "이벤트", "언론보도"];

/* 이 페이지가 사내 매뉴얼처럼 검색에서 빼야 하는 페이지라면 true로 바꾸세요.
   (true면 소식 목록·글 페이지에 noindex를 넣고 sitemap.xml을 만들지 않아요)
   지금 웹페이지는 고객용 서비스 소개 페이지라서 false예요. */
const NOINDEX = false;

const ROOT = __dirname;
const POSTS_DIR = path.join(ROOT, "content", "posts");
const DIST = path.join(ROOT, "dist");

// dist에 그대로 복사할 것 (build_site.js, content, netlify.toml, dist 자신은 복사하지 않아요)
const COPY_FILES = ["style.css", "script.js", "flipcard.js", "news.css"];
const COPY_DIRS = ["images", "admin"];

/* ---------------------------------------------------------
   작은 도우미
   --------------------------------------------------------- */
const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function copyDir(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    if (name === ".DS_Store") continue;
    const a = path.join(from, name);
    const b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "";
}

function absUrl(sitePath) {
  return SITE_URL ? SITE_URL + "/" + sitePath.replace(/^\/+/, "") : "";
}

// 대표이미지 값 정리: "photo.jpg"처럼 파일 이름만 있으면 images/ 안에 있다고 봐요
function normalizeImage(img) {
  if (!img) return "";
  img = String(img).trim();
  if (/^https?:\/\//.test(img)) return img;
  img = img.replace(/^\/+/, "");
  if (!img.includes("/")) img = "images/" + img;
  return img;
}
function relImage(img, base) {
  if (!img) return "";
  return /^https?:\/\//.test(img) ? img : base + img;
}

/* ---------------------------------------------------------
   글 맨 위 정보(front matter) 읽기
   title, date, category, summary, image, draft
   --------------------------------------------------------- */
function parseFrontMatter(text) {
  const m = /^﻿?---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(text);
  if (!m) return { data: {}, body: text };
  const data = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1];
    let val = kv[2].trim();
    if (/^[|>][-+]?$/.test(val)) { // 여러 줄 값 (| 또는 >)
      const folded = val.startsWith(">");
      const parts = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1] === "")) {
        parts.push(lines[++i].trim());
      }
      val = parts.join(folded ? " " : "\n").trim();
    } else {
      val = val.replace(/\s+#.*$/, ""); // 끝의 주석 지우기
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1).replace(/\\"/g, '"').replace(/''/g, "'");
      }
    }
    if (val === "true") val = true;
    else if (val === "false") val = false;
    data[key] = val;
  }
  return { data, body: text.slice(m[0].length) };
}

/* ---------------------------------------------------------
   1회차 글쓰기방이 만든 홈페이지용 .html 글 읽기
   (<title>, meta description, meta post:date 등과 <article> 본문)
   --------------------------------------------------------- */
function parseHtmlPost(text) {
  const meta = (name) => {
    const re = new RegExp(`<meta\\s+name=["']${name.replace(":", "\\:")}["']\\s+content=["']([^"']*)["']`, "i");
    const r = re.exec(text);
    return r ? r[1] : "";
  };
  const t = /<title>([\s\S]*?)<\/title>/i.exec(text);
  const art = /<article[^>]*>([\s\S]*?)<\/article>/i.exec(text);
  let body = art ? art[1] : (/<body[^>]*>([\s\S]*?)<\/body>/i.exec(text) || [, ""])[1];
  body = body.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, "").trim();
  const draft = meta("post:draft");
  return {
    data: {
      title: t ? t[1].trim() : "",
      date: meta("post:date"),
      category: meta("post:category"),
      summary: meta("post:summary") || meta("description"),
      image: meta("post:image"),
      draft: draft === "true"
    },
    html: body
  };
}

/* ---------------------------------------------------------
   마크다운 → HTML (설치 없이 쓰는 간단한 변환기)
   제목(#), 문단, 굵게(**), 기울임(*), 코드(`), 링크, 이미지, 목록, 인용(>), 구분선(---), 표
   --------------------------------------------------------- */
function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_, alt, src) =>
    `<img src="${src}" alt="${alt}" loading="lazy">`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, txt, href) => {
    const ext = /^https?:\/\//.test(href);
    return `<a href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""}>${txt}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
  return s;
}

function markdownToHtml(md) {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const isBlockStart = (l) => /^(#{1,6}\s|>\s?|[-*+]\s|\d+[.)]\s|---+\s*$|\*\*\*+\s*$|\|)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      const level = Math.min(6, Math.max(2, m[1].length)); // 글 페이지의 <h1>은 제목 하나라서 본문은 h2부터
      out.push(`<h${level}>${inline(m[2].trim())}</h${level}>`);
      i++; continue;
    }
    if (/^(---+|\*\*\*+)\s*$/.test(line)) { out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${markdownToHtml(buf.join("\n"))}</blockquote>`);
      continue;
    }
    if (/^[-*+]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s/.test(lines[i])) items.push(lines[i++].replace(/^[-*+]\s+/, ""));
      out.push(`<ul>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</ul>`);
      continue;
    }
    if (/^\d+[.)]\s/.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s/.test(lines[i])) items.push(lines[i++].replace(/^\d+[.)]\s+/, ""));
      out.push(`<ol>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</ol>`);
      continue;
    }
    if (/^\|/.test(line) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const cells = (l) => l.replace(/^\||\|\s*$/g, "").split("|").map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join("")}</tr></thead><tbody>${
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    // 문단 (빈 줄이 나올 때까지 이어진 줄)
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${buf.map(inline).join("<br>")}</p>`);
  }
  return out.join("\n");
}

/* ---------------------------------------------------------
   글 모으기
   --------------------------------------------------------- */
function loadPosts() {
  if (!fs.existsSync(POSTS_DIR)) return [];
  const posts = [];
  for (const file of fs.readdirSync(POSTS_DIR)) {
    const ext = path.extname(file).toLowerCase();
    if (![".md", ".markdown", ".html"].includes(ext)) continue;
    const raw = fs.readFileSync(path.join(POSTS_DIR, file), "utf8");
    let data, html;
    if (ext === ".html") ({ data, html } = parseHtmlPost(raw));
    else { const fm = parseFrontMatter(raw); data = fm.data; html = markdownToHtml(fm.body); }
    if (data.draft === true || data.draft === "true") continue; // 임시저장 글은 빼요
    if (!data.title) { console.warn(`  ! 제목(title)이 없어서 건너뛰어요: ${file}`); continue; }
    const slug = path.basename(file, ext).trim().replace(/\s+/g, "-");
    posts.push({
      slug,
      file,
      title: String(data.title),
      date: String(data.date || "").slice(0, 10),
      category: data.category ? String(data.category) : "",
      summary: data.summary ? String(data.summary) : "",
      image: normalizeImage(data.image),
      html
    });
  }
  posts.sort((a, b) => (b.date || "").localeCompare(a.date || "") || a.title.localeCompare(b.title, "ko"));
  return posts;
}

/* ---------------------------------------------------------
   지금 웹페이지(index.html)에서 메뉴·푸터를 가져와 '소식' 링크 넣기
   --------------------------------------------------------- */
// 메뉴마다 '소식' 링크가 이미 있으면 그대로 두고, 없는 곳에만 넣어요 (두 번 들어가지 않게)
function addNewsLinks(html) {
  const spots = [
    { re: /(<nav class="main-nav"[^>]*>)([\s\S]*?)(\s*<\/nav>)/, item: '\n      <a href="news.html">소식</a>' },             // 상단 메뉴
    { re: /(<nav class="mobile-menu"[\s\S]*?<ul>)([\s\S]*?)(\s*<\/ul>)/, item: '\n      <li><a href="news.html">소식</a></li>' }, // 휴대폰 메뉴
    { re: /(<ul class="footer-sitemap">)([\s\S]*?)(\s*<\/ul>)/, item: '\n          <li><a href="news.html">소식</a></li>' }  // 푸터 사이트맵
  ];
  for (const s of spots) {
    html = html.replace(s.re, (all, open, inner, close) => {
      if (inner.includes('href="news.html"')) return all;
      // '자주 묻는 질문' 바로 앞에 넣고, 없으면 맨 뒤에 넣어요
      const faq = inner.search(/\n\s*(<li>)?<a href="#faq">/);
      return faq >= 0 ? open + inner.slice(0, faq) + s.item + inner.slice(faq) + close : open + inner + s.item + close;
    });
  }
  return html;
}

function fillSiteUrl(text) {
  return SITE_URL ? text.split("[배포 후 입력]").join(SITE_URL) : text;
}

function extract(html, re, label) {
  const m = re.exec(html);
  if (!m) throw new Error(`index.html에서 ${label}을(를) 찾지 못했어요.`);
  return m[0];
}

// base: 소식 목록은 "", 글 페이지는 "../"
function rewriteForBase(block, base) {
  return block
    .replace(/href="#([^"]*)"/g, `href="${base}index.html#$1"`)
    .replace(/href="news\.html"/g, `href="${base}news.html"`)
    .replace(/src="images\//g, `src="${base}images/`);
}

/* ---------------------------------------------------------
   페이지 틀
   --------------------------------------------------------- */
function pageShell({ base, title, description, canonicalPath, ogType, ogImage, jsonLd, header, footer, mobileBar, main }) {
  const canonical = absUrl(canonicalPath);
  const ogImg = ogImage ? (/^https?:\/\//.test(ogImage) ? ogImage : absUrl(ogImage)) : "";
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#ea580c">
${NOINDEX ? '<meta name="robots" content="noindex, nofollow">\n' : ""}${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n<meta property="og:url" content="${esc(canonical)}">\n` : "<!-- 공개 주소가 정해지면 build_site.js 맨 위 SITE_URL_SETTING에 넣으면 대표 주소가 자동으로 들어가요 -->\n"}<meta property="og:type" content="${ogType}">
<meta property="og:locale" content="ko_KR">
<meta property="og:site_name" content="${esc(SITE.company)} 보관이사 안내">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${ogImg ? `<meta property="og:image" content="${esc(ogImg)}">\n` : ""}<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${base}style.css">
<link rel="stylesheet" href="${base}news.css">
<script>document.documentElement.classList.add("js");</script>
${jsonLd ? `<script type="application/ld+json">\n${JSON.stringify(jsonLd, null, 2)}\n</script>\n` : ""}</head>
<body class="news-page">
<a class="skip" href="#main">본문으로 건너뛰기</a>
${header}
<main id="main">
${main}
</main>
${footer}
${mobileBar}
<script src="${base}script.js"></script>
</body>
</html>
`;
}

function ctaBlock(base) {
  return `<div class="news-cta">
      <p class="news-cta-text">보관이사가 궁금하다면 편하게 문의하세요.</p>
      <div class="news-cta-actions">
        <a class="btn btn-primary" href="${SITE.quoteUrl}" target="_blank" rel="noopener">견적 문의하기</a>
        <a class="btn btn-ghost" href="${SITE.phoneHref}">전화 상담 ${SITE.phone}</a>
      </div>
      <a class="news-back" href="${base}index.html">← 보관이사 안내 페이지로 돌아가기</a>
    </div>`;
}

function thumb(post, base) {
  const img = relImage(post.image, base);
  const placeholder = `<span class="news-thumb-empty" aria-hidden="true">
            <svg viewBox="0 0 48 48"><rect x="8" y="18" width="18" height="14" rx="2"/><path d="M8 23h18M17 18v5"/><path d="M28 24l8-6 8 6v14H28z"/><path d="M34 38v-7h4v7"/></svg>
          </span>`;
  if (!img) return `<div class="news-thumb is-empty">${placeholder}</div>`;
  return `<div class="news-thumb">
          <img src="${esc(img)}" alt="${esc(post.title)} 대표 이미지" loading="lazy" onerror="this.parentNode.classList.add('is-empty');this.remove()">
          ${placeholder}
        </div>`;
}

function buildNewsList(posts, parts) {
  const base = "";
  // 분류 버튼: 정해 둔 분류 + 글에만 있는 분류
  const cats = CATEGORIES.slice();
  posts.forEach((p) => { if (p.category && !cats.includes(p.category)) cats.push(p.category); });
  const count = (c) => posts.filter((p) => p.category === c).length;
  const chips = [`<button type="button" class="news-chip" data-filter="all" aria-pressed="true">전체<span class="news-chip-count">${posts.length}</span></button>`]
    .concat(cats.map((c) => `<button type="button" class="news-chip" data-filter="${esc(c)}" aria-pressed="false">${esc(c)}<span class="news-chip-count">${count(c)}</span></button>`))
    .join("\n        ");
  const cards = posts.length
    ? posts.map((p) => `
      <li class="news-card reveal" data-category="${esc(p.category)}">
        <a href="news/${encodeURIComponent(p.slug)}.html">
          ${thumb(p, base)}
          <div class="news-card-body">
            <p class="news-meta">${p.category ? `<span class="news-cat">${esc(p.category)}</span>` : ""}${p.date ? `<time datetime="${esc(p.date)}">${formatDate(p.date)}</time>` : ""}</p>
            <h2 class="news-card-title">${esc(p.title)}</h2>
            ${p.summary ? `<p class="news-card-summary">${esc(p.summary)}</p>` : ""}
          </div>
        </a>
      </li>`).join("")
    : "";
  const main = `
<section class="news-banner">
  <div class="container">
    <nav class="breadcrumb" aria-label="현재 위치"><a href="index.html">홈</a><span aria-hidden="true">›</span><span aria-current="page">소식</span></nav>
    <h1 class="news-banner-title">${esc(SITE.newsTitle)}</h1>
    <p class="news-banner-sub">${esc(SITE.newsDescription)}</p>
  </div>
</section>
<section class="news-list-section">
  <div class="container">
    <div class="news-head">
      <p class="news-eyebrow">NEWS</p>
      <h2 class="news-head-title">통인익스프레스 소식</h2>
      <span class="news-head-line" aria-hidden="true"></span>
      <p class="news-head-sub">분류를 누르면 그 분류의 글만 모아 볼 수 있어요.</p>
    </div>
    <div class="news-filter" role="group" aria-label="소식 분류">
        ${chips}
    </div>
    ${posts.length ? `<ul class="news-grid" id="newsGrid">${cards}\n    </ul>` : ""}
    <p class="news-empty" id="newsEmpty"${posts.length ? " hidden" : ""}>${posts.length ? "이 분류에는 아직 올라온 글이 없어요." : "아직 올라온 소식이 없어요."}</p>
    ${ctaBlock(base)}
  </div>
</section>
<script>
/* 분류 버튼: 누르면 그 분류 글만 보여줘요. 주소에 ?category=분류 를 붙이면 그 분류로 바로 열려요 */
(function () {
  var chips = document.querySelectorAll(".news-chip");
  var cards = document.querySelectorAll(".news-card");
  var empty = document.getElementById("newsEmpty");
  function apply(cat, push) {
    var shown = 0;
    chips.forEach(function (c) { c.setAttribute("aria-pressed", String(c.getAttribute("data-filter") === cat)); });
    cards.forEach(function (card) {
      var ok = cat === "all" || card.getAttribute("data-category") === cat;
      card.hidden = !ok;
      if (ok) { shown++; card.classList.add("is-in"); }
    });
    if (empty) empty.hidden = shown > 0;
    if (push && history.replaceState) {
      var url = cat === "all" ? location.pathname : location.pathname + "?category=" + encodeURIComponent(cat);
      history.replaceState(null, "", url);
    }
  }
  chips.forEach(function (c) {
    c.addEventListener("click", function () { apply(c.getAttribute("data-filter"), true); });
  });
  var q = new URLSearchParams(location.search).get("category");
  var valid = q && Array.prototype.some.call(chips, function (c) { return c.getAttribute("data-filter") === q; });
  apply(valid ? q : "all", false);
})();
</script>`;
  return pageShell({
    base,
    title: `${SITE.newsTitle} | ${SITE.company}`,
    description: SITE.newsDescription,
    canonicalPath: "news.html",
    ogType: "website",
    ogImage: "",
    jsonLd: null,
    header: rewriteForBase(parts.header, base),
    footer: rewriteForBase(parts.footer, base),
    mobileBar: rewriteForBase(parts.mobileBar, base),
    main
  });
}

function buildPost(post, parts) {
  const base = "../";
  const pagePath = `news/${encodeURIComponent(post.slug)}.html`;
  // 본문 안의 상대 경로 이미지(images/...)를 글 페이지 위치에 맞추기
  const bodyHtml = post.html
    .replace(/src="(?!https?:|\/\/|data:|\.\.\/)\/?(images\/[^"]+)"/g, `src="${base}$1"`)
    .replace(/href="#([^"]*)"/g, (all, id) => (id ? all : all));
  const description = post.summary || `${post.title} · ${SITE.company} 보관이사 소식`;

  // 글 구조 데이터 (Article): 확인된 값만 넣어요
  const jsonLd = { "@context": "https://schema.org", "@type": "Article", headline: post.title };
  if (post.date) jsonLd.datePublished = post.date;
  if (post.summary) jsonLd.description = post.summary;
  if (post.image) jsonLd.image = /^https?:\/\//.test(post.image) ? post.image : (absUrl(post.image) || post.image);
  jsonLd.publisher = { "@type": "Organization", name: SITE.company };
  if (absUrl(pagePath)) jsonLd.mainEntityOfPage = absUrl(pagePath);

  const heroImg = relImage(post.image, base);
  const main = `
<article class="post">
  <header class="post-head">
    <div class="container post-container">
      <nav class="breadcrumb" aria-label="현재 위치"><a href="${base}index.html">홈</a><span aria-hidden="true">›</span><a href="${base}news.html">소식</a><span aria-hidden="true">›</span><span aria-current="page">${esc(post.title)}</span></nav>
      <p class="news-meta">${post.category ? `<a class="news-cat" href="${base}news.html?category=${encodeURIComponent(post.category)}">${esc(post.category)}</a>` : ""}${post.date ? `<time datetime="${esc(post.date)}">${formatDate(post.date)}</time>` : ""}</p>
      <h1 class="post-title">${esc(post.title)}</h1>
      ${post.summary ? `<p class="post-summary">${esc(post.summary)}</p>` : ""}
    </div>
  </header>
  ${heroImg ? `<div class="container post-container"><figure class="post-cover"><img src="${esc(heroImg)}" alt="${esc(post.title)} 대표 이미지" onerror="this.closest('figure').remove()"></figure></div>` : ""}
  <div class="container post-container">
    <div class="prose">
${bodyHtml}
    </div>
    ${ctaBlock(base)}
    <p class="post-more"><a href="${base}news.html">← 소식 목록 보기</a></p>
  </div>
</article>`;
  return pageShell({
    base,
    title: `${post.title} | ${SITE.company}`,
    description,
    canonicalPath: pagePath,
    ogType: "article",
    ogImage: post.image,
    jsonLd,
    header: rewriteForBase(parts.header, base),
    footer: rewriteForBase(parts.footer, base),
    mobileBar: rewriteForBase(parts.mobileBar, base),
    main
  });
}

function buildSitemap(posts) {
  const loc = (p) => (SITE_URL ? `${SITE_URL}/${p}` : `[배포 후 입력]/${p}`);
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: loc(""), lastmod: today },
    { loc: loc("news.html"), lastmod: posts[0] ? posts[0].date || today : today },
    ...posts.map((p) => ({ loc: loc(`news/${encodeURIComponent(p.slug)}.html`), lastmod: p.date }))
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
${SITE_URL ? "" : "<!-- 공개 주소가 정해지면 build_site.js 맨 위 SITE_URL_SETTING에 넣고 다시 만들면 [배포 후 입력]이 바뀌어요 -->\n"}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${esc(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${esc(u.lastmod)}</lastmod>` : ""}\n  </url>`).join("\n")}
</urlset>
`;
}

/* ---------------------------------------------------------
   실행
   --------------------------------------------------------- */
function main() {
  console.log("소식 페이지를 만들어요...");
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST, "news"), { recursive: true });

  // 1) 지금 웹페이지 복사 (+ '소식' 링크, 공개 주소 채우기)
  const indexSrc = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const indexOut = fillSiteUrl(addNewsLinks(indexSrc));
  fs.writeFileSync(path.join(DIST, "index.html"), indexOut);
  for (const f of COPY_FILES) {
    const src = path.join(ROOT, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DIST, f));
  }
  for (const d of COPY_DIRS) copyDir(path.join(ROOT, d), path.join(DIST, d));
  if (fs.existsSync(path.join(ROOT, "robots.txt"))) {
    let robots = fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
    if (NOINDEX) robots = "User-agent: *\nDisallow: /\n";
    fs.writeFileSync(path.join(DIST, "robots.txt"), fillSiteUrl(robots));
  }

  // 2) 메뉴·푸터 가져오기
  const parts = {
    header: extract(indexOut, /<header class="site-header"[\s\S]*?<\/header>/, "상단 메뉴"),
    footer: extract(indexOut, /<footer class="site-footer"[\s\S]*?<\/footer>/, "푸터"),
    mobileBar: extract(indexOut, /<nav class="mobile-bar"[\s\S]*?<\/nav>/, "휴대폰 연락 바")
  };

  // 3) 글 읽기 → 소식 목록 + 글 페이지
  const posts = loadPosts();
  fs.writeFileSync(path.join(DIST, "news.html"), buildNewsList(posts, parts));
  for (const p of posts) {
    fs.writeFileSync(path.join(DIST, "news", `${p.slug}.html`), buildPost(p, parts));
    console.log(`  · 글 페이지: news/${p.slug}.html  (${p.title})`);
  }

  // 4) sitemap.xml (검색 제외 페이지라면 만들지 않아요)
  if (!NOINDEX) fs.writeFileSync(path.join(DIST, "sitemap.xml"), buildSitemap(posts));

  console.log(`완료: 소식 ${posts.length}개 → dist/news.html${SITE_URL ? "" : "  (공개 주소 미정: sitemap에 [배포 후 입력]이 들어갔어요)"}`);
}

main();
