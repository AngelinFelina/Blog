const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { dbQuery, initDatabase } = require('./database');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'glassmorphic-super-secret-key-1337';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Authentication Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token.' });
    }
    req.user = user;
    next();
  });
}

// Slug generator helper
function slugify(text) {
  const clean = text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')           // Replace spaces with -
    .replace(/[^\w\-]+/g, '')       // Remove all non-word chars
    .replace(/\-\-+/g, '-')         // Replace multiple - with single -
    .replace(/^-+/, '')             // Trim - from start
    .replace(/-+$/, '');            // Trim - from end
  
  // Add a unique random suffix to ensure no collisions
  return `${clean}-${Math.random().toString(36).substring(2, 7)}`;
}

// ==========================================
// AUTHENTICATION ENDPOINTS
// ==========================================

// Register
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password, avatar_url } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Username, email, and password are required.' });
  }

  try {
    // Check if user already exists
    const existingUser = await dbQuery.get('SELECT * FROM users WHERE email = ? OR username = ?', [email, username]);
    if (existingUser) {
      return res.status(400).json({ error: 'Username or email already exists.' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    const finalAvatar = avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(username)}&background=6366f1&color=fff&size=128&bold=true`;

    // Insert user
    const result = await dbQuery.run(
      'INSERT INTO users (username, email, password_hash, avatar_url) VALUES (?, ?, ?, ?)',
      [username, email, hashedPassword, finalAvatar]
    );

    // Create JWT Token
    const userPayload = { id: result.id, username, email };
    const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '7d' });

    res.status(201).json({
      message: 'User registered successfully',
      token,
      user: {
        id: result.id,
        username,
        email,
        avatar_url: finalAvatar
      }
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'An error occurred during registration.' });
  }
});

// Login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    // Find user
    const user = await dbQuery.get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }

    // Compare password
    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(400).json({ error: 'Invalid email or password.' });
    }

    // Create JWT Token
    const userPayload = { id: user.id, username: user.username, email: user.email };
    const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatar_url: user.avatar_url
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'An error occurred during login.' });
  }
});

// Get Current User Profile
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await dbQuery.get('SELECT id, username, email, avatar_url, created_at FROM users WHERE id = ?', [req.user.id]);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    res.json(user);
  } catch (error) {
    console.error('Fetch user profile error:', error);
    res.status(500).json({ error: 'An error occurred fetching user profile.' });
  }
});

// ==========================================
// BLOG POST ENDPOINTS
// ==========================================

// Get All Posts
app.get('/api/posts', async (req, res) => {
  const { category, search } = req.query;
  let sql = `
    SELECT p.id, p.author_id, p.title, p.slug, p.category, p.cover_image, p.created_at, p.updated_at,
           u.username as author_name, u.avatar_url as author_avatar,
           (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) as comments_count,
           SUBSTR(p.content, 1, 180) as excerpt
    FROM posts p
    JOIN users u ON p.author_id = u.id
  `;
  const params = [];
  const clauses = [];

  if (category) {
    clauses.push('p.category = ?');
    params.push(category);
  }

  if (search) {
    clauses.push('(p.title LIKE ? OR p.content LIKE ? OR u.username LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  if (clauses.length > 0) {
    sql += ' WHERE ' + clauses.join(' AND ');
  }

  sql += ' ORDER BY p.created_at DESC';

  try {
    const posts = await dbQuery.all(sql, params);
    res.json(posts);
  } catch (error) {
    console.error('Fetch posts error:', error);
    res.status(500).json({ error: 'An error occurred while fetching posts.' });
  }
});

// Get Single Post (with full comments)
app.get('/api/posts/:id', async (req, res) => {
  const postId = req.params.id;

  try {
    // Get post details
    const post = await dbQuery.get(`
      SELECT p.*, u.username as author_name, u.avatar_url as author_avatar
      FROM posts p
      JOIN users u ON p.author_id = u.id
      WHERE p.id = ?
    `, [postId]);

    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    // Get comments for this post
    const comments = await dbQuery.all(`
      SELECT c.*, u.username as author_name, u.avatar_url as author_avatar
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.post_id = ?
      ORDER BY c.created_at DESC
    `, [postId]);

    res.json({ post, comments });
  } catch (error) {
    console.error('Fetch single post error:', error);
    res.status(500).json({ error: 'An error occurred while fetching the post.' });
  }
});

// Create Post
app.post('/api/posts', authenticateToken, async (req, res) => {
  const { title, content, category, cover_image } = req.body;

  if (!title || !content || !category) {
    return res.status(400).json({ error: 'Title, content, and category are required.' });
  }

  const slug = slugify(title);
  const authorId = req.user.id;
  const finalCoverImage = cover_image || `https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop`; // Beautiful default modern cover

  try {
    const result = await dbQuery.run(
      'INSERT INTO posts (author_id, title, slug, content, category, cover_image) VALUES (?, ?, ?, ?, ?, ?)',
      [authorId, title, slug, content, category, finalCoverImage]
    );

    const newPost = await dbQuery.get(`
      SELECT p.*, u.username as author_name, u.avatar_url as author_avatar
      FROM posts p
      JOIN users u ON p.author_id = u.id
      WHERE p.id = ?
    `, [result.id]);

    res.status(201).json(newPost);
  } catch (error) {
    console.error('Create post error:', error);
    res.status(500).json({ error: 'An error occurred while creating the post.' });
  }
});

// Update Post
app.put('/api/posts/:id', authenticateToken, async (req, res) => {
  const postId = req.params.id;
  const { title, content, category, cover_image } = req.body;

  if (!title || !content || !category) {
    return res.status(400).json({ error: 'Title, content, and category are required.' });
  }

  try {
    // Check if post exists and user is author
    const post = await dbQuery.get('SELECT * FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Permission denied. You can only edit your own posts.' });
    }

    const slug = slugify(title);
    const finalCover = cover_image || post.cover_image;

    await dbQuery.run(
      'UPDATE posts SET title = ?, slug = ?, content = ?, category = ?, cover_image = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [title, slug, content, category, finalCover, postId]
    );

    const updatedPost = await dbQuery.get(`
      SELECT p.*, u.username as author_name, u.avatar_url as author_avatar
      FROM posts p
      JOIN users u ON p.author_id = u.id
      WHERE p.id = ?
    `, [postId]);

    res.json(updatedPost);
  } catch (error) {
    console.error('Update post error:', error);
    res.status(500).json({ error: 'An error occurred while updating the post.' });
  }
});

// Delete Post
app.delete('/api/posts/:id', authenticateToken, async (req, res) => {
  const postId = req.params.id;

  try {
    // Check if post exists and user is author
    const post = await dbQuery.get('SELECT * FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    if (post.author_id !== req.user.id) {
      return res.status(403).json({ error: 'Permission denied. You can only delete your own posts.' });
    }

    await dbQuery.run('DELETE FROM posts WHERE id = ?', [postId]);
    res.json({ message: 'Post deleted successfully.' });
  } catch (error) {
    console.error('Delete post error:', error);
    res.status(500).json({ error: 'An error occurred while deleting the post.' });
  }
});

// ==========================================
// COMMENTS ENDPOINTS
// ==========================================

// Create Comment
app.post('/api/posts/:id/comments', authenticateToken, async (req, res) => {
  const postId = req.params.id;
  const { content } = req.body;
  const authorId = req.user.id;

  if (!content) {
    return res.status(400).json({ error: 'Comment content cannot be empty.' });
  }

  try {
    // Check if post exists
    const post = await dbQuery.get('SELECT id FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found.' });
    }

    // Insert comment
    const result = await dbQuery.run(
      'INSERT INTO comments (post_id, author_id, content) VALUES (?, ?, ?)',
      [postId, authorId, content]
    );

    const newComment = await dbQuery.get(`
      SELECT c.*, u.username as author_name, u.avatar_url as author_avatar
      FROM comments c
      JOIN users u ON c.author_id = u.id
      WHERE c.id = ?
    `, [result.id]);

    res.status(201).json(newComment);
  } catch (error) {
    console.error('Create comment error:', error);
    res.status(500).json({ error: 'An error occurred while posting comment.' });
  }
});

// Delete Comment
app.delete('/api/comments/:id', authenticateToken, async (req, res) => {
  const commentId = req.params.id;
  const userId = req.user.id;

  try {
    // Check if comment exists
    const comment = await dbQuery.get(`
      SELECT c.*, p.author_id as post_author_id
      FROM comments c
      JOIN posts p ON c.post_id = p.id
      WHERE c.id = ?
    `, [commentId]);

    if (!comment) {
      return res.status(404).json({ error: 'Comment not found.' });
    }

    // Only comment author OR post author can delete the comment
    if (comment.author_id !== userId && comment.post_author_id !== userId) {
      return res.status(403).json({ error: 'Permission denied. You can only delete your own comments or comments on your own post.' });
    }

    await dbQuery.run('DELETE FROM comments WHERE id = ?', [commentId]);
    res.json({ message: 'Comment deleted successfully.' });
  } catch (error) {
    console.error('Delete comment error:', error);
    res.status(500).json({ error: 'An error occurred while deleting comment.' });
  }
});

// Wildcard routing to serve our beautiful SPA (Single Page Application) for any non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server and Database
async function startServer() {
  await initDatabase();
  app.listen(PORT, () => {
    console.log(`==================================================`);
    console.log(`⚡️ Antigravity Glassmorphic Blog API Server running`);
    console.log(`⚡️ Local URL: http://localhost:${PORT}`);
    console.log(`==================================================`);
  });
}

startServer();
