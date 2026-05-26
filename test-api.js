/**
 * Lumina Blog — Automated API Verification Script
 * Run with: node test-api.js
 */

const BASE = 'http://localhost:5000/api';

async function req(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

let pass = 0, fail = 0;

function assert(label, condition, info = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${label}`);
    pass++;
  } else {
    console.error(`  ❌ FAIL: ${label} ${info}`);
    fail++;
  }
}

async function run() {
  console.log('\n════════════════════════════════════════');
  console.log('  Lumina Blog — API Verification Suite');
  console.log('════════════════════════════════════════\n');

  const ts = Date.now();
  const testUser = { username: `tester${ts}`, email: `test${ts}@lumina.dev`, password: 'TestPass123' };
  let token1, user1, postId, commentId;

  // ── 1. Auth ────────────────────────────────
  console.log('1️⃣  Authentication');

  // Register
  let r = await req('POST', '/auth/register', testUser);
  assert('Register new user (201)', r.status === 201);
  assert('Register returns token', !!r.data.token);
  assert('Register returns user object', !!r.data.user?.id);
  token1 = r.data.token;
  user1  = r.data.user;

  // Duplicate register
  r = await req('POST', '/auth/register', testUser);
  assert('Duplicate register is rejected (400)', r.status === 400);

  // Login
  r = await req('POST', '/auth/login', { email: testUser.email, password: testUser.password });
  assert('Login with correct credentials (200)', r.status === 200);
  assert('Login returns token', !!r.data.token);

  // Wrong password
  r = await req('POST', '/auth/login', { email: testUser.email, password: 'wrongpass' });
  assert('Login with wrong password is rejected (400)', r.status === 400);

  // Get profile
  r = await req('GET', '/auth/me', null, token1);
  assert('Get /me returns user (200)', r.status === 200);
  assert('/me returns correct username', r.data.username === testUser.username);

  // Unauthorized /me
  r = await req('GET', '/auth/me');
  assert('Get /me without token is rejected (401)', r.status === 401);

  // ── 2. Posts ───────────────────────────────
  console.log('\n2️⃣  Posts CRUD');

  // Create post
  const postData = { title: 'Test Article', content: 'This is the body of a test article.', category: 'Technology' };
  r = await req('POST', '/posts', postData, token1);
  assert('Create post with auth (201)', r.status === 201);
  assert('Post has title', r.data.title === postData.title);
  postId = r.data.id;

  // Create post without auth
  r = await req('POST', '/posts', postData);
  assert('Create post without auth is rejected (401)', r.status === 401);

  // Get all posts
  r = await req('GET', '/posts');
  assert('GET /posts returns array (200)', r.status === 200 && Array.isArray(r.data));
  assert('Created post appears in list', r.data.some(p => p.id === postId));

  // Get single post
  r = await req('GET', `/posts/${postId}`);
  assert('GET /posts/:id returns post (200)', r.status === 200);
  assert('Post has comments array', Array.isArray(r.data.comments));

  // Update post
  r = await req('PUT', `/posts/${postId}`, { title: 'Updated Title', content: 'Updated content here.', category: 'Design' }, token1);
  assert('PUT /posts/:id updates post (200)', r.status === 200);
  assert('Post title updated', r.data.title === 'Updated Title');

  // Get with category filter
  r = await req('GET', '/posts?category=Design');
  assert('Category filter works', r.status === 200 && Array.isArray(r.data));

  // Get with search
  r = await req('GET', '/posts?search=Updated');
  assert('Search filter works', r.status === 200 && Array.isArray(r.data));

  // ── 3. Comments ────────────────────────────
  console.log('\n3️⃣  Comments');

  // Post comment
  r = await req('POST', `/posts/${postId}/comments`, { content: 'Great article!' }, token1);
  assert('Create comment (201)', r.status === 201);
  assert('Comment has content', r.data.content === 'Great article!');
  commentId = r.data.id;

  // Post empty comment
  r = await req('POST', `/posts/${postId}/comments`, { content: '' }, token1);
  assert('Empty comment rejected (400)', r.status === 400);

  // Post comment without auth
  r = await req('POST', `/posts/${postId}/comments`, { content: 'Sneaky comment' });
  assert('Comment without auth rejected (401)', r.status === 401);

  // Delete comment
  r = await req('DELETE', `/comments/${commentId}`, null, token1);
  assert('Delete comment (200)', r.status === 200);

  // ── 4. Permissions ─────────────────────────
  console.log('\n4️⃣  Authorization & Permissions');

  // Register second user
  const user2Data = { username: `tester2${ts}`, email: `test2${ts}@lumina.dev`, password: 'TestPass456' };
  r = await req('POST', '/auth/register', user2Data);
  const token2 = r.data.token;

  // Second user cannot edit first user's post
  r = await req('PUT', `/posts/${postId}`, { title: 'Hijacked', content: 'Bad content', category: 'Technology' }, token2);
  assert('User cannot edit another user\'s post (403)', r.status === 403);

  // Second user cannot delete first user's post
  r = await req('DELETE', `/posts/${postId}`, null, token2);
  assert('User cannot delete another user\'s post (403)', r.status === 403);

  // ── 5. Cleanup ────────────────────────────
  console.log('\n5️⃣  Cleanup');
  r = await req('DELETE', `/posts/${postId}`, null, token1);
  assert('Original user can delete their own post (200)', r.status === 200);

  r = await req('GET', `/posts/${postId}`);
  assert('Deleted post returns 404', r.status === 404);

  // ── Summary ───────────────────────────────
  console.log('\n════════════════════════════════════════');
  const total = pass + fail;
  console.log(`  Results: ${pass}/${total} passed  |  ${fail} failed`);
  if (fail === 0) {
    console.log('  🎉 All tests passed! API is healthy.');
  } else {
    console.log('  ⚠️  Some tests failed. Check output above.');
    process.exit(1);
  }
  console.log('════════════════════════════════════════\n');
}

run().catch(err => {
  console.error('\n💥 Test suite crashed:', err.message);
  console.error('   Is the server running on port 5000?\n');
  process.exit(1);
});
