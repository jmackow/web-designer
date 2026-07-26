/**
 * §5 — The overlay, injected into the preview iframe in Edit mode only.
 *
 * Kept as a plain-JS string on purpose: it is spliced into the *served copy* of
 * the page (never the file on disk) by `annotatePage`, and it must run in the
 * user's page without any build step or module loader.
 *
 * Protocol (window.postMessage, both directions):
 *   iframe -> app   ve:ready          { page }
 *                   ve:select         { veId, additive }
 *                   ve:hover          { veId | null }
 *                   ve:add-context    { veId }
 *                   ve:scroll         { x, y }
 *   app -> iframe   ve:set-selection  { veIds }
 *                   ve:reveal         { veId }
 *                   ve:restore-scroll { x, y }
 */
export const OVERLAY_SCRIPT = String.raw`
(function () {
  if (window.__veOverlayInstalled) return;
  window.__veOverlayInstalled = true;

  var ATTR = 'data-ve-id';
  var selection = [];
  var hoverId = null;

  var host = document.createElement('div');
  host.setAttribute('data-ve-overlay', '');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
  var shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;

  var style = document.createElement('style');
  style.textContent = [
    '.box{position:fixed;pointer-events:none;box-sizing:border-box;border:1px solid rgba(56,189,248,.9);border-radius:2px;transition:all 60ms linear}',
    '.box.hover{border-style:dashed;background:rgba(56,189,248,.08)}',
    '.box.sel{border:2px solid rgb(2,132,199);background:rgba(2,132,199,.06)}',
    '.tag{position:fixed;pointer-events:auto;font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:rgb(2,132,199);color:#fff;padding:1px 6px;border-radius:3px 3px 0 0;white-space:nowrap;display:flex;gap:6px;align-items:center}',
    '.tag button{all:unset;cursor:pointer;opacity:.85;font:inherit;padding:0 2px;border-radius:2px}',
    '.tag button:hover{opacity:1;background:rgba(255,255,255,.2)}'
  ].join('\n');
  shadow.appendChild(style);

  var layer = document.createElement('div');
  shadow.appendChild(layer);

  function post(type, payload) {
    try {
      parent.postMessage(Object.assign({ type: type, source: 've-overlay' }, payload || {}), '*');
    } catch (e) { /* cross-origin parents are not our problem in v1 */ }
  }

  function elFor(id) {
    return document.querySelector('[' + ATTR + '="' + id + '"]');
  }

  function idFor(node) {
    while (node && node.nodeType === 1) {
      if (node.hasAttribute && node.hasAttribute(ATTR)) return Number(node.getAttribute(ATTR));
      node = node.parentNode;
    }
    return null;
  }

  function makeBox(cls) {
    var b = document.createElement('div');
    b.className = 'box ' + cls;
    return b;
  }

  function render() {
    layer.textContent = '';
    if (hoverId !== null && selection.indexOf(hoverId) === -1) {
      var he = elFor(hoverId);
      if (he) place(makeBox('hover'), he.getBoundingClientRect());
    }
    for (var i = 0; i < selection.length; i++) {
      var se = elFor(selection[i]);
      if (!se) continue;
      var r = se.getBoundingClientRect();
      place(makeBox('sel'), r);
      layer.appendChild(makeTag(selection[i], se, r));
    }
  }

  function place(box, r) {
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
    layer.appendChild(box);
  }

  function makeTag(id, el, r) {
    var tag = document.createElement('div');
    tag.className = 'tag';
    var label = document.createElement('span');
    var cls = (el.getAttribute('class') || '').trim().split(/\s+/)[0];
    label.textContent = el.tagName.toLowerCase() + (el.id ? '#' + el.id : cls ? '.' + cls : '');
    tag.appendChild(label);
    var btn = document.createElement('button');
    btn.textContent = '+ AI';
    btn.title = 'Add to AI context';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      post('ve:add-context', { veId: id });
    });
    tag.appendChild(btn);
    var top = r.top - 20;
    tag.style.left = r.left + 'px';
    tag.style.top = (top < 0 ? r.top : top) + 'px';
    return tag;
  }

  document.addEventListener('mousemove', function (e) {
    var id = idFor(e.target);
    if (id !== hoverId) {
      hoverId = id;
      post('ve:hover', { veId: id });
      render();
    }
  }, true);

  document.addEventListener('mouseleave', function () {
    hoverId = null;
    render();
  }, true);

  document.addEventListener('click', function (e) {
    var id = idFor(e.target);
    if (id === null) return;
    // Edit mode never navigates or submits: the preview is a canvas here.
    e.preventDefault();
    e.stopPropagation();
    var additive = e.metaKey || e.ctrlKey || e.shiftKey;
    if (additive) {
      var at = selection.indexOf(id);
      if (at === -1) selection.push(id); else selection.splice(at, 1);
    } else {
      selection = [id];
    }
    render();
    post('ve:select', { veId: id, additive: additive, selection: selection.slice() });
  }, true);

  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);

  window.addEventListener('message', function (e) {
    var data = e.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 've:set-selection') {
      selection = (data.veIds || []).slice();
      render();
    } else if (data.type === 've:reveal') {
      var el = elFor(data.veId);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      render();
    } else if (data.type === 've:restore-scroll') {
      window.scrollTo(data.x || 0, data.y || 0);
      render();
    }
  });

  var scrollTimer = null;
  window.addEventListener('scroll', function () {
    render();
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      post('ve:scroll', { x: window.scrollX, y: window.scrollY });
    }, 120);
  }, true);

  window.addEventListener('resize', render);

  function boot() {
    document.body.appendChild(host);
    render();
    post('ve:ready', { page: location.pathname });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
`;
