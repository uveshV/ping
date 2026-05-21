// ═══ PingChat Blog Routes — SEO-Optimized SSR + API ═══
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { BlogPost } from './db/admin-schemas.js';

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ── Upload Setup ──
const uploadDir = path.join(__dirname, 'public', 'uploads', 'blog');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e6);
    cb(null, unique + path.extname(file.originalname));
  }
});
const upload = multer({
  storage, limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp|svg/;
    cb(null, allowed.test(path.extname(file.originalname).toLowerCase()));
  }
});

// ── Helpers ──
function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function strip(s) { return String(s || '').replace(/<[^>]*>/g, '').trim(); }
function readTime(c) { return Math.max(1, Math.ceil(strip(c).split(/\s+/).filter(Boolean).length / 200)); }
function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}
function fmtDate(d) { return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); }
function isoDate(d) { return new Date(d || Date.now()).toISOString(); }

// ── Shared HTML fragments ──
function htmlHead(o) {
  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}"/>
<link rel="canonical" href="${esc(o.canonical)}"/>
<meta property="og:title" content="${esc(o.ogTitle || o.title)}"/>
<meta property="og:description" content="${esc(o.ogDesc || o.desc)}"/>
<meta property="og:url" content="${esc(o.canonical)}"/>
<meta property="og:type" content="${o.ogType || 'website'}"/>
<meta property="og:site_name" content="PingChat Blog"/>
${o.ogImg ? `<meta property="og:image" content="${esc(o.ogImg)}"/>` : ''}
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${esc(o.ogTitle || o.title)}"/>
<meta name="twitter:description" content="${esc(o.ogDesc || o.desc)}"/>
${o.ogImg ? `<meta name="twitter:image" content="${esc(o.ogImg)}"/>` : ''}
${o.jsonLd ? `<script type="application/ld+json">${JSON.stringify(o.jsonLd)}</script>` : ''}
${o.prev ? `<link rel="prev" href="${esc(o.prev)}"/>` : ''}
${o.next ? `<link rel="next" href="${esc(o.next)}"/>` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
<link rel="apple-touch-icon" sizes="180x180" href="/favicon/apple-touch-icon.png"/>
<link rel="icon" type="image/png" sizes="32x32" href="/favicon/favicon-32x32.png"/>
<link href="/css/pingchat-ui.css" rel="stylesheet"/>
<link href="/css/blog.css" rel="stylesheet"/>
</head>`;
}

function htmlHeader(active) {
  return `<header class="pc-header pc-home-header" id="site-header">
<a class="pc-logo" href="/" aria-label="PingChat home"><span class="pc-logo-icon">P</span><span>PingChat</span></a>
<nav class="pc-desktop-nav pc-hide-mobile" aria-label="Main navigation">
<a href="/">Home</a><a href="/about">About</a><a href="/blogs"${active === 'blogs' ? ' class="active"' : ''}>Blog</a>
</nav>
<div class="pc-header-actions">
<a class="pc-btn pc-btn--primary pc-btn--sm" href="/video">Start Chat</a>
<button class="pc-menu-btn" type="button" aria-label="Open menu" aria-controls="pc-mobile-menu" aria-expanded="false"><span></span><span></span><span></span></button>
</div>
</header>
<div class="pc-menu-backdrop" data-menu-close></div>
<aside class="pc-mobile-menu" id="pc-mobile-menu" aria-hidden="true">
<nav class="pc-menu-list" aria-label="Mobile navigation">
<a href="/"><span class="pc-menu-icon" data-icon="home"></span>Home</a>
<a href="/about"><span class="pc-menu-icon" data-icon="info"></span>About</a>
<a href="/blogs"><span class="pc-menu-icon" data-icon="blog"></span>Blog</a>
<a href="/video"><span class="pc-menu-icon" data-icon="home"></span>Start Chat</a>
</nav>
</aside>`;
}


function htmlFooter() {
  const yr = new Date().getFullYear();
  return `<footer class="pc-footer">
<div class="pc-footer-inner">
<div class="pc-footer-logo"><div class="pc-footer-logo-icon">P</div><span>PingChat</span></div>
<div class="pc-footer-content">
<nav aria-label="Footer navigation">
<a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/guidelines">Guidelines</a>
<a href="/safety">Safety</a><a href="/blogs">Blog</a><a href="/about">About</a>
</nav>
<div class="pc-footer-socials">
<a href="https://instagram.com/pingchat" class="pc-footer-social-btn" title="Instagram" aria-label="Follow on Instagram"><img src="/homeicon/instagram.svg" alt="Instagram" /></a>
<a href="https://twitter.com/pingchat" class="pc-footer-social-btn" title="X (Twitter)" aria-label="Follow on X"><img src="/homeicon/x.svg" alt="X" /></a>
<a href="https://discord.gg/pingchat" class="pc-footer-social-btn" title="Discord" aria-label="Join Discord"><img src="/homeicon/discord.svg" alt="Discord" /></a>
<a href="https://tiktok.com/@pingchat" class="pc-footer-social-btn" title="TikTok" aria-label="Follow on TikTok"><img src="/homeicon/tiktok.svg" alt="TikTok" /></a>
</div>
<div class="pc-footer-copyright">&copy; PingChat ${yr}. All Rights Reserved.</div>
</div></div></footer>
<script src="/js/pingchat-ui.js"></script>`;
}

// ═══════════════════════════════
// PUBLIC JSON API
// ═══════════════════════════════

// GET /api/blogs — paginated published list
router.get('/api/blogs', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 12));
    const skip = (page - 1) * limit;
    const q = { status: 'published' };
    if (req.query.category) q.category = req.query.category;
    if (req.query.tag) q.tags = req.query.tag;
    const [posts, total] = await Promise.all([
      BlogPost.find(q).sort({ published_at: -1, created_at: -1 }).skip(skip).limit(limit).lean(),
      BlogPost.countDocuments(q)
    ]);
    res.json({
      success: true,
      posts: posts.map(p => ({
        id: p.id, title: p.title, slug: p.slug,
        excerpt: p.excerpt || strip(p.content).slice(0, 160),
        thumbnail: p.thumbnail, category: p.category, tags: p.tags || [],
        author: p.author_name || 'PingChat Team',
        publishedAt: p.published_at || p.created_at,
        readTime: readTime(p.content), views: p.views || 0
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (e) { console.error('Blog API list:', e); res.status(500).json({ error: 'Server error' }); }
});

// GET /api/blogs/:slug — single post
router.get('/api/blogs/:slug', async (req, res) => {
  try {
    const post = await BlogPost.findOne({ slug: req.params.slug, status: 'published' });
    if (!post) return res.status(404).json({ error: 'Not found' });
    await BlogPost.updateOne({ slug: req.params.slug }, { $inc: { views: 1 } });
    const relQ = { status: 'published', slug: { $ne: post.slug }, $or: [] };
    if (post.category) relQ.$or.push({ category: post.category });
    if (post.tags?.length) relQ.$or.push({ tags: { $in: post.tags } });
    if (!relQ.$or.length) delete relQ.$or;
    const related = await BlogPost.find(relQ).sort({ published_at: -1 }).limit(3).lean();
    res.json({
      success: true,
      post: {
        id: post.id, title: post.title, slug: post.slug, content: post.content,
        excerpt: post.excerpt, thumbnail: post.thumbnail, category: post.category,
        tags: post.tags || [], author: post.author_name || 'PingChat Team',
        metaTitle: post.seo_title || post.title,
        metaDescription: post.seo_description || post.excerpt || strip(post.content).slice(0, 160),
        publishedAt: post.published_at || post.created_at,
        updatedAt: post.updated_at, readTime: readTime(post.content), views: (post.views || 0) + 1
      },
      related: related.map(r => ({
        title: r.title, slug: r.slug, thumbnail: r.thumbnail, category: r.category,
        excerpt: r.excerpt || strip(r.content).slice(0, 120),
        publishedAt: r.published_at || r.created_at, readTime: readTime(r.content)
      }))
    });
  } catch (e) { console.error('Blog API detail:', e); res.status(500).json({ error: 'Server error' }); }
});

// POST /api/blogs/upload — thumbnail upload
router.post('/api/blogs/upload', upload.single('thumbnail'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ success: true, url: `/uploads/blog/${req.file.filename}` });
});

// ═══════════════════════════════
// SSR BLOG PAGES (SEO)
// ═══════════════════════════════

// GET /blogs — listing page
router.get('/blogs', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = 12;
    const skip = (page - 1) * limit;
    const cat = req.query.category || '';
    const q = { status: 'published' };
    if (cat) q.category = cat;
    const [posts, total, categories] = await Promise.all([
      BlogPost.find(q).sort({ published_at: -1, created_at: -1 }).skip(skip).limit(limit).lean(),
      BlogPost.countDocuments(q),
      BlogPost.distinct('category', { status: 'published', category: { $ne: '', $exists: true } })
    ]);
    const totalPages = Math.ceil(total / limit);
    const base = baseUrl(req);
    const canonical = `${base}/blogs${page > 1 ? '?page=' + page : ''}`;

    const jsonLd = {
      "@context": "https://schema.org", "@type": "Blog",
      "name": "PingChat Blog", "url": `${base}/blogs`,
      "description": "Tips, guides, and insights on random video chat, online safety, and digital communication.",
      "publisher": { "@type": "Organization", "name": "PingChat", "url": base }
    };

    // Build cards HTML
    let cardsHtml = '';
    if (!posts.length) {
      cardsHtml = '<div class="blog-empty"><p>No blog posts yet. Check back soon!</p></div>';
    } else {
      cardsHtml = posts.map(p => {
        const dt = fmtDate(p.published_at || p.created_at);
        const rt = readTime(p.content);
        const ex = esc(p.excerpt || strip(p.content).slice(0, 155) + '…');
        const thumb = p.thumbnail
          ? `<img class="blog-card__img" src="${esc(p.thumbnail)}" alt="${esc(p.title)}" loading="lazy" width="400" height="225"/>`
          : `<div class="blog-card__img-placeholder"><span>📝</span></div>`;
        return `<article class="blog-card">
<a href="/blog/${esc(p.slug)}" class="blog-card__link">
<div class="blog-card__media">${thumb}</div>
<div class="blog-card__body">
${p.category ? `<span class="blog-card__cat">${esc(p.category)}</span>` : ''}
<h2 class="blog-card__title">${esc(p.title)}</h2>
<p class="blog-card__excerpt">${ex}</p>
<div class="blog-card__meta"><time datetime="${isoDate(p.published_at || p.created_at)}">${dt}</time><span class="blog-card__dot">·</span><span>${rt} min read</span></div>
</div></a></article>`;
      }).join('\n');
    }

    // Category filters
    const filtersHtml = categories.length ? `<div class="blog-filters">
<a href="/blogs" class="blog-chip${!cat ? ' active' : ''}">All</a>
${categories.map(c => `<a href="/blogs?category=${encodeURIComponent(c)}" class="blog-chip${cat === c ? ' active' : ''}">${esc(c)}</a>`).join('')}
</div>` : '';

    // Pagination
    let pagHtml = '';
    if (totalPages > 1) {
      pagHtml = '<nav class="blog-pagination" aria-label="Blog pagination">';
      if (page > 1) pagHtml += `<a href="/blogs?page=${page - 1}${cat ? '&category=' + encodeURIComponent(cat) : ''}" class="blog-pg-btn" rel="prev">&larr; Prev</a>`;
      for (let i = 1; i <= totalPages; i++) {
        pagHtml += i === page
          ? `<span class="blog-pg-btn active" aria-current="page">${i}</span>`
          : `<a href="/blogs?page=${i}${cat ? '&category=' + encodeURIComponent(cat) : ''}" class="blog-pg-btn">${i}</a>`;
      }
      if (page < totalPages) pagHtml += `<a href="/blogs?page=${page + 1}${cat ? '&category=' + encodeURIComponent(cat) : ''}" class="blog-pg-btn" rel="next">Next &rarr;</a>`;
      pagHtml += '</nav>';
    }

    const html = `${htmlHead({
      title: 'Blog — PingChat | Video Chat Tips, Safety & Guides',
      desc: 'Explore tips on random video chat, online safety, privacy guides, and more from the PingChat team.',
      canonical, jsonLd,
      prev: page > 1 ? `${base}/blogs?page=${page - 1}` : null,
      next: page < totalPages ? `${base}/blogs?page=${page + 1}` : null
    })}
<body>
${htmlHeader('blogs')}
<main class="blog-main">
<section class="blog-hero">
<div class="blog-hero__inner">
<span class="pc-eyebrow">PingChat Blog</span>
<h1 class="blog-hero__title">Tips, Guides &amp; Insights</h1>
<p class="blog-hero__sub">Stay informed about online safety, video chat tips, privacy guides, and the latest from PingChat.</p>
</div>
</section>
<section class="blog-listing pc-container">
${filtersHtml}
<div class="blog-grid" id="blog-grid">${cardsHtml}</div>
${pagHtml}
</section>
</main>
${htmlFooter()}
</body></html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (e) { console.error('Blog SSR listing:', e); res.status(500).send('Server error'); }
});

// GET /blog/:slug — detail page
router.get('/blog/:slug', async (req, res) => {
  try {
    const post = await BlogPost.findOne({ slug: req.params.slug, status: 'published' });
    if (!post) {
      res.status(404);
      return res.send(`${htmlHead({ title: 'Post Not Found — PingChat Blog', desc: 'This blog post could not be found.', canonical: baseUrl(req) + '/blogs' })}
<body>${htmlHeader('blogs')}<main class="blog-main"><div class="blog-404 pc-container"><h1>Post Not Found</h1><p>This blog post doesn't exist or has been removed.</p><a href="/blogs" class="pc-btn pc-btn--primary">Browse All Posts</a></div></main>${htmlFooter()}</body></html>`);
    }

    await BlogPost.updateOne({ slug: req.params.slug }, { $inc: { views: 1 } });

    const base = baseUrl(req);
    const canonical = `${base}/blog/${post.slug}`;
    const metaTitle = post.seo_title || post.title;
    const metaDesc = post.seo_description || post.excerpt || strip(post.content).slice(0, 160);
    const pubDate = isoDate(post.published_at || post.created_at);
    const modDate = isoDate(post.updated_at);
    const rt = readTime(post.content);
    const thumbUrl = post.thumbnail ? (post.thumbnail.startsWith('http') ? post.thumbnail : `${base}${post.thumbnail}`) : '';

    // JSON-LD BlogPosting
    const jsonLd = {
      "@context": "https://schema.org", "@type": "BlogPosting",
      "headline": post.title,
      "description": metaDesc,
      "url": canonical,
      "datePublished": pubDate,
      "dateModified": modDate,
      "author": { "@type": "Person", "name": post.author_name || "PingChat Team" },
      "publisher": { "@type": "Organization", "name": "PingChat", "url": base,
        "logo": { "@type": "ImageObject", "url": `${base}/favicon/apple-touch-icon.png` } },
      "mainEntityOfPage": { "@type": "WebPage", "@id": canonical },
      "wordCount": strip(post.content).split(/\s+/).length,
      "timeRequired": `PT${rt}M`
    };
    if (thumbUrl) jsonLd.image = { "@type": "ImageObject", "url": thumbUrl };
    if (post.tags?.length) jsonLd.keywords = post.tags.join(', ');

    // BreadcrumbList
    const breadcrumbLd = {
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": base },
        { "@type": "ListItem", "position": 2, "name": "Blog", "item": `${base}/blogs` },
        { "@type": "ListItem", "position": 3, "name": post.title, "item": canonical }
      ]
    };

    // Related posts
    const relQ = { status: 'published', slug: { $ne: post.slug }, $or: [] };
    if (post.category) relQ.$or.push({ category: post.category });
    if (post.tags?.length) relQ.$or.push({ tags: { $in: post.tags } });
    if (!relQ.$or.length) delete relQ.$or;
    const related = await BlogPost.find(relQ).sort({ published_at: -1 }).limit(3).lean();

    const relatedHtml = related.length ? `<section class="blog-related pc-container">
<h2 class="blog-related__title">Related Articles</h2>
<div class="blog-related__grid">${related.map(r => {
      const rThumb = r.thumbnail
        ? `<img src="${esc(r.thumbnail)}" alt="${esc(r.title)}" loading="lazy" class="blog-card__img" width="400" height="225"/>`
        : `<div class="blog-card__img-placeholder"><span>📝</span></div>`;
      return `<article class="blog-card blog-card--sm">
<a href="/blog/${esc(r.slug)}" class="blog-card__link">
<div class="blog-card__media">${rThumb}</div>
<div class="blog-card__body">
${r.category ? `<span class="blog-card__cat">${esc(r.category)}</span>` : ''}
<h3 class="blog-card__title">${esc(r.title)}</h3>
<p class="blog-card__excerpt">${esc((r.excerpt || strip(r.content).slice(0, 100)) + '…')}</p>
</div></a></article>`;
    }).join('')}</div></section>` : '';

    // Tags
    const tagsHtml = post.tags?.length ? `<div class="blog-tags">${post.tags.map(t => `<a href="/blogs?tag=${encodeURIComponent(t)}" class="blog-tag">#${esc(t)}</a>`).join('')}</div>` : '';

    // Share buttons
    const shareUrl = encodeURIComponent(canonical);
    const shareTitle = encodeURIComponent(post.title);

    const html = `${htmlHead({
      title: `${metaTitle} — PingChat Blog`,
      desc: metaDesc, canonical,
      ogTitle: metaTitle, ogDesc: metaDesc, ogImg: thumbUrl, ogType: 'article',
      jsonLd
    })}
<script type="application/ld+json">${JSON.stringify(breadcrumbLd)}</script>
<body>
${htmlHeader('blogs')}
<main class="blog-main">
<article class="blog-article pc-container" itemscope itemtype="https://schema.org/BlogPosting">
<meta itemprop="datePublished" content="${pubDate}"/>
<meta itemprop="dateModified" content="${modDate}"/>

<nav class="blog-breadcrumb" aria-label="Breadcrumb">
<a href="/">Home</a><span aria-hidden="true">›</span>
<a href="/blogs">Blog</a><span aria-hidden="true">›</span>
<span>${esc(post.title)}</span>
</nav>

<header class="blog-article__header">
${post.category ? `<span class="blog-card__cat">${esc(post.category)}</span>` : ''}
<h1 class="blog-article__title" itemprop="headline">${esc(post.title)}</h1>
<div class="blog-article__meta">
<span itemprop="author" itemscope itemtype="https://schema.org/Person">
<span itemprop="name">${esc(post.author_name || 'PingChat Team')}</span>
</span>
<span class="blog-card__dot">·</span>
<time datetime="${pubDate}">${fmtDate(post.published_at || post.created_at)}</time>
<span class="blog-card__dot">·</span>
<span>${rt} min read</span>
<span class="blog-card__dot">·</span>
<span>${(post.views || 0) + 1} views</span>
</div>
</header>

${post.thumbnail ? `<figure class="blog-article__hero-img">
<img src="${esc(post.thumbnail)}" alt="${esc(post.title)}" itemprop="image" loading="eager" width="1200" height="630"/>
</figure>` : ''}

<div class="blog-article__content" itemprop="articleBody">${post.content}</div>

${tagsHtml}

<div class="blog-share">
<span class="blog-share__label">Share this article:</span>
<a href="https://twitter.com/intent/tweet?url=${shareUrl}&text=${shareTitle}" target="_blank" rel="noopener noreferrer" class="blog-share__btn blog-share__btn--x" aria-label="Share on X">𝕏</a>
<a href="https://www.facebook.com/sharer/sharer.php?u=${shareUrl}" target="_blank" rel="noopener noreferrer" class="blog-share__btn blog-share__btn--fb" aria-label="Share on Facebook">f</a>
<a href="https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}" target="_blank" rel="noopener noreferrer" class="blog-share__btn blog-share__btn--li" aria-label="Share on LinkedIn">in</a>
<a href="https://api.whatsapp.com/send?text=${shareTitle}%20${shareUrl}" target="_blank" rel="noopener noreferrer" class="blog-share__btn blog-share__btn--wa" aria-label="Share on WhatsApp">W</a>
<button class="blog-share__btn blog-share__btn--copy" aria-label="Copy link" onclick="navigator.clipboard.writeText('${canonical}');this.textContent='✓';setTimeout(()=>this.textContent='🔗',2000)">🔗</button>
</div>

</article>
${relatedHtml}
</main>
${htmlFooter()}
</body></html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (e) { console.error('Blog SSR detail:', e); res.status(500).send('Server error'); }
});

// ═══════════════════════════════
// SITEMAP & ROBOTS
// ═══════════════════════════════

router.get('/sitemap.xml', async (req, res) => {
  try {
    const base = baseUrl(req);
    const posts = await BlogPost.find({ status: 'published' }).sort({ published_at: -1 }).lean();
    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${base}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>
<url><loc>${base}/blogs</loc><changefreq>daily</changefreq><priority>0.9</priority></url>
<url><loc>${base}/about</loc><changefreq>monthly</changefreq><priority>0.6</priority></url>
<url><loc>${base}/safety</loc><changefreq>monthly</changefreq><priority>0.5</priority></url>
<url><loc>${base}/privacy</loc><changefreq>monthly</changefreq><priority>0.4</priority></url>
<url><loc>${base}/terms</loc><changefreq>monthly</changefreq><priority>0.4</priority></url>`;
    for (const p of posts) {
      const lastmod = (p.updated_at || p.published_at || p.created_at || new Date()).toISOString().split('T')[0];
      xml += `\n<url><loc>${base}/blog/${p.slug}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`;
    }
    xml += '\n</urlset>';
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  } catch (e) { res.status(500).send('Error generating sitemap'); }
});

router.get('/robots.txt', (req, res) => {
  const base = baseUrl(req);
  res.setHeader('Content-Type', 'text/plain');
  res.send(`User-agent: *
Allow: /
Allow: /blogs
Allow: /blog/
Disallow: /api/
Disallow: /admin/
Disallow: /uploads/

Sitemap: ${base}/sitemap.xml`);
});

export default router;
