/**
 * Family Tree — family-tree.js
 * Senior Developer Implementation
 * Full canvas-based, pan/zoom, Farsi-aware family tree renderer
 */

const FamilyTree = (() => {

  /* ─── State ──────────────────────────────────────────────── */
  let members    = [];   // { id, name, gender, birth, death, notes, parentId, spouseId }
  let nextId     = 1;
  let selected   = null; // selected member id

  // Canvas transform
  let scale      = 1;
  let offsetX    = 0;
  let offsetY    = 0;
  let isPanning  = false;
  let panStart   = { x: 0, y: 0 };
  let lastOffset = { x: 0, y: 0 };

  // Layout cache
  let nodePositions = {}; // id → {x, y}

  const NODE_W  = 148;
  const NODE_H  = 64;
  const GAP_X   = 36;
  const GAP_Y   = 110;

  /* ─── Canvas Setup ───────────────────────────────────────── */
  const canvas = document.getElementById('tree-canvas');
  const ctx    = canvas.getContext('2d');

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width  = rect.width  * window.devicePixelRatio;
    canvas.height = rect.height * window.devicePixelRatio;
    canvas.style.width  = rect.width  + 'px';
    canvas.style.height = rect.height + 'px';
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    render();
  }

  window.addEventListener('resize', resizeCanvas);

  /* ─── Colors ─────────────────────────────────────────────── */
  const COLORS = {
    male:   { fill: '#3a2a14', stroke: '#c9a84c', glow: 'rgba(201,168,76,0.35)',  avatar: '#c9a84c' },
    female: { fill: '#3a1a22', stroke: '#e8a0b0', glow: 'rgba(232,160,176,0.35)', avatar: '#e8a0b0' },
    other:  { fill: '#14282c', stroke: '#a0c8d0', glow: 'rgba(160,200,208,0.35)', avatar: '#a0c8d0' },
  };

  const LEAF_COLORS = ['#1a4d35', '#1e5c3c', '#236843', '#2a7a4e', '#317d52'];

  /* ─── Tree Layout ────────────────────────────────────────── */
  function buildTree() {
    // Build parent→children map
    const childrenOf = {};
    const spouseOf   = {};
    members.forEach(m => {
      if (m.parentId) {
        if (!childrenOf[m.parentId]) childrenOf[m.parentId] = [];
        childrenOf[m.parentId].push(m.id);
      }
      if (m.spouseId) spouseOf[m.id] = m.spouseId;
    });

    // Roots = members without a parent
    const roots = members.filter(m => !m.parentId).map(m => m.id);

    nodePositions = {};
    if (!roots.length) return;

    // Recursive subtree width computation
    function subtreeWidth(id) {
      const children = childrenOf[id] || [];
      if (!children.length) return NODE_W;
      const total = children.reduce((s, cid) => s + subtreeWidth(cid), 0)
                    + GAP_X * (children.length - 1);
      return Math.max(NODE_W, total);
    }

    // Recursive position assignment
    function assignPos(id, x, y) {
      nodePositions[id] = { x, y };
      const children = childrenOf[id] || [];
      if (!children.length) return;
      const totalW = children.reduce((s, cid) => s + subtreeWidth(cid), 0)
                     + GAP_X * (children.length - 1);
      let cx = x - totalW / 2;
      children.forEach(cid => {
        const sw = subtreeWidth(cid);
        assignPos(cid, cx + sw / 2, y + GAP_Y);
        cx += sw + GAP_X;
      });
    }

    // Lay out roots side by side
    const rootSpacing = 220;
    const startX = ((roots.length - 1) * rootSpacing) / -2;
    roots.forEach((rid, i) => assignPos(rid, startX + i * rootSpacing, 60));
  }

  /* ─── Rendering ──────────────────────────────────────────── */
  function render() {
    const W = canvas.width  / window.devicePixelRatio;
    const H = canvas.height / window.devicePixelRatio;

    ctx.clearRect(0, 0, W, H);

    if (!members.length) return;

    buildTree();

    ctx.save();
    ctx.translate(offsetX + W / 2, offsetY + H / 4);
    ctx.scale(scale, scale);

    drawConnections();
    drawSpouseLinks();
    drawNodes();
    drawLeafDecorations();

    ctx.restore();

    updateUI();
  }

  /* ─── Draw Connections (parent→child) ───────────────────── */
  function drawConnections() {
    members.forEach(m => {
      if (!m.parentId) return;
      const from = nodePositions[m.parentId];
      const to   = nodePositions[m.id];
      if (!from || !to) return;

      const fx = from.x, fy = from.y + NODE_H / 2;
      const tx = to.x,   ty = to.y   - NODE_H / 2;
      const my = (fy + ty) / 2;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.bezierCurveTo(fx, my, tx, my, tx, ty);

      // Gradient trunk→leaf
      const grad = ctx.createLinearGradient(fx, fy, tx, ty);
      grad.addColorStop(0, '#7a4a2a');
      grad.addColorStop(0.5, '#52b788');
      grad.addColorStop(1, '#2d6a4f');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = 'rgba(82,183,136,0.3)';
      ctx.shadowBlur  = 6;
      ctx.stroke();
      ctx.restore();
    });
  }

  /* ─── Draw Spouse Links ──────────────────────────────────── */
  function drawSpouseLinks() {
    const drawn = new Set();
    members.forEach(m => {
      if (!m.spouseId) return;
      const key = [m.id, m.spouseId].sort().join('-');
      if (drawn.has(key)) return;
      drawn.add(key);

      const a = nodePositions[m.id];
      const b = nodePositions[m.spouseId];
      if (!a || !b) return;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a.x + NODE_W / 2, a.y);
      ctx.lineTo(b.x - NODE_W / 2, b.y);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(232,204,122,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Heart midpoint
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      ctx.font = '14px serif';
      ctx.fillStyle = 'rgba(232,160,176,0.8)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♥', mx, my);
      ctx.restore();
    });
  }

  /* ─── Draw Nodes ──────────────────────────────────────────── */
  function drawNodes() {
    members.forEach(m => {
      const pos = nodePositions[m.id];
      if (!pos) return;
      drawNode(m, pos.x, pos.y, m.id === selected);
    });
  }

  function drawNode(m, cx, cy, isSelected) {
    const col = COLORS[m.gender] || COLORS.male;
    const x   = cx - NODE_W / 2;
    const y   = cy - NODE_H / 2;
    const r   = 14;

    ctx.save();

    // Glow
    ctx.shadowColor = isSelected ? '#e8cc7a' : col.glow;
    ctx.shadowBlur  = isSelected ? 24 : 12;

    // Card background
    const bgGrad = ctx.createLinearGradient(x, y, x, y + NODE_H);
    bgGrad.addColorStop(0, isSelected ? '#3d2e08' : col.fill);
    bgGrad.addColorStop(1, '#1e0e05');
    ctx.fillStyle = bgGrad;
    roundRect(ctx, x, y, NODE_W, NODE_H, r);
    ctx.fill();

    // Border
    ctx.strokeStyle = isSelected ? '#e8cc7a' : col.stroke;
    ctx.lineWidth   = isSelected ? 2 : 1.5;
    roundRect(ctx, x, y, NODE_W, NODE_H, r);
    ctx.stroke();

    ctx.shadowBlur = 0;

    // Avatar circle
    const av = 22;
    const avX = x + NODE_W - av - 10;
    const avY = cy;
    ctx.beginPath();
    ctx.arc(avX, avY, av, 0, Math.PI * 2);
    ctx.fillStyle = col.avatar + '22';
    ctx.fill();
    ctx.strokeStyle = col.avatar;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Avatar icon
    ctx.font = `${av * 1.1}px serif`;
    ctx.fillStyle = col.avatar;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const icon = m.gender === 'female' ? '👩' : m.gender === 'other' ? '🧑' : '👨';
    ctx.fillText(icon, avX, avY);

    // Name — Farsi/RTL aware
    ctx.fillStyle = '#f5ead8';
    ctx.font = `600 13px 'Noto Nastaliq Urdu', serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const textX = avX - av - 8;
    ctx.fillText(truncate(m.name, 14), textX, cy - 10);

    // Birth–Death line
    if (m.birth || m.death) {
      ctx.fillStyle = 'rgba(245,234,216,0.5)';
      ctx.font = `11px 'Lora', serif`;
      ctx.textAlign = 'right';
      const bLine = [m.birth, m.death || '—'].filter(Boolean).join(' – ');
      ctx.fillText(bLine, textX, cy + 10);
    }

    // Notes
    if (m.notes) {
      ctx.fillStyle = 'rgba(201,168,76,0.6)';
      ctx.font = `italic 10px 'Lora', serif`;
      ctx.textAlign = 'right';
      ctx.fillText(truncate(m.notes, 18), textX, cy + 24);
    }

    ctx.restore();
  }

  /* ─── Leaf Decorations ───────────────────────────────────── */
  function drawLeafDecorations() {
    // Draw small leaf shapes near terminal nodes (no children)
    const childIds = new Set(members.filter(m => m.parentId).map(m => m.parentId));
    members.forEach(m => {
      if (childIds.has(m.id)) return; // has children
      const pos = nodePositions[m.id];
      if (!pos) return;
      drawLeaves(pos.x, pos.y);
    });
  }

  function drawLeaves(cx, cy) {
    const leafPositions = [
      { dx: -70, dy: -14, angle: -0.6, size: 18 },
      { dx:  70, dy: -14, angle:  0.6, size: 16 },
      { dx: -60, dy:  -6, angle: -0.9, size: 14 },
      { dx:  60, dy:  -6, angle:  0.9, size: 13 },
    ];
    ctx.save();
    leafPositions.forEach((lp, i) => {
      const col = LEAF_COLORS[i % LEAF_COLORS.length];
      drawLeaf(cx + lp.dx, cy + lp.dy, lp.angle, lp.size, col);
    });
    ctx.restore();
  }

  function drawLeaf(x, y, angle, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(size * 0.5, -size, size * 1.5, -size, size, 0);
    ctx.bezierCurveTo(size * 1.5, size, size * 0.5, size, 0, 0);
    ctx.fillStyle = color + 'cc';
    ctx.fill();
    ctx.strokeStyle = '#52b788';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // Midrib
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 0.9, 0);
    ctx.strokeStyle = '#2d6a4f';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  /* ─── Helper: rounded rect ───────────────────────────────── */
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function truncate(str, max) {
    return str && str.length > max ? str.slice(0, max - 1) + '…' : str;
  }

  /* ─── Pan & Zoom ──────────────────────────────────────────── */
  canvas.addEventListener('mousedown', e => {
    isPanning = true;
    panStart  = { x: e.clientX, y: e.clientY };
    lastOffset = { x: offsetX, y: offsetY };
  });

  canvas.addEventListener('mousemove', e => {
    if (isPanning) {
      offsetX = lastOffset.x + (e.clientX - panStart.x);
      offsetY = lastOffset.y + (e.clientY - panStart.y);
      render();
    }
    // Tooltip
    showTooltipAt(e.clientX, e.clientY);
  });

  canvas.addEventListener('mouseup', e => {
    const moved = Math.abs(e.clientX - panStart.x) + Math.abs(e.clientY - panStart.y);
    isPanning = false;
    if (moved < 5) handleClick(e);
  });

  canvas.addEventListener('mouseleave', () => {
    isPanning = false;
    document.getElementById('tooltip').classList.remove('show');
  });

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    scale = Math.max(0.2, Math.min(4, scale * factor));
    render();
  }, { passive: false });

  // Touch support
  let lastTouchDist = null;
  canvas.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      isPanning = true;
      panStart  = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      lastOffset = { x: offsetX, y: offsetY };
    }
    if (e.touches.length === 2) {
      lastTouchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', e => {
    if (e.touches.length === 1 && isPanning) {
      offsetX = lastOffset.x + (e.touches[0].clientX - panStart.x);
      offsetY = lastOffset.y + (e.touches[0].clientY - panStart.y);
      render();
    }
    if (e.touches.length === 2 && lastTouchDist) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      scale = Math.max(0.2, Math.min(4, scale * (d / lastTouchDist)));
      lastTouchDist = d;
      render();
    }
  }, { passive: true });

  canvas.addEventListener('touchend', () => {
    isPanning    = false;
    lastTouchDist = null;
  });

  function zoom(factor) {
    scale = Math.max(0.2, Math.min(4, scale * factor));
    render();
  }

  function resetView() {
    scale   = 1;
    offsetX = 0;
    offsetY = 0;
    render();
  }

  /* ─── Hit Testing ─────────────────────────────────────────── */
  function canvasToWorld(cx, cy) {
    const W = canvas.width  / window.devicePixelRatio;
    const H = canvas.height / window.devicePixelRatio;
    const rect = canvas.getBoundingClientRect();
    const mouseX = cx - rect.left;
    const mouseY = cy - rect.top;
    return {
      wx: (mouseX - offsetX - W / 2) / scale,
      wy: (mouseY - offsetY - H / 4) / scale,
    };
  }

  function hitTest(cx, cy) {
    const { wx, wy } = canvasToWorld(cx, cy);
    for (const m of members) {
      const pos = nodePositions[m.id];
      if (!pos) continue;
      if (Math.abs(wx - pos.x) <= NODE_W / 2 && Math.abs(wy - pos.y) <= NODE_H / 2) return m;
    }
    return null;
  }

  function handleClick(e) {
    const m = hitTest(e.clientX, e.clientY);
    if (m) {
      if (e.detail === 2) {
        openEditModal(m);
      } else {
        selected = m.id;
        render();
        highlightMember(m.id);
      }
    } else {
      selected = null;
      render();
    }
  }

  function showTooltipAt(cx, cy) {
    const tooltip = document.getElementById('tooltip');
    const m = hitTest(cx, cy);
    if (m) {
      document.getElementById('tt-name').textContent = m.name;
      const parts = [];
      if (m.birth) parts.push('تولد: ' + m.birth);
      if (m.death) parts.push('وفات: ' + m.death);
      if (m.notes) parts.push(m.notes);
      document.getElementById('tt-detail').textContent = parts.join(' | ') || '—';
      tooltip.style.left = (cx + 14) + 'px';
      tooltip.style.top  = (cy - 20) + 'px';
      tooltip.classList.add('show');
      canvas.style.cursor = 'pointer';
    } else {
      tooltip.classList.remove('show');
      canvas.style.cursor = isPanning ? 'grabbing' : 'grab';
    }
  }

  /* ─── Member Management ──────────────────────────────────── */
  function addMember() {
    const name    = document.getElementById('inp-name').value.trim();
    const gender  = document.getElementById('inp-gender').value;
    const birth   = document.getElementById('inp-birth').value.trim();
    const death   = document.getElementById('inp-death').value.trim();
    const notes   = document.getElementById('inp-notes').value.trim();
    const parentId = document.getElementById('inp-parent').value || null;
    const spouseId = document.getElementById('inp-spouse').value  || null;

    if (!name) { toast('⚠️ لطفاً نام را وارد کنید'); return; }

    const id = nextId++;
    members.push({ id, name, gender, birth, death, notes, parentId: parentId ? +parentId : null, spouseId: spouseId ? +spouseId : null });

    // Also set reverse spouse link
    if (spouseId) {
      const sp = members.find(m => m.id === +spouseId);
      if (sp) sp.spouseId = id;
    }

    clearForm();
    updateSelects();
    updateMemberList();
    render();
    toast('✅ ' + name + ' اضافه شد');
  }

  function deleteMember() {
    const id = +document.getElementById('edit-id').value;
    if (!id) return;
    // Remove member and fix references
    members = members.filter(m => m.id !== id);
    members.forEach(m => {
      if (m.parentId === id) m.parentId = null;
      if (m.spouseId === id) m.spouseId = null;
    });
    selected = null;
    closeModal();
    updateSelects();
    updateMemberList();
    render();
    toast('🗑️ عضو حذف شد');
  }

  function openEditModal(m) {
    document.getElementById('edit-id').value    = m.id;
    document.getElementById('edit-name').value  = m.name;
    document.getElementById('edit-gender').value = m.gender;
    document.getElementById('edit-birth').value = m.birth || '';
    document.getElementById('edit-death').value = m.death || '';
    document.getElementById('edit-notes').value = m.notes || '';
    document.getElementById('edit-modal').classList.add('open');
  }

  function saveEdit() {
    const id = +document.getElementById('edit-id').value;
    const m  = members.find(x => x.id === id);
    if (!m) return;
    m.name   = document.getElementById('edit-name').value.trim()  || m.name;
    m.gender = document.getElementById('edit-gender').value;
    m.birth  = document.getElementById('edit-birth').value.trim();
    m.death  = document.getElementById('edit-death').value.trim();
    m.notes  = document.getElementById('edit-notes').value.trim();
    closeModal();
    updateMemberList();
    render();
    toast('✅ تغییرات ذخیره شد');
  }

  function closeModal() {
    document.getElementById('edit-modal').classList.remove('open');
  }

  function clearForm() {
    ['inp-name','inp-birth','inp-death','inp-notes'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('inp-gender').value = 'male';
    document.getElementById('inp-parent').value = '';
    document.getElementById('inp-spouse').value = '';
  }

  function clearAll() {
    if (!members.length) return;
    if (!confirm('آیا مطمئن هستید که همه اعضا حذف شوند؟')) return;
    members = []; nextId = 1; selected = null;
    updateSelects(); updateMemberList(); render();
    toast('🗑️ همه اعضا حذف شدند');
  }

  /* ─── Update UI ───────────────────────────────────────────── */
  function updateSelects() {
    const parentSel = document.getElementById('inp-parent');
    const spouseSel = document.getElementById('inp-spouse');
    const blank1 = '<option value="">— ریشه درخت (بدون والد) —</option>';
    const blank2 = '<option value="">— بدون همسر —</option>';
    const opts = members.map(m => `<option value="${m.id}">${m.name}</option>`).join('');
    parentSel.innerHTML = blank1 + opts;
    spouseSel.innerHTML = blank2 + opts;
  }

  function updateMemberList() {
    const list = document.getElementById('member-list');
    if (!members.length) {
      list.innerHTML = '<div style="color:var(--parchment2);opacity:0.4;font-size:0.82rem;text-align:center;padding:1rem 0">هنوز عضوی اضافه نشده است</div>';
      return;
    }
    list.innerHTML = members.map(m => `
      <div class="member-item ${m.id === selected ? 'selected' : ''}" onclick="FamilyTree.selectMember(${m.id})" ondblclick="FamilyTree.openEdit(${m.id})">
        <div class="member-meta">
          <span class="member-name">${m.name}</span>
          <span class="member-role">${m.birth ? m.birth + (m.death ? '–' + m.death : '') : ''}${m.notes ? ' · ' + m.notes : ''}</span>
        </div>
        <span style="font-size:1.2rem">${m.gender === 'female' ? '👩' : m.gender === 'other' ? '🧑' : '👨'}</span>
      </div>
    `).join('');
  }

  function updateUI() {
    const roots = members.filter(m => !m.parentId).length;
    document.getElementById('stat-total').textContent = members.length;
    document.getElementById('stat-roots').textContent = roots;

    // Generation count
    function depth(id, visited = new Set()) {
      if (visited.has(id)) return 0;
      visited.add(id);
      const children = members.filter(m => m.parentId === id);
      if (!children.length) return 1;
      return 1 + Math.max(...children.map(c => depth(c.id, new Set(visited))));
    }
    const roots2 = members.filter(m => !m.parentId);
    const maxGen = roots2.length ? Math.max(...roots2.map(r => depth(r.id))) : 0;
    document.getElementById('stat-gen').textContent = maxGen;

    // Show/hide empty state & legend
    document.getElementById('empty-state').style.display = members.length ? 'none' : 'flex';
    document.getElementById('legend').style.display = members.length ? 'block' : 'none';
  }

  function highlightMember(id) {
    updateMemberList();
    // scroll to member in list
    const el = document.querySelector('.member-item.selected');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function selectMember(id) {
    selected = id;
    render();
    highlightMember(id);
  }

  function openEdit(id) {
    const m = members.find(x => x.id === id);
    if (m) openEditModal(m);
  }

  /* ─── Import / Export ─────────────────────────────────────── */
  function exportJSON() {
    if (!members.length) { toast('⚠️ هیچ عضوی وجود ندارد'); return; }
    const data = JSON.stringify({ members, nextId }, null, 2);
    const blob  = new Blob([data], { type: 'application/json' });
    const url   = URL.createObjectURL(blob);
    const a     = document.createElement('a');
    a.href = url; a.download = 'family-tree.json'; a.click();
    URL.revokeObjectURL(url);
    toast('📤 فایل JSON ذخیره شد');
  }

  function importJSON() {
    document.getElementById('json-import').click();
  }

  function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const parsed = JSON.parse(ev.target.result);
        members = parsed.members || [];
        nextId  = parsed.nextId  || (members.length ? Math.max(...members.map(m => m.id)) + 1 : 1);
        selected = null;
        updateSelects(); updateMemberList(); render();
        toast('📥 فایل با موفقیت بارگذاری شد');
      } catch { toast('❌ خطا در خواندن فایل'); }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  /* ─── Sample Data ─────────────────────────────────────────── */
  function loadSample() {
    if (members.length && !confirm('اطلاعات موجود جایگزین شود؟')) return;
    members = [
      { id:1,  name:'محمد رضایی',     gender:'male',   birth:'۱۳۰۰', death:'۱۳۷۵', notes:'بنیانگذار',  parentId:null, spouseId:2  },
      { id:2,  name:'فاطمه رضایی',    gender:'female', birth:'۱۳۰۵', death:'۱۳۸۰', notes:'',          parentId:null, spouseId:1  },
      { id:3,  name:'علی رضایی',      gender:'male',   birth:'۱۳۳۰', death:null,    notes:'مهندس',     parentId:1,    spouseId:4  },
      { id:4,  name:'مریم رضایی',     gender:'female', birth:'۱۳۳۵', death:null,    notes:'معلم',      parentId:null, spouseId:3  },
      { id:5,  name:'سارا رضایی',     gender:'female', birth:'۱۳۲۸', death:null,    notes:'پزشک',      parentId:1,    spouseId:null},
      { id:6,  name:'حسین رضایی',     gender:'male',   birth:'۱۳۵۵', death:null,    notes:'نرم‌افزار', parentId:3,    spouseId:null},
      { id:7,  name:'زهرا رضایی',     gender:'female', birth:'۱۳۵۸', death:null,    notes:'طراح',      parentId:3,    spouseId:null},
      { id:8,  name:'امیر رضایی',     gender:'male',   birth:'۱۳۶۰', death:null,    notes:'دندانپزشک', parentId:5,    spouseId:null},
      { id:9,  name:'نیلوفر رضایی',   gender:'female', birth:'۱۳۸۵', death:null,    notes:'دانش‌آموز', parentId:6,    spouseId:null},
      { id:10, name:'آرش رضایی',      gender:'male',   birth:'۱۳۸۸', death:null,    notes:'دانش‌آموز', parentId:6,    spouseId:null},
    ];
    nextId = 11;
    selected = null;
    resetView();
    updateSelects(); updateMemberList(); render();
    toast('🌳 خانواده نمونه بارگذاری شد');
  }

  /* ─── Toast ───────────────────────────────────────────────── */
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2800);
  }

  /* ─── Init ────────────────────────────────────────────────── */
  function init() {
    resizeCanvas();
    updateSelects();
    updateMemberList();
    render();

    // Close modal on overlay click
    document.getElementById('edit-modal').addEventListener('click', e => {
      if (e.target === e.currentTarget) closeModal();
    });
  }

  document.addEventListener('DOMContentLoaded', init);

  /* ─── Public API ──────────────────────────────────────────── */
  return {
    addMember,
    clearForm,
    clearAll,
    zoom,
    resetView,
    exportJSON,
    importJSON,
    handleImport,
    loadSample,
    selectMember,
    openEdit,
    saveEdit,
    deleteMember,
    closeModal,
  };

})();
