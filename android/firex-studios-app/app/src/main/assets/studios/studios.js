/* =====================================================================
   FIREX STUDIOS — Functional 3D Sandbox Editor & Firex Publisher
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }

  var state = {
    token: localStorage.getItem('firex_token') || '',
    user: null,
    projects: [],
    currentProject: null,
    scene: null,
    selectedId: null,
    selectedScriptId: null,
    tool: 'select',
    undoStack: [],
    redoStack: [],
    engine: null,
    raf: 0,
    camYaw: 0.65, camPitch: 0.48, camDist: 42, camTarget: [0, 2, 0]
  };

  var TEMPLATES = [
    { id: 'baseplate', name: 'Baseplate', icon: '🟩', genre: 'sandbox', desc: 'Placa base verde clásica con studs y spawn.' },
    { id: 'flat_terrain', name: 'Flat Terrain', icon: '🌄', genre: 'construccion', desc: 'Terreno plano amplio con colinas suaves.' },
    { id: 'empty', name: 'Empty World', icon: '⬜', genre: 'creatividad', desc: 'Mundo vacío solo con punto de aparición.' },
    { id: 'obby', name: 'Obby', icon: '🏁', genre: 'obby', desc: 'Circuito de obstáculos clásico con plataformas.' },
    { id: 'sandbox', name: 'Sandbox', icon: '🧱', genre: 'sandbox', desc: 'Bloques de colores y esferas para experimentar.' },
    { id: 'adventure', name: 'Adventure', icon: '🗺', genre: 'aventura', desc: 'Pequeño mundo con arco, torre y sendero.' },
    { id: 'building', name: 'Building', icon: '🏗', genre: 'construccion', desc: 'Parcela preparada para construcción modular.' },
    { id: 'custom', name: 'Custom Project', icon: '⚙', genre: 'creatividad', desc: 'Configuración libre para proyectos propios.' }
  ];

  var GDSCRIPT_EXAMPLES = {
    move: 'extends Node3D\n\nvar velocidad = 6.0\n\nfunc _process(delta):\n\tposition.x += velocidad * delta\n',
    color: 'extends MeshInstance3D\n\nfunc cambiar_color():\n\tvar mat = StandardMaterial3D.new()\n\tmat.albedo_color = Color(0.0, 0.45, 0.74)\n\tset_surface_override_material(0, mat)\n',
    door: 'extends Node3D\n\nvar abierta = false\n\nfunc alternar_puerta():\n\tabierta = not abierta\n\trotation_degrees.y = 90.0 if abierta else 0.0\n',
    patrol: 'extends Node3D\n\nvar tiempo = 0.0\n\nfunc _process(delta):\n\ttiempo += delta\n\tposition.x = sin(tiempo * 1.5) * 6.0\n',
    spawn: 'extends Node3D\n\nfunc aparicion_jugador(jugador):\n\tjugador.global_position = global_position + Vector3(0, 2, 0)\n'
  };

  function toast(msg, kind) {
    var d = document.createElement('div');
    d.className = 'fx-toast ' + (kind || '');
    d.textContent = msg;
    $('toastWrap').appendChild(d);
    setTimeout(function () { d.remove(); }, 3200);
  }

  function logOut(msg, cls) {
    var el = $('outputLog');
    if (!el) return;
    var row = document.createElement('div');
    row.className = cls || 'log-info';
    var ts = new Date().toLocaleTimeString('es-ES');
    row.textContent = '[' + ts + '] ' + msg;
    el.appendChild(row);
    el.scrollTop = el.scrollHeight;
  }

  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
    var r = await fetch(path, Object.assign({}, opts, { headers: headers }));
    var d = {};
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    return d;
  }

  function renderModal(title, body, footer) {
    $('modalRoot').innerHTML =
      '<div class="fx-modal-backdrop" id="mBack"><div class="fx-modal">' +
      '<div class="fx-panel-header"><span>' + esc(title) + '</span><button class="fx-btn fx-btn-sm" id="mClose">✕</button></div>' +
      '<div class="fx-modal-body">' + body + '</div>' +
      '<div class="fx-modal-footer">' + (footer || '<button class="fx-btn" id="mOk">Cerrar</button>') + '</div>' +
      '</div></div>';
    $('mClose').onclick = closeModal;
    $('mBack').onclick = function (e) { if (e.target === $('mBack')) closeModal(); };
    if ($('mOk')) $('mOk').onclick = closeModal;
  }
  function closeModal() { $('modalRoot').innerHTML = ''; }

  function buildTemplateScene(tplId, name) {
    var baseLight = { skyTop:'#4FA8F5', skyHorizon:'#CDE9FF', ambient:'#B8CCE0', sunColor:'#FFF8E7', sunDirection:[0.55,0.9,0.42], fogNear:90, fogFar:260 };
    var objs = [
      { id:'spawn-1', name:'SpawnLocation', parent:'SpawnPoints', type:'spawn', shape:'box', position:[0,0.25,0], rotation:[0,0,0], scale:[8,0.5,8], color:'#D4D7DC', material:'spawn', visible:true, canCollide:true, anchored:true }
    ];
    if (tplId !== 'empty') {
      objs.unshift({ id:'base-1', name:'Baseplate', parent:'World', type:'part', shape:'box', position:[0,-1,0], rotation:[0,0,0], scale:[110,2,110], color: tplId === 'flat_terrain' ? '#65A34E' : '#4B974B', material:'studs', visible:true, canCollide:true, anchored:true });
    } else {
      objs.unshift({ id:'base-1', name:'PlataformaInicio', parent:'World', type:'part', shape:'box', position:[0,-1,0], rotation:[0,0,0], scale:[20,2,20], color:'#B8C2CC', material:'plastic', visible:true, canCollide:true, anchored:true });
    }
    if (tplId === 'obby') {
      for (var i = 0; i < 6; i++) {
        objs.push({ id:'obby-' + i, name:'Salto' + (i+1), parent:'Parts', type:'part', shape:'box', position:[0, 1.5 + i*1.2, -10 - i*8], rotation:[0,0,0], scale:[6,1,4], color: i%2===0 ? '#0074BD' : '#F5CD30', material:'studs', visible:true, canCollide:true, anchored:true });
      }
      objs.push({ id:'obby-win', name:'Meta', parent:'Parts', type:'part', shape:'box', position:[0, 9.2, -58], rotation:[0,0,0], scale:[10,1,10], color:'#02B757', material:'studs', visible:true, canCollide:true, anchored:true });
    } else if (tplId === 'sandbox' || tplId === 'building') {
      objs.push({ id:'sb-1', name:'BloqueAzul', parent:'Parts', type:'part', shape:'box', position:[10,2,-8], rotation:[0,0,0], scale:[4,4,4], color:'#0074BD', material:'studs', visible:true, canCollide:true, anchored:true });
      objs.push({ id:'sb-2', name:'BloqueRojo', parent:'Parts', type:'part', shape:'box', position:[16,2,-8], rotation:[0,0,0], scale:[4,4,4], color:'#C4281C', material:'brick', visible:true, canCollide:true, anchored:true });
      objs.push({ id:'sb-3', name:'Esfera', parent:'Parts', type:'part', shape:'sphere', position:[-10,2,-8], rotation:[0,0,0], scale:[4,4,4], color:'#F5CD30', material:'smooth', visible:true, canCollide:true, anchored:true });
    } else if (tplId === 'adventure') {
      objs.push({ id:'adv-1', name:'TorreBase', parent:'Models', type:'part', shape:'box', position:[0,3,-22], rotation:[0,0,0], scale:[10,6,10], color:'#8E9AAF', material:'brick', visible:true, canCollide:true, anchored:true });
      objs.push({ id:'adv-2', name:'TejadoTorre', parent:'Models', type:'part', shape:'cylinder', position:[0,8,-22], rotation:[0,0,0], scale:[11,4,11], color:'#0074BD', material:'plastic', visible:true, canCollide:true, anchored:true });
    }
    return {
      name: name,
      lighting: baseLight,
      objects: objs,
      scripts: [{ id:'scr-1', name:'Principal.gd', language:'gdscript', code: 'extends Node\n\nfunc _ready():\n\tprint("Proyecto ' + name + ' iniciado en Firex Studios")\n' }]
    };
  }

  // ---------- AUTH & BOOT ----------
  async function boot() {
    var restored = false;
    if (state.token) {
      try { var m = await api('/api/auth/me'); state.user = m.user; restored = true; } catch (e) { state.token = ''; }
    }
    if (!restored) {
      try {
        var br = await api('/api/auth/session-bridge');
        if (br.authenticated && br.token) {
          state.token = br.token;
          state.user = br.user;
          localStorage.setItem('firex_token', br.token);
          restored = true;
        }
      } catch (e) {}
    }
    updateUserHeader();
    if (restored) {
      api('/api/presence/ping', { method:'POST', body: JSON.stringify({ status:'in_studios' }) }).catch(function(){});
      await loadProjects();
    }
    showHubTemplates();
  }

  function updateUserHeader() {
    if (state.user) {
      $('stUserLabel').textContent = state.user.username;
      $('stAuthBtn').textContent = 'Cambiar cuenta';
    } else {
      $('stUserLabel').textContent = 'Sin sesión';
      $('stAuthBtn').textContent = 'Iniciar sesión';
    }
  }

  function openLoginModal() {
    renderModal('Iniciar sesión en Firex Studios',
      '<p class="fx-muted" style="margin-top:0;">Usa tu misma cuenta de <strong>Firex</strong> para guardar y publicar juegos.</p>' +
      '<div id="stLgErr"></div>' +
      '<div class="fx-form-row"><label>Usuario o correo</label><input class="fx-input" id="stLgId"/></div>' +
      '<div class="fx-form-row"><label>Contraseña</label><input class="fx-input" id="stLgPw" type="password"/></div>',
      '<button class="fx-btn fx-btn-primary" id="stLgGo">Entrar</button><button class="fx-btn" id="mOk">Cancelar</button>'
    );
    $('stLgGo').onclick = async function () {
      try {
        var r = await api('/api/auth/login', { method:'POST', body: JSON.stringify({ identifier: $('stLgId').value, password: $('stLgPw').value, remember:true }) });
        state.token = r.token; state.user = r.user; localStorage.setItem('firex_token', r.token);
        updateUserHeader(); closeModal(); await loadProjects(); showHubRecent();
        toast('Sesión iniciada como ' + state.user.username, 'success');
      } catch (err) { $('stLgErr').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>'; }
    };
  }

  async function loadProjects() {
    if (!state.token) { state.projects = []; return; }
    try {
      var r = await api('/api/studios/projects');
      state.projects = r.projects || [];
    } catch (e) { state.projects = []; }
  }

  // ---------- HUB VIEWS ----------
  function showHubTemplates() {
    $('hubMain').innerHTML =
      '<h2 style="margin-top:0;color:#1E4B78;">Nuevo Proyecto — Plantillas</h2>' +
      '<div class="tpl-grid">' + TEMPLATES.map(function (tp) {
        return '<div class="tpl-card" data-tpl="' + tp.id + '">' +
          '<div class="tpl-icon">' + tp.icon + '</div>' +
          '<strong>' + esc(tp.name) + '</strong>' +
          '<div class="fx-muted" style="font-size:11.5px;margin-top:3px;">' + esc(tp.desc) + '</div></div>';
      }).join('') + '</div>';
    document.querySelectorAll('[data-tpl]').forEach(function (el) {
      el.onclick = function () { openNewProjectModal(el.getAttribute('data-tpl')); };
    });
  }

  function showHubRecent() {
    $('hubMain').innerHTML =
      '<h2 style="margin-top:0;color:#1E4B78;">Proyectos recientes (' + state.projects.length + ')</h2>' +
      (!state.user
        ? '<div class="fx-alert fx-alert-warn">Inicia sesión con tu cuenta de Firex para ver y sincronizar tus proyectos.</div>'
        : state.projects.length
          ? '<div class="tpl-grid">' + state.projects.map(function (p) {
              return '<div class="tpl-card" data-open-proj="' + esc(p.id) + '">' +
                '<div class="tpl-icon" style="overflow:hidden;">' + (p.thumbnailData ? '<img src="' + p.thumbnailData + '" style="width:100%;height:100%;object-fit:cover;"/>' : '📦') + '</div>' +
                '<strong>' + esc(p.name) + '</strong>' +
                '<div class="fx-muted" style="font-size:11px;">' + esc(p.template) + (p.linkedGameId ? ' · <span style="color:#02A950;font-weight:700;">PUBLICADO</span>' : '') + '</div></div>';
            }).join('') + '</div>'
          : '<div class="fx-empty">Aún no tienes proyectos guardados. Crea uno desde <strong>Plantillas</strong>.</div>');
    document.querySelectorAll('[data-open-proj]').forEach(function (el) {
      el.onclick = async function () {
        var r = await api('/api/studios/projects/' + encodeURIComponent(el.getAttribute('data-open-proj')));
        enterEditor(r.project, JSON.parse(r.project.SceneJson));
      };
    });
  }

  function openNewProjectModal(tplId) {
    var tp = TEMPLATES.find(function (t) { return t.id === tplId; }) || TEMPLATES[0];
    renderModal('Crear nuevo proyecto (' + tp.name + ')',
      '<div class="fx-form-row"><label>Nombre del proyecto</label><input class="fx-input" id="npName" value="Mi ' + esc(tp.name) + '"/></div>' +
      '<div class="fx-form-row"><label>Descripción</label><textarea class="fx-textarea" id="npDesc" rows="2">' + esc(tp.desc) + '</textarea></div>' +
      '<div class="fx-form-row"><label>Género</label><select class="fx-select" id="npGenre"><option value="sandbox">Sandbox</option><option value="construccion">Construcción</option><option value="obby">Obby</option><option value="aventura">Aventura</option><option value="simulacion">Simulación</option><option value="minijuegos">Minijuegos</option><option value="creatividad">Creatividad</option></select></div>',
      '<button class="fx-btn fx-btn-play" id="npCreate">CREAR</button><button class="fx-btn" id="mOk">Cancelar</button>'
    );
    $('npGenre').value = tp.genre;
    $('npCreate').onclick = async function () {
      var name = $('npName').value.trim() || 'NuevoProyecto';
      var desc = $('npDesc').value.trim();
      var genre = $('npGenre').value;
      var scene = buildTemplateScene(tp.id, name);
      closeModal();
      if (state.token) {
        try {
          var r = await api('/api/studios/projects', {
            method: 'POST',
            body: JSON.stringify({ name: name, description: desc, template: tp.id, genre: genre, sceneJson: JSON.stringify(scene) })
          });
          enterEditor(r.project, scene);
          return;
        } catch (err) { toast(err.message, 'error'); }
      }
      enterEditor({ Id: '', Name: name, Description: desc, Genre: genre, Template: tp.id }, scene);
    };
  }

  // ---------- EDITOR ----------
  function enterEditor(project, scene) {
    state.currentProject = project;
    state.scene = scene;
    state.selectedId = scene.objects.length ? scene.objects[0].id : null;
    state.selectedScriptId = (scene.scripts && scene.scripts.length) ? scene.scripts[0].id : null;
    state.undoStack = [];
    state.redoStack = [];
    $('hubScreen').style.display = 'none';
    $('editorScreen').style.display = 'flex';
    $('edProjectTitle').textContent = project.Name || scene.name || 'Proyecto';

    if (!state.engine) initViewport();
    renderExplorer();
    renderProps();
    renderScriptsUI();
    logOut('Proyecto abierto: ' + (project.Name || scene.name), 'log-ok');
  }

  function pushUndo() {
    state.undoStack.push(JSON.stringify(state.scene));
    if (state.undoStack.length > 40) state.undoStack.shift();
    state.redoStack = [];
  }

  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(JSON.stringify(state.scene));
    state.scene = JSON.parse(state.undoStack.pop());
    renderExplorer(); renderProps();
    logOut('Deshacer aplicado.', 'log-info');
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(JSON.stringify(state.scene));
    state.scene = JSON.parse(state.redoStack.pop());
    renderExplorer(); renderProps();
    logOut('Rehacer aplicado.', 'log-info');
  }

  function getSelected() {
    if (!state.scene || !state.selectedId) return null;
    return state.scene.objects.find(function (o) { return o.id === state.selectedId; }) || null;
  }

  function renderExplorer() {
    var groups = ['World', 'Terrain', 'Parts', 'Models', 'Characters', 'Lighting', 'Scripts', 'SpawnPoints'];
    var html = '';
    groups.forEach(function (gr) {
      html += '<div class="tree-group" data-sel-group="' + gr + '">▾ 📁 ' + gr + '</div>';
      if (gr === 'Scripts') {
        (state.scene.scripts || []).forEach(function (s) {
          html += '<div class="tree-item ' + (state.selectedScriptId === s.id ? 'selected' : '') + '" data-sel-scr="' + esc(s.id) + '">📜 ' + esc(s.name) + '</div>';
        });
      } else {
        (state.scene.objects || []).filter(function (o) { return (o.parent || 'Parts') === gr; }).forEach(function (o) {
          html += '<div class="tree-item ' + (state.selectedId === o.id ? 'selected' : '') + '" data-sel-obj="' + esc(o.id) + '">🧊 ' + esc(o.name) + '</div>';
        });
      }
    });
    $('explorerTree').innerHTML = html;
    document.querySelectorAll('[data-sel-obj]').forEach(function (el) {
      el.onclick = function () { state.selectedId = el.getAttribute('data-sel-obj'); renderExplorer(); renderProps(); };
    });
    document.querySelectorAll('[data-sel-group]').forEach(function (el) {
      el.onclick = function () {
        if (el.getAttribute('data-sel-group') === 'Lighting') { state.selectedId = '__LIGHTING__'; renderExplorer(); renderProps(); }
      };
    });
    document.querySelectorAll('[data-sel-scr]').forEach(function (el) {
      el.onclick = function () {
        state.selectedScriptId = el.getAttribute('data-sel-scr');
        renderScriptsUI();
        switchTab('script');
      };
    });
  }

  function renderProps() {
    if (state.selectedId === '__LIGHTING__') {
      var l = state.scene.lighting;
      $('propTypeTag').textContent = 'Lighting';
      $('propsBody').innerHTML =
        '<div class="prop-row"><label>Cielo</label><input type="color" id="plSky" value="' + esc(l.skyHorizon || '#CDE9FF') + '"/></div>' +
        '<div class="prop-row"><label>Sol</label><input type="color" id="plSun" value="' + esc(l.sunColor || '#FFF8E7') + '"/></div>' +
        '<div class="prop-row"><label>Ambiente</label><input type="color" id="plAmb" value="' + esc(l.ambient || '#B8CCE0') + '"/></div>' +
        '<div class="prop-row"><label>Niebla cerca</label><input type="number" id="plFn" value="' + (l.fogNear || 90) + '"/></div>' +
        '<div class="prop-row"><label>Niebla lejos</label><input type="number" id="plFf" value="' + (l.fogFar || 260) + '"/></div>';
      $('plSky').oninput = function (e) { l.skyHorizon = e.target.value; };
      $('plSun').oninput = function (e) { l.sunColor = e.target.value; };
      $('plAmb').oninput = function (e) { l.ambient = e.target.value; };
      $('plFn').onchange = function (e) { l.fogNear = Number(e.target.value); };
      $('plFf').onchange = function (e) { l.fogFar = Number(e.target.value); };
      return;
    }

    var o = getSelected();
    if (!o) {
      $('propTypeTag').textContent = '';
      $('propsBody').innerHTML = '<div class="fx-muted" style="padding:12px;">Selecciona un objeto en el Viewport 3D o en Explorer.</div>';
      return;
    }
    $('propTypeTag').textContent = o.shape || o.type;
    $('propsBody').innerHTML =
      '<div class="prop-row"><label>Nombre</label><input id="prName" value="' + esc(o.name) + '"/></div>' +
      '<div class="prop-row"><label>Posición</label><div class="vec3"><input type="number" step="0.5" id="px" value="' + o.position[0] + '"/><input type="number" step="0.5" id="py" value="' + o.position[1] + '"/><input type="number" step="0.5" id="pz" value="' + o.position[2] + '"/></div></div>' +
      '<div class="prop-row"><label>Rotación</label><div class="vec3"><input type="number" step="5" id="rx" value="' + o.rotation[0] + '"/><input type="number" step="5" id="ry" value="' + o.rotation[1] + '"/><input type="number" step="5" id="rz" value="' + o.rotation[2] + '"/></div></div>' +
      '<div class="prop-row"><label>Escala</label><div class="vec3"><input type="number" step="0.5" min="0.2" id="sx" value="' + o.scale[0] + '"/><input type="number" step="0.5" min="0.2" id="sy" value="' + o.scale[1] + '"/><input type="number" step="0.5" min="0.2" id="sz" value="' + o.scale[2] + '"/></div></div>' +
      '<div class="prop-row"><label>Color</label><input type="color" id="prCol" value="' + esc(o.color || '#A0A0A0') + '"/></div>' +
      '<div class="prop-row"><label>Material</label><select id="prMat"><option value="studs">Studs clásico</option><option value="plastic">Plástico</option><option value="smooth">Liso</option><option value="brick">Ladrillo</option><option value="spawn">Spawn</option></select></div>' +
      '<div class="prop-row"><label>Visible</label><input type="checkbox" id="prVis" ' + (o.visible !== false ? 'checked' : '') + ' style="width:auto;"/></div>' +
      '<div class="prop-row"><label>Colisión</label><input type="checkbox" id="prCol2" ' + (o.canCollide ? 'checked' : '') + ' style="width:auto;"/></div>' +
      '<div class="prop-row"><label>Anclado</label><input type="checkbox" id="prAnc" ' + (o.anchored !== false ? 'checked' : '') + ' style="width:auto;"/></div>';

    $('prMat').value = o.material || 'plastic';
    $('prName').onchange = function (e) { pushUndo(); o.name = e.target.value; renderExplorer(); };
    ['px','py','pz'].forEach(function (id, i) { $(id).onchange = function (e) { pushUndo(); o.position[i] = Number(e.target.value); }; });
    ['rx','ry','rz'].forEach(function (id, i) { $(id).onchange = function (e) { pushUndo(); o.rotation[i] = Number(e.target.value); }; });
    ['sx','sy','sz'].forEach(function (id, i) { $(id).onchange = function (e) { pushUndo(); o.scale[i] = Math.max(0.2, Number(e.target.value)); }; });
    $('prCol').oninput = function (e) { o.color = e.target.value; };
    $('prMat').onchange = function (e) { pushUndo(); o.material = e.target.value; };
    $('prVis').onchange = function (e) { o.visible = e.target.checked; };
    $('prCol2').onchange = function (e) { o.canCollide = e.target.checked; };
    $('prAnc').onchange = function (e) { o.anchored = e.target.checked; };
  }

  function addPart(shape) {
    pushUndo();
    var isSpawn = shape === 'spawn';
    var obj = {
      id: 'obj-' + Math.random().toString(36).slice(2, 9),
      name: isSpawn ? 'SpawnPoint' : (shape === 'box' ? 'Bloque' : (shape === 'sphere' ? 'Esfera' : 'Cilindro')),
      parent: isSpawn ? 'SpawnPoints' : 'Parts',
      type: isSpawn ? 'spawn' : 'part',
      shape: isSpawn ? 'box' : shape,
      position: [Math.round(state.camTarget[0]), isSpawn ? 0.25 : 4, Math.round(state.camTarget[2])],
      rotation: [0, 0, 0],
      scale: isSpawn ? [6, 0.5, 6] : [4, 4, 4],
      color: isSpawn ? '#D4D7DC' : '#0074BD',
      material: isSpawn ? 'spawn' : 'studs',
      visible: true,
      canCollide: true,
      anchored: true
    };
    state.scene.objects.push(obj);
    state.selectedId = obj.id;
    renderExplorer(); renderProps();
    logOut('Insertado: ' + obj.name, 'log-info');
  }

  function duplicateSelected() {
    var o = getSelected();
    if (!o) return;
    pushUndo();
    var copy = JSON.parse(JSON.stringify(o));
    copy.id = 'obj-' + Math.random().toString(36).slice(2, 9);
    copy.name = o.name + '_Copia';
    copy.position[0] += 3;
    state.scene.objects.push(copy);
    state.selectedId = copy.id;
    renderExplorer(); renderProps();
    logOut('Duplicado: ' + copy.name, 'log-info');
  }

  function deleteSelected() {
    var o = getSelected();
    if (!o) return;
    pushUndo();
    state.scene.objects = state.scene.objects.filter(function (x) { return x.id !== o.id; });
    state.selectedId = null;
    renderExplorer(); renderProps();
    logOut('Eliminado: ' + o.name, 'log-warn');
  }

  // ---------- 3D VIEWPORT ----------
  function initViewport() {
    var canvas = $('studioCanvas');
    state.engine = Firex3D.createEngine(canvas);
    var orbiting = false, lastX = 0, lastY = 0;

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('mousedown', function (e) {
      if (e.button === 2 || e.altKey) { orbiting = true; lastX = e.clientX; lastY = e.clientY; return; }
      if (e.button === 0 && state.scene) {
        var hit = state.engine.pickObject(e.clientX, e.clientY, state.scene.objects);
        if (hit) { state.selectedId = hit.id; renderExplorer(); renderProps(); }
      }
    });
    window.addEventListener('mouseup', function () { orbiting = false; });
    window.addEventListener('mousemove', function (e) {
      if (!orbiting) return;
      state.camYaw -= (e.clientX - lastX) * 0.008;
      state.camPitch = Math.max(0.08, Math.min(1.42, state.camPitch + (e.clientY - lastY) * 0.007));
      lastX = e.clientX; lastY = e.clientY;
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      state.camDist = Math.max(8, Math.min(140, state.camDist + e.deltaY * 0.05));
    }, { passive: false });

    function loop() {
      if ($('editorScreen').style.display !== 'none' && state.scene) {
        var t = state.camTarget;
        var eye = [
          t[0] + Math.sin(state.camYaw) * Math.cos(state.camPitch) * state.camDist,
          t[1] + Math.sin(state.camPitch) * state.camDist,
          t[2] + Math.cos(state.camYaw) * Math.cos(state.camPitch) * state.camDist
        ];
        state.engine.beginFrame(eye, t, state.scene.lighting, 55);
        for (var i = 0; i < state.scene.objects.length; i++) {
          var o = state.scene.objects[i];
          state.engine.drawObject(o, o.id === state.selectedId);
        }
        var sel = getSelected();
        if (sel && state.tool !== 'select') state.engine.drawGizmo(sel, state.tool);
      }
      state.raf = requestAnimationFrame(loop);
    }
    loop();
  }

  // ---------- SCRIPTS ----------
  function renderScriptsUI() {
    var list = state.scene.scripts || [];
    $('scrSelect').innerHTML = list.map(function (s) {
      return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
    }).join('');
    if (state.selectedScriptId) $('scrSelect').value = state.selectedScriptId;
    var cur = list.find(function (s) { return s.id === state.selectedScriptId; }) || list[0];
    $('scrText').value = cur ? cur.code : '';
    updateLineNums();
  }
  function updateLineNums() {
    var lines = ($('scrText').value || '').split('\n').length;
    var s = '';
    for (var i = 1; i <= lines; i++) s += i + '\n';
    $('scrLines').textContent = s;
  }
  function switchTab(which) {
    $('tabViewport').classList.toggle('active', which === 'vp');
    $('tabScript').classList.toggle('active', which === 'script');
    $('viewportWrap').style.display = which === 'vp' ? 'block' : 'none';
    $('scriptWrap').style.display = which === 'script' ? 'flex' : 'none';
  }

  // ---------- SAVE, TEST, PUBLISH ----------
  async function saveProject() {
    if (!state.token) { openLoginModal(); return; }
    var thumb = state.engine ? state.engine.captureThumbnail() : '';
    try {
      var r = await api('/api/studios/projects', {
        method: 'POST',
        body: JSON.stringify({
          id: state.currentProject.Id || '',
          name: state.currentProject.Name || state.scene.name,
          description: state.currentProject.Description || '',
          template: state.currentProject.Template || 'baseplate',
          genre: state.currentProject.Genre || 'sandbox',
          sceneJson: JSON.stringify(state.scene),
          thumbnailData: thumb
        })
      });
      state.currentProject = r.project;
      logOut('Proyecto guardado localmente y en FirexServer.', 'log-ok');
      toast('Proyecto guardado.', 'success');
    } catch (err) { logOut('Error guardando: ' + err.message, 'log-err'); }
  }

  function playTest() {
    localStorage.setItem('firex_studios_test_scene', JSON.stringify(state.scene));
    logOut('Iniciando PRUEBA LOCAL del proyecto actual...', 'log-ok');
    location.href = 'file:///android_asset/engine/firex-runtime/player.html?studioTest=1';
  }

  function openPublishModal() {
    if (!state.token) { openLoginModal(); return; }
    renderModal('Publicar juego en Firex',
      '<div class="fx-form-row"><label>Título público del juego</label><input class="fx-input" id="pbTitle" value="' + esc(state.currentProject.Name || state.scene.name) + '"/></div>' +
      '<div class="fx-form-row"><label>Descripción</label><textarea class="fx-textarea" id="pbDesc" rows="3">' + esc(state.currentProject.Description || '') + '</textarea></div>' +
      '<div class="fx-form-row"><label>Categoría</label><select class="fx-select" id="pbGenre"><option value="sandbox">Sandbox</option><option value="construccion">Construcción</option><option value="obby">Obby</option><option value="aventura">Aventura</option><option value="simulacion">Simulación</option><option value="minijuegos">Minijuegos</option><option value="creatividad">Creatividad</option></select></div>' +
      '<div class="fx-form-row"><label>Notas de versión</label><input class="fx-input" id="pbLog" value="Publicación desde Firex Studios"/></div>',
      '<button class="fx-btn fx-btn-play" id="pbGo">PUBLICAR AHORA</button><button class="fx-btn" id="mOk">Cancelar</button>'
    );
    $('pbGenre').value = state.currentProject.Genre || 'sandbox';
    $('pbGo').onclick = async function () {
      try {
        await saveProject();
        var thumb = state.engine ? state.engine.captureThumbnail() : '';
        var r = await api('/api/studios/publish', {
          method: 'POST',
          body: JSON.stringify({
            projectId: state.currentProject.Id || '',
            title: $('pbTitle').value,
            description: $('pbDesc').value,
            genre: $('pbGenre').value,
            changelog: $('pbLog').value,
            sceneJson: JSON.stringify(state.scene),
            thumbnailData: thumb
          })
        });
        state.currentProject.LinkedGameId = r.gameId;
        closeModal();
        logOut('Publicado en Firex (id=' + r.gameId + ', v' + r.version + ', sha256=' + r.checksum.slice(0,12) + '...)', 'log-ok');
        toast('¡Juego publicado en Firex! Ya aparece en la sección JUEGOS.', 'success');
      } catch (err) { logOut('Error publicando: ' + err.message, 'log-err'); toast(err.message, 'error'); }
    };
  }

  // Bind UI controls
  $('stAuthBtn').onclick = openLoginModal;
  $('hubBtnNew').onclick = function () { openNewProjectModal('baseplate'); };
  $('hubBtnTemplates').onclick = showHubTemplates;
  $('hubBtnRecent').onclick = function () { loadProjects().then(showHubRecent); };
  $('hubBtnDocs').onclick = function () {
    $('hubMain').innerHTML = '<h2 style="margin-top:0;">Documentación rápida — GDScript en Firex Studios</h2><p>Los scripts creados en Firex Studios se guardan dentro del archivo de proyecto y están aislados de los servidores públicos de producción por seguridad.</p><pre style="background:#1E2228;color:#E6EDF3;padding:12px;border-radius:3px;">' + esc(GDSCRIPT_EXAMPLES.patrol) + '</pre>';
  };
  $('hubBtnOpenFirex').onclick = function () { location.href = 'file:///android_asset/firex/index.html'; };

  $('mnHub').onclick = function () { $('editorScreen').style.display = 'none'; $('hubScreen').style.display = 'flex'; loadProjects().then(showHubRecent); };
  $('mnUndo').onclick = $('tbUndo').onclick = undo;
  $('mnRedo').onclick = $('tbRedo').onclick = redo;
  $('mnDup').onclick = $('tbDup').onclick = duplicateSelected;
  $('mnDel').onclick = $('tbDel').onclick = deleteSelected;
  $('mnSave').onclick = $('tbSave').onclick = saveProject;
  $('mnExport').onclick = function () {
    var blob = new Blob([JSON.stringify(state.scene, null, 2)], { type:'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (state.currentProject.Name || 'proyecto') + '.fxproj.json';
    a.click();
    logOut('Proyecto exportado a .fxproj.json', 'log-ok');
  };
  $('mnHelp').onclick = function () {
    renderModal('Atajos de Firex Studios', '<ul style="margin:0;padding-left:18px;"><li><strong>Click izquierdo:</strong> Seleccionar pieza en 3D</li><li><strong>Click derecho + Arrastrar:</strong> Orbitar cámara</li><li><strong>Rueda:</strong> Acercar / Alejar</li><li><strong>Ctrl+S:</strong> Guardar proyecto</li><li><strong>Ctrl+Z / Ctrl+Y:</strong> Deshacer / Rehacer</li><li><strong>Supr:</strong> Eliminar objeto</li><li><strong>Flechas:</strong> Mover objeto seleccionado</li></ul>');
  };
  $('tbPlay').onclick = playTest;
  $('tbPublish').onclick = openPublishModal;
  $('tabViewport').onclick = function () { switchTab('vp'); };
  $('tabScript').onclick = function () { switchTab('script'); };
  $('btnClearOut').onclick = function () { $('outputLog').innerHTML = ''; };

  document.querySelectorAll('[data-tool]').forEach(function (b) {
    b.onclick = function () {
      state.tool = b.getAttribute('data-tool');
      document.querySelectorAll('[data-tool]').forEach(function (x) { x.classList.toggle('active', x === b); });
    };
  });
  document.querySelectorAll('[data-add]').forEach(function (b) {
    b.onclick = function () { addPart(b.getAttribute('data-add')); };
  });
  $('tbAddScript').onclick = function () {
    var id = 'scr-' + Math.random().toString(36).slice(2, 8);
    var scr = { id: id, name: 'Script' + (state.scene.scripts.length + 1) + '.gd', language: 'gdscript', code: GDSCRIPT_EXAMPLES.move };
    state.scene.scripts.push(scr);
    state.selectedScriptId = id;
    renderExplorer(); renderScriptsUI(); switchTab('script');
  };
  $('scrText').oninput = updateLineNums;
  $('scrSelect').onchange = function (e) { state.selectedScriptId = e.target.value; renderScriptsUI(); };
  $('scrExample').onchange = function (e) {
    var k = e.target.value;
    if (k && GDSCRIPT_EXAMPLES[k]) { $('scrText').value = GDSCRIPT_EXAMPLES[k]; updateLineNums(); }
    e.target.value = '';
  };
  $('scrSaveBtn').onclick = function () {
    var s = state.scene.scripts.find(function (x) { return x.id === state.selectedScriptId; });
    if (s) { s.code = $('scrText').value; logOut('Script guardado: ' + s.name, 'log-ok'); }
  };

  window.addEventListener('keydown', function (e) {
    if ($('editorScreen').style.display === 'none') return;
    var tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
    else if (e.key === 'Delete') { deleteSelected(); }
    else {
      var o = getSelected();
      if (!o) return;
      if (e.key === 'ArrowRight') { o.position[0] += 1; renderProps(); }
      else if (e.key === 'ArrowLeft') { o.position[0] -= 1; renderProps(); }
      else if (e.key === 'ArrowUp') { o.position[2] -= 1; renderProps(); }
      else if (e.key === 'ArrowDown') { o.position[2] += 1; renderProps(); }
    }
  });

  boot();
})();

