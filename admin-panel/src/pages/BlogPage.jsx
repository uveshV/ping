import { useState, useEffect, useCallback } from 'react';
import { blogApi } from '../services/api';
import { PageHeader, StatusBadge, Modal, DataTable } from '../components/ui';
import { useModal } from '../hooks/useAdmin';
import { Newspaper, Plus, Edit, Trash2, Eye, Globe, Upload } from 'lucide-react';

export default function BlogPage() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const editorModal = useModal();
  const [editPost, setEditPost] = useState({ title: '', slug: '', content: '', excerpt: '', thumbnail: '', category: '', seoTitle: '', seoDescription: '', tags: '', status: 'draft' });
  const [isEditing, setIsEditing] = useState(false);
  const [editId, setEditId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchPosts = useCallback(async () => {
    try {
      const data = await blogApi.getPosts();
      if (data.success) setPosts(data.posts || []);
    } catch (e) { console.error('Blog fetch:', e); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchPosts(); }, [fetchPosts]);

  const handleNew = () => {
    setErrorMsg('');
    setEditPost({ title: '', slug: '', content: '', excerpt: '', thumbnail: '', category: '', seoTitle: '', seoDescription: '', tags: '', status: 'draft' });
    setIsEditing(false);
    editorModal.open();
  };

  const handleEdit = (post) => {
    setErrorMsg('');
    setEditPost({
      title: post.title || '',
      slug: post.slug || '',
      content: post.content || '',
      excerpt: post.excerpt || '',
      thumbnail: post.thumbnail || '',
      category: post.category || '',
      seoTitle: post.seoTitle || '',
      seoDescription: post.seoDescription || '',
      tags: Array.isArray(post.tags) ? post.tags.join(', ') : post.tags || '',
      status: post.status || 'draft'
    });
    setIsEditing(true);
    setEditId(post.id);
    editorModal.open();
  };

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('thumbnail', file);
    try {
      const res = await blogApi.uploadThumbnail(formData);
      if (res.success) {
        setEditPost(p => ({ ...p, thumbnail: res.url }));
      }
    } catch (err) {
      alert('Upload failed: ' + err.message);
    }
  };

  const handleSave = async () => {
    try {
      setErrorMsg('');
      const payload = {
        ...editPost,
        tags: typeof editPost.tags === 'string'
          ? editPost.tags.split(',').map(t => t.trim()).filter(Boolean)
          : editPost.tags
      };
      if (isEditing) await blogApi.updatePost(editId, payload);
      else await blogApi.createPost(payload);
      editorModal.close();
      fetchPosts();
    } catch (e) {
      console.error('Save error:', e);
      setErrorMsg(e.data?.error || e.message || 'Failed to save post');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Are you sure you want to delete this blog post?')) return;
    try { await blogApi.deletePost(id); fetchPosts(); } catch (e) { console.error('Delete error:', e); }
  };

  const togglePublish = async (id) => {
    try { await blogApi.togglePublish(id); fetchPosts(); } catch (e) { console.error('Publish error:', e); }
  };

  const columns = [
    {
      header: 'Title',
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.thumbnail ? (
            <img src={r.thumbnail} alt="" className="w-10 h-7 object-cover rounded bg-surface-800" />
          ) : (
            <div className="w-10 h-7 rounded bg-surface-800 flex items-center justify-center text-[10px]">📝</div>
          )}
          <div>
            <p className="text-sm font-medium text-white">{r.title}</p>
            <p className="text-[10px] text-surface-500 font-mono">/{r.slug}</p>
          </div>
        </div>
      )
    },
    { header: 'Category', render: (r) => <span className="text-xs text-surface-300 font-medium">{r.category || 'Uncategorized'}</span> },
    { header: 'Author', render: (r) => <span className="text-xs text-surface-300">{r.author}</span> },
    { header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
    { header: 'Views', render: (r) => <span className="text-xs text-surface-300 flex items-center gap-1"><Eye className="w-3 h-3 text-surface-500" />{(r.views || 0).toLocaleString()}</span> },
    { header: 'Updated', render: (r) => <span className="text-xs text-surface-500">{new Date(r.updatedAt || r.createdAt).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span> },
    { header: 'Actions', render: (r) => (
      <div className="flex items-center gap-1">
        <button onClick={(e) => { e.stopPropagation(); handleEdit(r); }} className="p-1.5 rounded-lg hover:bg-brand-500/20 text-surface-500 hover:text-brand-400 transition-colors"><Edit className="w-3.5 h-3.5" /></button>
        <button onClick={(e) => { e.stopPropagation(); togglePublish(r.id); }} className="p-1.5 rounded-lg hover:bg-emerald-500/20 text-surface-500 hover:text-emerald-400 transition-colors"><Globe className="w-3.5 h-3.5" /></button>
        <button onClick={(e) => { e.stopPropagation(); handleDelete(r.id); }} className="p-1.5 rounded-lg hover:bg-red-500/20 text-surface-500 hover:text-red-400 transition-colors"><Trash2 className="w-3.5 h-3.5" /></button>
      </div>
    )},
  ];

  if (loading) return <div className="flex items-center justify-center h-64"><p className="text-sm text-surface-400 animate-pulse">Loading posts...</p></div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Blog / CMS" description="Create and manage blog content" icon={Newspaper} actions={<button onClick={handleNew} className="btn-glow flex items-center gap-2"><Plus className="w-4 h-4" /> New Post</button>} />
      <DataTable columns={columns} data={posts} />
      
      <Modal isOpen={editorModal.isOpen} onClose={editorModal.close} title={isEditing ? 'Edit Post' : 'New Post'} size="lg">
        <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-2">
          {errorMsg && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-xs text-red-400">
              {errorMsg}
            </div>
          )}
          
          <div>
            <label className="text-xs text-surface-400 mb-1 block">Title</label>
            <input
              value={editPost.title}
              onChange={e => {
                const newTitle = e.target.value;
                setEditPost(p => ({
                  ...p,
                  title: newTitle,
                  slug: isEditing ? p.slug : newTitle.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
                }));
              }}
              className="input-glass"
              placeholder="Post title..."
            />
          </div>
          
          <div>
            <label className="text-xs text-surface-400 mb-1 block">Slug</label>
            <input
              value={editPost.slug}
              onChange={e => setEditPost(p => ({ ...p, slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') }))}
              className="input-glass font-mono text-xs"
              placeholder="url-slug-here"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-surface-400 mb-1 block">Category</label>
              <select
                value={editPost.category}
                onChange={e => setEditPost(p => ({ ...p, category: e.target.value }))}
                className="input-glass text-xs"
              >
                <option value="">Select Category...</option>
                <option value="Online Safety">Online Safety</option>
                <option value="Random Video Chat">Random Video Chat</option>
                <option value="Omegle Alternatives">Omegle Alternatives</option>
                <option value="Internet Privacy">Internet Privacy</option>
                <option value="AI Moderation">AI Moderation</option>
                <option value="Online Communication">Online Communication</option>
                <option value="Video Chat Tips">Video Chat Tips</option>
                <option value="Anonymous Chatting">Anonymous Chatting</option>
                <option value="Moderation Technology">Moderation Technology</option>
              </select>
            </div>

            <div>
              <label className="text-xs text-surface-400 mb-1 block">Status</label>
              <select
                value={editPost.status}
                onChange={e => setEditPost(p => ({ ...p, status: e.target.value }))}
                className="input-glass text-xs"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs text-surface-400 mb-1 block">Thumbnail Image</label>
            <div className="flex items-center gap-3">
              {editPost.thumbnail && (
                <img src={editPost.thumbnail} alt="" className="w-16 h-10 object-cover rounded border border-surface-850" />
              )}
              <input type="file" accept="image/*" onChange={handleUpload} className="hidden" id="thumbnail-upload" />
              <label htmlFor="thumbnail-upload" className="btn-ghost flex items-center gap-1 text-xs cursor-pointer py-2 px-3 rounded-lg border border-surface-800 hover:bg-surface-800 hover:text-white transition-colors">
                <Upload className="w-3.5 h-3.5" /> Upload Image
              </label>
              <input
                value={editPost.thumbnail}
                onChange={e => setEditPost(p => ({ ...p, thumbnail: e.target.value }))}
                className="input-glass text-xs flex-1 font-mono"
                placeholder="Or paste absolute image URL..."
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-surface-400 mb-1 block">Excerpt</label>
            <input
              value={editPost.excerpt}
              onChange={e => setEditPost(p => ({ ...p, excerpt: e.target.value }))}
              className="input-glass text-xs"
              placeholder="Brief description summarizing the post (used for cards and meta description)..."
            />
          </div>

          <div>
            <label className="text-xs text-surface-400 mb-1 block">Content (HTML or plain text)</label>
            <textarea
              value={editPost.content}
              onChange={e => setEditPost(p => ({ ...p, content: e.target.value }))}
              className="input-glass h-48 resize-none font-mono text-xs"
              placeholder="Write your post content here (HTML supported)..."
            />
          </div>

          <div className="border-t border-surface-800/50 pt-4">
            <h4 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-3">SEO Fields (Google Indexing)</h4>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-surface-400 mb-1 block">Meta Title</label>
                <input
                  value={editPost.seoTitle}
                  onChange={e => setEditPost(p => ({ ...p, seoTitle: e.target.value }))}
                  className="input-glass text-xs"
                  placeholder="Custom title tag for Google (under 60 chars)"
                />
              </div>
              
              <div>
                <label className="text-xs text-surface-400 mb-1 block">Meta Description</label>
                <textarea
                  value={editPost.seoDescription}
                  onChange={e => setEditPost(p => ({ ...p, seoDescription: e.target.value }))}
                  className="input-glass h-16 resize-none text-xs"
                  placeholder="Search snippet description for search results (under 160 chars)"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs text-surface-400 mb-1 block">Tags (comma-separated)</label>
            <input
              value={editPost.tags}
              onChange={e => setEditPost(p => ({ ...p, tags: e.target.value }))}
              className="input-glass text-xs"
              placeholder="omega, omegle safety, random video chat tips"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button onClick={editorModal.close} className="btn-ghost">Cancel</button>
            <button onClick={handleSave} className="btn-glow">{isEditing ? 'Update' : 'Create'} Post</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
