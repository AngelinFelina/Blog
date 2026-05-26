/* =============================================
   LUMINA BLOG — SPA Application Logic
   ============================================= */

'use strict';

// ─────────────────────────────────────────────
// CONSTANTS & CONFIG
// ─────────────────────────────────────────────
const API_BASE = '/api';
const CATEGORIES = ['All', 'Technology', 'Design', 'Science', 'Life', 'Code', 'Business'];

// ─────────────────────────────────────────────
// STATE MANAGEMENT
// ─────────────────────────────────────────────
const State = {
  user: null,
  token: null,
  currentView: 'home',
  currentPostId: null,
  activeCategory: 'All',
  searchQuery: '',
  posts: [],
  currentPost: null,
  currentComments: [],
  editingPostId: null,

  init() {
    const stored = localStorage.getItem('lumina_token');
    const storedUser = localStorage.getItem('lumina_user');
    if (stored && storedUser) {
      this.token = stored;
      try { this.user = JSON.parse(storedUser); } catch (e) { this.logout(); }
    }
  },

  login(token, user) {
    this.token = token;
    this.user = user;
    localStorage.setItem('lumina_token', token);
    localStorage.setItem('lumina_user', JSON.stringify(user));
  },

  logout() {
    this.token = null;
    this.user = null;
    localStorage.removeItem('lumina_token');
    localStorage.removeItem('lumina_user');
  },

  isAuthenticated() {
    return !!this.token;
  }
};

// ─────────────────────────────────────────────
// API HELPER
// ─────────────────────────────────────────────
async function apiFetch(endpoint, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (State.token) headers['Authorization'] = `Bearer ${State.token}`;

  const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ─────────────────────────────────────────────
// TOAST NOTIFICATIONS
// ─────────────────────────────────────────────
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${icons[type]}</span><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

// ─────────────────────────────────────────────
// UTILITIES
// ─────────────────────────────────────────────
function escapeHtml(str) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(str));
  return div.innerHTML;
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function timeAgo(dateStr) {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now - date;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr  = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr  / 24);
  if (diffDay > 30) return formatDate(dateStr);
  if (diffDay > 0) return `${diffDay}d ago`;
  if (diffHr  > 0) return `${diffHr}h ago`;
  if (diffMin > 0) return `${diffMin}m ago`;
  return 'just now';
}

function estimateReadTime(content) {
  const wpm = 200;
  const words = (content || '').trim().split(/\s+/).length;
  const mins = Math.max(1, Math.ceil(words / wpm));
  return `${mins} min read`;
}

function getCategoryColor(cat) {
  const map = {
    Technology: '#6366f1', Design: '#ec4899', Science: '#06b6d4',
    Life: '#10b981', Code: '#f59e0b', Business: '#8b5cf6'
  };
  return map[cat] || '#6366f1';
}

// ─────────────────────────────────────────────
// NAVBAR RENDERER
// ─────────────────────────────────────────────
function renderNav() {
  const authEl = document.getElementById('nav-auth');
  const homeBtn = document.getElementById('nav-home');
  const writeBtn = document.getElementById('nav-write');

  if (State.isAuthenticated()) {
    authEl.innerHTML = `
      <div class="nav-user">
        <span class="nav-username">${escapeHtml(State.user.username)}</span>
        <img class="nav-avatar" src="${escapeHtml(State.user.avatar_url || '')}" alt="${escapeHtml(State.user.username)}" />
        <button class="btn btn-ghost btn-sm" id="nav-profile-btn">Profile</button>
        <button class="btn btn-ghost btn-sm" id="nav-logout-btn">Sign Out</button>
      </div>
    `;
    document.getElementById('nav-logout-btn').addEventListener('click', handleLogout);
    document.getElementById('nav-profile-btn').addEventListener('click', () => navigateTo('profile'));
  } else {
    authEl.innerHTML = `
      <button class="btn btn-ghost btn-sm" id="nav-login-btn">Sign In</button>
      <button class="btn btn-primary btn-sm" id="nav-register-btn">Get Started</button>
    `;
    document.getElementById('nav-login-btn').addEventListener('click', () => openAuthModal('login'));
    document.getElementById('nav-register-btn').addEventListener('click', () => openAuthModal('register'));
  }

  // Nav active states
  [homeBtn, writeBtn].forEach(b => b.classList.remove('active'));
  if (State.currentView === 'home') homeBtn.classList.add('active');
  if (State.currentView === 'editor') writeBtn.classList.add('active');

  // Nav click handlers
  homeBtn.onclick = () => navigateTo('home');
  writeBtn.onclick = () => {
    if (!State.isAuthenticated()) { openAuthModal('login'); return; }
    State.editingPostId = null;
    navigateTo('editor');
  };

  // Scroll shadow
  window.addEventListener('scroll', () => {
    const nav = document.getElementById('navbar');
    nav.classList.toggle('scrolled', window.scrollY > 10);
  }, { passive: true });
}

// ─────────────────────────────────────────────
// ROUTER
// ─────────────────────────────────────────────
function navigateTo(view, postId = null) {
  State.currentView = view;
  State.currentPostId = postId;
  renderNav();
  renderView();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderView() {
  const shell = document.getElementById('app-shell');
  shell.innerHTML = '';

  switch (State.currentView) {
    case 'home':    renderHome(shell);   break;
    case 'post':    renderPost(shell);   break;
    case 'editor':  renderEditor(shell); break;
    case 'profile': renderProfile(shell); break;
    default:        renderHome(shell);
  }
}

// ─────────────────────────────────────────────
// HOME VIEW
// ─────────────────────────────────────────────
async function renderHome(shell) {
  shell.innerHTML = `
    <section class="hero">
      <div class="hero-eyebrow">✦ The Modern Writing Platform</div>
      <h1 class="hero-title">
        Ideas that <span>Illuminate</span><br/>the World
      </h1>
      <p class="hero-subtitle">
        Discover insightful articles from passionate writers across tech, design, science, and beyond.
      </p>
      <div class="search-wrap">
        <span class="search-icon">🔍</span>
        <input
          type="search"
          id="search-input"
          class="search-input"
          placeholder="Search articles, topics, authors…"
          value="${escapeHtml(State.searchQuery)}"
          aria-label="Search blog posts"
        />
      </div>
      <div class="category-chips" id="category-chips" role="group" aria-label="Filter by category">
        ${CATEGORIES.map(cat => `
          <button class="chip ${State.activeCategory === cat ? 'active' : ''}"
            data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>
        `).join('')}
      </div>
    </section>

    <div class="page-container">
      <div class="posts-section-header">
        <h2 class="section-title">
          ${State.activeCategory === 'All' && !State.searchQuery ? 'Latest Articles' : 'Results'}
        </h2>
        ${State.isAuthenticated() ? `
          <button class="btn btn-primary btn-sm" id="write-btn-inline">
            ✦ Write Article
          </button>
        ` : ''}
      </div>
      <div id="posts-grid-wrap">
        <div class="loader-wrap"><div class="spinner"></div><p class="text-muted">Loading articles…</p></div>
      </div>
    </div>
  `;

  // Events
  const searchInput = document.getElementById('search-input');
  let debounceTimer;
  searchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      State.searchQuery = e.target.value.trim();
      loadAndRenderPosts();
    }, 350);
  });

  document.getElementById('category-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('.chip');
    if (!btn) return;
    State.activeCategory = btn.dataset.cat;
    // Re-render chips active state
    document.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.cat === State.activeCategory));
    loadAndRenderPosts();
  });

  const writeInline = document.getElementById('write-btn-inline');
  if (writeInline) {
    writeInline.addEventListener('click', () => {
      State.editingPostId = null;
      navigateTo('editor');
    });
  }

  await loadAndRenderPosts();
}

async function loadAndRenderPosts() {
  const wrap = document.getElementById('posts-grid-wrap');
  if (!wrap) return;

  wrap.innerHTML = `<div class="loader-wrap"><div class="spinner"></div><p class="text-muted">Loading…</p></div>`;

  try {
    const params = new URLSearchParams();
    if (State.activeCategory && State.activeCategory !== 'All') params.set('category', State.activeCategory);
    if (State.searchQuery) params.set('search', State.searchQuery);

    const posts = await apiFetch(`/posts?${params}`);
    State.posts = posts;

    if (!posts || posts.length === 0) {
      wrap.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📝</div>
          <div class="empty-title">No articles found</div>
          <p class="empty-msg">${State.searchQuery ? 'Try a different search term.' : 'Be the first to write something!'}</p>
          ${State.isAuthenticated() ? `<button class="btn btn-primary" id="empty-write-btn">✦ Write First Article</button>` : `<button class="btn btn-primary" id="empty-signin-btn">Sign In to Write</button>`}
        </div>
      `;
      document.getElementById('empty-write-btn')?.addEventListener('click', () => navigateTo('editor'));
      document.getElementById('empty-signin-btn')?.addEventListener('click', () => openAuthModal('login'));
      return;
    }

    wrap.innerHTML = `<div class="posts-grid" id="posts-grid">${posts.map(renderPostCard).join('')}</div>`;

    // Card click events
    document.getElementById('posts-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.post-card');
      if (card) navigateTo('post', card.dataset.id);
    });

  } catch (err) {
    wrap.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">⚠️</div>
        <div class="empty-title">Failed to load articles</div>
        <p class="empty-msg">${escapeHtml(err.message)}</p>
        <button class="btn btn-ghost" onclick="loadAndRenderPosts()">Retry</button>
      </div>
    `;
  }
}

function renderPostCard(post) {
  const catColor = getCategoryColor(post.category);
  return `
    <article class="glass-card post-card" data-id="${post.id}" role="article" tabindex="0"
      aria-label="Post: ${escapeHtml(post.title)}">
      <div class="post-card-cover-wrap">
        <img
          class="post-card-cover"
          src="${escapeHtml(post.cover_image || '')}"
          alt="${escapeHtml(post.title)}"
          loading="lazy"
          onerror="this.style.background='linear-gradient(135deg,#1e1b4b,#312e81)';this.style.minHeight='200px';this.removeAttribute('src')"
        />
        <div class="post-card-cover-overlay"></div>
      </div>
      <div class="post-card-body">
        <span class="post-card-category" style="color:${catColor};border-color:${catColor}33;background:${catColor}18">
          ${escapeHtml(post.category)}
        </span>
        <h3 class="post-card-title">${escapeHtml(post.title)}</h3>
        <p class="post-card-excerpt">${escapeHtml((post.excerpt || '').replace(/\n/g, ' '))}</p>
        <div class="post-card-footer">
          <div class="post-card-author">
            <img class="post-card-avatar" src="${escapeHtml(post.author_avatar || '')}" alt="${escapeHtml(post.author_name)}" />
            <span class="post-card-author-name">${escapeHtml(post.author_name)}</span>
          </div>
          <div class="post-card-meta">
            <span>💬 ${post.comments_count || 0}</span>
            <span>🕐 ${timeAgo(post.created_at)}</span>
          </div>
        </div>
      </div>
    </article>
  `;
}

// ─────────────────────────────────────────────
// POST DETAIL VIEW
// ─────────────────────────────────────────────
async function renderPost(shell) {
  shell.innerHTML = `<div class="loader-wrap"><div class="spinner"></div><p class="text-muted">Loading article…</p></div>`;

  try {
    const { post, comments } = await apiFetch(`/posts/${State.currentPostId}`);
    State.currentPost = post;
    State.currentComments = comments || [];

    const isAuthor = State.isAuthenticated() && State.user.id === post.author_id;
    const catColor = getCategoryColor(post.category);

    shell.innerHTML = `
      <div class="post-detail">
        <button class="post-back-btn" id="back-btn" aria-label="Back to home">← Back</button>

        <img class="post-detail-cover" src="${escapeHtml(post.cover_image || '')}" alt="${escapeHtml(post.title)}"
          onerror="this.style.background='linear-gradient(135deg,#1e1b4b,#312e81)';this.removeAttribute('src')" />

        <span class="post-detail-category" style="color:${catColor};border-color:${catColor}44;background:${catColor}1a">
          📌 ${escapeHtml(post.category)}
        </span>

        <h1 class="post-detail-title">${escapeHtml(post.title)}</h1>

        <div class="post-detail-meta-row">
          <div class="post-detail-author">
            <img class="post-detail-avatar" src="${escapeHtml(post.author_avatar || '')}" alt="${escapeHtml(post.author_name)}" />
            <div class="post-detail-author-info">
              <div class="author-name">${escapeHtml(post.author_name)}</div>
              <div class="post-date">
                ${formatDate(post.created_at)}
                ${post.updated_at !== post.created_at ? ' · Updated ' + formatDate(post.updated_at) : ''}
                · ${estimateReadTime(post.content)}
              </div>
            </div>
          </div>
          <div class="post-detail-actions">
            ${isAuthor ? `
              <button class="btn btn-ghost btn-sm" id="edit-post-btn">✏️ Edit</button>
              <button class="btn btn-danger btn-sm" id="delete-post-btn">🗑 Delete</button>
            ` : ''}
          </div>
        </div>

        <div class="post-content">${escapeHtml(post.content)}</div>

        <div class="comments-section">
          <h2 class="comments-header">
            Comments
            <span class="comments-count-badge">${State.currentComments.length}</span>
          </h2>

          ${State.isAuthenticated() ? `
            <div class="glass-card comment-form">
              <div class="comment-form-title">Share your thoughts</div>
              <textarea
                id="comment-textarea"
                class="comment-textarea"
                placeholder="Write a thoughtful comment…"
                rows="4"
                aria-label="Write a comment"
              ></textarea>
              <div class="comment-form-row">
                <button class="btn btn-primary" id="submit-comment-btn">Post Comment</button>
              </div>
            </div>
          ` : `
            <div class="glass-card comment-form" style="text-align:center;padding:24px">
              <p class="text-muted" style="margin-bottom:16px">Sign in to join the discussion</p>
              <button class="btn btn-primary" id="signin-to-comment-btn">Sign In to Comment</button>
            </div>
          `}

          <div id="comments-list">
            ${renderCommentsList(State.currentComments, post.author_id)}
          </div>
        </div>
      </div>
    `;

    // Back button
    document.getElementById('back-btn').addEventListener('click', () => navigateTo('home'));

    // Author post actions
    if (isAuthor) {
      document.getElementById('edit-post-btn').addEventListener('click', () => {
        State.editingPostId = post.id;
        navigateTo('editor');
      });

      document.getElementById('delete-post-btn').addEventListener('click', async () => {
        if (!confirm('Are you sure you want to permanently delete this article?')) return;
        try {
          await apiFetch(`/posts/${post.id}`, { method: 'DELETE' });
          showToast('Article deleted.', 'success');
          navigateTo('home');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    // Comment submission
    document.getElementById('submit-comment-btn')?.addEventListener('click', handleCommentSubmit);
    document.getElementById('signin-to-comment-btn')?.addEventListener('click', () => openAuthModal('login'));

    // Comment delete events (event delegation)
    document.getElementById('comments-list').addEventListener('click', handleCommentDelete);

  } catch (err) {
    shell.innerHTML = `
      <div class="post-detail">
        <button class="post-back-btn" id="back-btn">← Back</button>
        <div class="empty-state" style="margin-top:40px">
          <div class="empty-icon">⚠️</div>
          <div class="empty-title">Could not load article</div>
          <p class="empty-msg">${escapeHtml(err.message)}</p>
        </div>
      </div>
    `;
    document.getElementById('back-btn').addEventListener('click', () => navigateTo('home'));
  }
}

function renderCommentsList(comments, postAuthorId) {
  if (!comments || comments.length === 0) {
    return `
      <div class="empty-state" style="padding: 40px 0">
        <div class="empty-icon" style="font-size:2rem">💬</div>
        <p class="empty-msg">No comments yet. Be the first!</p>
      </div>
    `;
  }
  return comments.map(c => renderCommentCard(c, postAuthorId)).join('');
}

function renderCommentCard(comment, postAuthorId) {
  const canDelete = State.isAuthenticated() &&
    (State.user.id === comment.author_id || State.user.id === postAuthorId);

  return `
    <div class="glass-card comment-card" data-comment-id="${comment.id}">
      <div class="comment-card-header">
        <div class="comment-author">
          <img class="comment-avatar" src="${escapeHtml(comment.author_avatar || '')}" alt="${escapeHtml(comment.author_name)}" />
          <div>
            <div class="comment-author-name">${escapeHtml(comment.author_name)}</div>
            <div class="comment-date">${timeAgo(comment.created_at)}</div>
          </div>
        </div>
        ${canDelete ? `
          <button class="btn btn-icon btn-ghost delete-comment-btn"
            data-comment-id="${comment.id}" aria-label="Delete comment" title="Delete comment">
            🗑
          </button>
        ` : ''}
      </div>
      <div class="comment-content">${escapeHtml(comment.content)}</div>
    </div>
  `;
}

async function handleCommentSubmit() {
  const textarea = document.getElementById('comment-textarea');
  const content = textarea?.value?.trim();
  if (!content) { showToast('Comment cannot be empty.', 'error'); return; }

  const btn = document.getElementById('submit-comment-btn');
  btn.disabled = true;
  btn.textContent = 'Posting…';

  try {
    const newComment = await apiFetch(`/posts/${State.currentPostId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content })
    });
    textarea.value = '';

    // Optimistically add new comment to list
    State.currentComments.unshift(newComment);
    const commentsList = document.getElementById('comments-list');
    const postAuthorId = State.currentPost?.author_id;
    commentsList.innerHTML = renderCommentsList(State.currentComments, postAuthorId);
    commentsList.addEventListener('click', handleCommentDelete);

    // Update badge count
    const badge = document.querySelector('.comments-count-badge');
    if (badge) badge.textContent = State.currentComments.length;

    showToast('Comment posted!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Post Comment';
  }
}

async function handleCommentDelete(e) {
  const btn = e.target.closest('.delete-comment-btn');
  if (!btn) return;

  const commentId = btn.dataset.commentId;
  if (!confirm('Delete this comment?')) return;

  try {
    await apiFetch(`/comments/${commentId}`, { method: 'DELETE' });
    State.currentComments = State.currentComments.filter(c => String(c.id) !== String(commentId));
    const postAuthorId = State.currentPost?.author_id;
    const commentsList = document.getElementById('comments-list');
    commentsList.innerHTML = renderCommentsList(State.currentComments, postAuthorId);
    commentsList.addEventListener('click', handleCommentDelete);

    const badge = document.querySelector('.comments-count-badge');
    if (badge) badge.textContent = State.currentComments.length;

    showToast('Comment deleted.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ─────────────────────────────────────────────
// EDITOR VIEW (Create / Edit Post)
// ─────────────────────────────────────────────
async function renderEditor(shell) {
  let editPost = null;
  let loadingHtml = '';

  if (State.editingPostId) {
    shell.innerHTML = `<div class="loader-wrap"><div class="spinner"></div><p class="text-muted">Loading editor…</p></div>`;
    try {
      const { post } = await apiFetch(`/posts/${State.editingPostId}`);
      editPost = post;
    } catch (err) {
      shell.innerHTML = `<div class="post-detail"><div class="empty-state"><div class="empty-icon">⚠️</div><div class="empty-title">Failed to load post</div></div></div>`;
      return;
    }
  }

  const isEditing = !!editPost;
  const catOptions = CATEGORIES.filter(c => c !== 'All')
    .map(c => `<option value="${c}" ${editPost?.category === c ? 'selected' : ''}>${c}</option>`)
    .join('');

  shell.innerHTML = `
    <div class="editor-page">
      <div class="editor-header">
        <h1 class="editor-header-title text-gradient">
          ${isEditing ? '✏️ Edit Article' : '✦ New Article'}
        </h1>
        <p class="editor-header-sub">
          ${isEditing ? 'Update your article below.' : 'Write something brilliant. The world is reading.'}
        </p>
      </div>

      <form class="editor-form" id="editor-form" novalidate>
        <div class="form-group">
          <label class="form-label" for="post-title">Title</label>
          <input
            type="text"
            id="post-title"
            class="form-input title-input"
            placeholder="Your captivating title…"
            value="${escapeHtml(editPost?.title || '')}"
            required
            maxlength="200"
            aria-required="true"
          />
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
          <div class="form-group">
            <label class="form-label" for="post-category">Category</label>
            <select id="post-category" class="form-select" required aria-required="true">
              <option value="" disabled ${!editPost ? 'selected' : ''}>Select a category…</option>
              ${catOptions}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="post-cover">Cover Image URL <span class="text-muted">(optional)</span></label>
            <input
              type="url"
              id="post-cover"
              class="form-input"
              placeholder="https://images.unsplash.com/…"
              value="${escapeHtml(editPost?.cover_image || '')}"
            />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="post-content">
            Content
            <span class="reading-time-indicator" id="read-time-indicator">· ⏱ 1 min read</span>
          </label>
          <textarea
            id="post-content"
            class="form-textarea"
            placeholder="Tell your story…"
            required
            aria-required="true"
          >${escapeHtml(editPost?.content || '')}</textarea>
        </div>

        <div class="editor-actions">
          <button type="button" class="btn btn-ghost" id="editor-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary" id="editor-submit-btn">
            ${isEditing ? '💾 Save Changes' : '🚀 Publish Article'}
          </button>
        </div>
      </form>
    </div>
  `;

  // Reading time update
  const contentEl = document.getElementById('post-content');
  const rtIndicator = document.getElementById('read-time-indicator');

  function updateReadTime() {
    rtIndicator.textContent = `· ⏱ ${estimateReadTime(contentEl.value)}`;
  }
  contentEl.addEventListener('input', updateReadTime);
  updateReadTime();

  // Cancel
  document.getElementById('editor-cancel-btn').addEventListener('click', () => {
    if (isEditing) {
      navigateTo('post', State.editingPostId);
    } else {
      navigateTo('home');
    }
  });

  // Form submit
  document.getElementById('editor-form').addEventListener('submit', handleEditorSubmit);
}

async function handleEditorSubmit(e) {
  e.preventDefault();

  const title    = document.getElementById('post-title').value.trim();
  const category = document.getElementById('post-category').value;
  const cover    = document.getElementById('post-cover').value.trim();
  const content  = document.getElementById('post-content').value.trim();
  const btn      = document.getElementById('editor-submit-btn');

  if (!title) { showToast('Please enter a title.', 'error'); return; }
  if (!category) { showToast('Please select a category.', 'error'); return; }
  if (!content || content.length < 10) { showToast('Content is too short.', 'error'); return; }

  btn.disabled = true;
  btn.textContent = State.editingPostId ? 'Saving…' : 'Publishing…';

  const body = { title, category, content };
  if (cover) body.cover_image = cover;

  try {
    let result;
    if (State.editingPostId) {
      result = await apiFetch(`/posts/${State.editingPostId}`, {
        method: 'PUT',
        body: JSON.stringify(body)
      });
      showToast('Article updated!', 'success');
      State.editingPostId = null;
      navigateTo('post', result.id);
    } else {
      result = await apiFetch('/posts', {
        method: 'POST',
        body: JSON.stringify(body)
      });
      showToast('Article published! 🎉', 'success');
      navigateTo('post', result.id);
    }
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = State.editingPostId ? '💾 Save Changes' : '🚀 Publish Article';
  }
}

// ─────────────────────────────────────────────
// PROFILE VIEW
// ─────────────────────────────────────────────
async function renderProfile(shell) {
  if (!State.isAuthenticated()) { navigateTo('home'); return; }

  shell.innerHTML = `<div class="loader-wrap"><div class="spinner"></div><p class="text-muted">Loading profile…</p></div>`;

  try {
    // Load user's posts
    const posts = await apiFetch('/posts');
    const myPosts = posts.filter(p => p.author_id === State.user.id);
    const totalComments = myPosts.reduce((s, p) => s + (p.comments_count || 0), 0);

    shell.innerHTML = `
      <div class="page-container">
        <div class="glass-card profile-header">
          <img class="profile-avatar-large" src="${escapeHtml(State.user.avatar_url || '')}" alt="${escapeHtml(State.user.username)}" />
          <div class="profile-info">
            <div class="profile-username">${escapeHtml(State.user.username)}</div>
            <div class="profile-email">${escapeHtml(State.user.email)}</div>
            <div class="profile-stats">
              <div class="profile-stat">
                <div class="stat-number">${myPosts.length}</div>
                <div class="stat-label">Articles</div>
              </div>
              <div class="profile-stat">
                <div class="stat-number">${totalComments}</div>
                <div class="stat-label">Comments Received</div>
              </div>
            </div>
          </div>
        </div>

        <div class="posts-section-header" style="margin-top: 40px">
          <h2 class="section-title">Your Articles</h2>
          <button class="btn btn-primary btn-sm" id="profile-write-btn">✦ Write New</button>
        </div>

        <div id="profile-posts-wrap">
          ${myPosts.length === 0 ? `
            <div class="empty-state">
              <div class="empty-icon">📝</div>
              <div class="empty-title">No articles yet</div>
              <p class="empty-msg">Write your first article and share it with the world.</p>
              <button class="btn btn-primary" id="profile-empty-write-btn">✦ Start Writing</button>
            </div>
          ` : `
            <div class="posts-grid">${myPosts.map(renderPostCard).join('')}</div>
          `}
        </div>
      </div>
    `;

    document.getElementById('profile-write-btn')?.addEventListener('click', () => { State.editingPostId = null; navigateTo('editor'); });
    document.getElementById('profile-empty-write-btn')?.addEventListener('click', () => { State.editingPostId = null; navigateTo('editor'); });

    document.querySelector('#profile-posts-wrap .posts-grid')?.addEventListener('click', (e) => {
      const card = e.target.closest('.post-card');
      if (card) navigateTo('post', card.dataset.id);
    });

  } catch (err) {
    shell.innerHTML = `
      <div class="page-container">
        <div class="empty-state">
          <div class="empty-icon">⚠️</div>
          <div class="empty-title">Failed to load profile</div>
          <p class="empty-msg">${escapeHtml(err.message)}</p>
        </div>
      </div>
    `;
  }
}

// ─────────────────────────────────────────────
// AUTH MODAL
// ─────────────────────────────────────────────
function openAuthModal(mode = 'login') {
  const overlay = document.getElementById('modal-overlay');
  const card = document.getElementById('modal-card');
  overlay.hidden = false;

  if (mode === 'login') {
    card.innerHTML = `
      <div class="modal-close-row">
        <button class="modal-close-btn" id="modal-close" aria-label="Close modal">✕</button>
      </div>
      <div class="modal-header">
        <span class="modal-logo">✦</span>
        <h2 class="modal-title">Welcome back</h2>
        <p class="modal-subtitle">Sign in to your Lumina account</p>
      </div>
      <form class="modal-form" id="login-form" novalidate>
        <div class="form-group">
          <label class="form-label" for="login-email">Email</label>
          <input type="email" id="login-email" class="form-input" placeholder="you@example.com" autocomplete="email" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="login-password">Password</label>
          <input type="password" id="login-password" class="form-input" placeholder="Your password" autocomplete="current-password" required />
        </div>
        <button type="submit" class="btn btn-primary" id="login-submit-btn" style="width:100%;justify-content:center">
          Sign In →
        </button>
      </form>
      <div class="modal-footer-text">
        Don't have an account? <button id="switch-to-register">Create one</button>
      </div>
    `;

    document.getElementById('login-form').addEventListener('submit', handleLogin);
    document.getElementById('switch-to-register').addEventListener('click', () => openAuthModal('register'));
  } else {
    card.innerHTML = `
      <div class="modal-close-row">
        <button class="modal-close-btn" id="modal-close" aria-label="Close modal">✕</button>
      </div>
      <div class="modal-header">
        <span class="modal-logo">✦</span>
        <h2 class="modal-title">Join Lumina</h2>
        <p class="modal-subtitle">Create your account and start writing</p>
      </div>
      <form class="modal-form" id="register-form" novalidate>
        <div class="form-group">
          <label class="form-label" for="reg-username">Username</label>
          <input type="text" id="reg-username" class="form-input" placeholder="yourname" autocomplete="username" required maxlength="30" />
        </div>
        <div class="form-group">
          <label class="form-label" for="reg-email">Email</label>
          <input type="email" id="reg-email" class="form-input" placeholder="you@example.com" autocomplete="email" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="reg-password">Password</label>
          <input type="password" id="reg-password" class="form-input" placeholder="Min. 6 characters" autocomplete="new-password" required minlength="6" />
        </div>
        <button type="submit" class="btn btn-primary" id="register-submit-btn" style="width:100%;justify-content:center">
          Create Account →
        </button>
      </form>
      <div class="modal-footer-text">
        Already have an account? <button id="switch-to-login">Sign in</button>
      </div>
    `;

    document.getElementById('register-form').addEventListener('submit', handleRegister);
    document.getElementById('switch-to-login').addEventListener('click', () => openAuthModal('login'));
  }

  document.getElementById('modal-close').addEventListener('click', closeAuthModal);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeAuthModal(); });

  // Focus first input
  setTimeout(() => card.querySelector('input')?.focus(), 50);
}

function closeAuthModal() {
  document.getElementById('modal-overlay').hidden = true;
}

async function handleLogin(e) {
  e.preventDefault();
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const btn      = document.getElementById('login-submit-btn');

  if (!email || !password) { showToast('Please fill in all fields.', 'error'); return; }

  btn.disabled = true;
  btn.textContent = 'Signing in…';

  try {
    const { token, user } = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    State.login(token, user);
    closeAuthModal();
    showToast(`Welcome back, ${user.username}! 👋`, 'success');
    renderNav();
    renderView();
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Sign In →';
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const username = document.getElementById('reg-username').value.trim();
  const email    = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const btn      = document.getElementById('register-submit-btn');

  if (!username || !email || !password) { showToast('Please fill in all fields.', 'error'); return; }
  if (password.length < 6) { showToast('Password must be at least 6 characters.', 'error'); return; }
  if (!/^[a-zA-Z0-9_]+$/.test(username)) { showToast('Username can only contain letters, numbers, and underscores.', 'error'); return; }

  btn.disabled = true;
  btn.textContent = 'Creating account…';

  try {
    const { token, user } = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, email, password })
    });
    State.login(token, user);
    closeAuthModal();
    showToast(`Welcome to Lumina, ${user.username}! ✨`, 'success');
    renderNav();
    renderView();
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Create Account →';
  }
}

function handleLogout() {
  State.logout();
  showToast('Signed out successfully.', 'info');
  navigateTo('home');
}

// ─────────────────────────────────────────────
// LOGO LINK
// ─────────────────────────────────────────────
document.getElementById('nav-logo-link').addEventListener('click', (e) => {
  e.preventDefault();
  navigateTo('home');
});

// ─────────────────────────────────────────────
// BOOTSTRAP
// ─────────────────────────────────────────────
State.init();
renderNav();
renderView();
