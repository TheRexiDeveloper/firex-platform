/* =====================================================================
   FIREX DESKTOP CLIENT — Complete 2016 Classic Platform Logic
   Real API persistence, zero fake users/bots/statistics.
   ===================================================================== */
(function () {
  'use strict';

  var state = {
    token: localStorage.getItem('firex_token') || '',
    user: null,
    health: null,
    games: [],
    continueIds: [],
    catalog: [],
    inventory: [],
    notifications: [],
    route: 'home',
    routeArg: '',
    activeViewer: null,
    baseplateThumb: ''
  };

  var t = function (k) { return window.FirexI18n.t(k); };
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    try { return new Date(iso).toLocaleDateString('es-ES', { year:'numeric', month:'short', day:'numeric' }); }
    catch (e) { return iso.slice(0, 10); }
  }

  function toast(msg, kind) {
    var d = document.createElement('div');
    d.className = 'fx-toast ' + (kind || '');
    d.textContent = msg;
    $('toastWrap').appendChild(d);
    setTimeout(function () { d.remove(); }, 3400);
  }

  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
    var res = await fetch(path, Object.assign({}, opts, { headers: headers }));
    var data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) throw new Error(data.error || ('Error HTTP ' + res.status));
    return data;
  }

  function cleanupViewer() {
    if (state.activeViewer) {
      try { state.activeViewer.destroy(); } catch (e) {}
      state.activeViewer = null;
    }
  }

  function roleBadges(role, isOwner) {
    var out = '';
    if (isOwner || role === 'OWNER') out += ' <span class="fx-badge fx-badge-owner">OWNER</span> <span class="fx-badge fx-badge-admin">ADMIN</span>';
    else if (role === 'ADMIN') out += ' <span class="fx-badge fx-badge-admin">ADMIN</span>';
    return out;
  }

  function renderModal(title, bodyHtml, footerHtml) {
    $('modalRoot').innerHTML =
      '<div class="fx-modal-backdrop" id="mBack">' +
      '<div class="fx-modal">' +
      '<div class="fx-panel-header"><span>' + esc(title) + '</span><button class="fx-btn fx-btn-sm" id="mClose">✕</button></div>' +
      '<div class="fx-modal-body">' + bodyHtml + '</div>' +
      '<div class="fx-modal-footer">' + (footerHtml || '<button class="fx-btn" id="mOk">Cerrar</button>') + '</div>' +
      '</div></div>';
    $('mClose').onclick = closeModal;
    $('mBack').onclick = function (e) { if (e.target === $('mBack')) closeModal(); };
    if ($('mOk')) $('mOk').onclick = closeModal;
  }
  function closeModal() { $('modalRoot').innerHTML = ''; }

  // Generate authentic 3D thumbnail of Baseplate using our WebGL engine
  function generateBaseplateThumb() {
    try {
      var c = document.createElement('canvas');
      c.width = 360; c.height = 225;
      var eng = Firex3D.createEngine(c);
      if (!eng) return '';
      var objs = [
        { shape:'box', position:[0,-1,0], scale:[128,2,128], color:'#4B974B', material:'studs' },
        { shape:'box', position:[0,0.25,0], scale:[8,0.5,8], color:'#D4D7DC', material:'spawn' },
        { shape:'box', position:[16,2,-14], scale:[4,4,4], color:'#0074BD', material:'studs' },
        { shape:'box', position:[22,4,-14], scale:[4,8,4], color:'#C4281C', material:'studs' },
        { shape:'box', position:[28,6,-14], scale:[6,1.5,6], color:'#F5CD30', material:'studs' },
        { shape:'box', position:[0,1.5,-24], scale:[10,3,10], color:'#8E9AAF', material:'brick' },
        { shape:'box', position:[-4,6,-24], scale:[2,6,2], color:'#A3B1C2', material:'plastic' },
        { shape:'box', position:[4,6,-24], scale:[2,6,2], color:'#A3B1C2', material:'plastic' },
        { shape:'box', position:[0,10,-24], scale:[12,2,3], color:'#0074BD', material:'studs' },
        { shape:'sphere', position:[-10,2,12], scale:[4,4,4], color:'#E03E36', material:'smooth' },
        { shape:'cylinder', position:[11,2.5,11], scale:[4,5,4], color:'#2FA4F4', material:'plastic' }
      ];
      eng.beginFrame([22, 14, 28], [2, 3, -6], { skyHorizon:'#B8DCFA', fogNear:80, fogFar:220 }, 52);
      objs.forEach(function (o) { eng.drawObject(o, false); });
      return eng.captureThumbnail();
    } catch (e) { return ''; }
  }

  function gameThumbHtml(g) {
    if (g.thumbnailData) return '<img src="' + g.thumbnailData + '" alt="' + esc(g.title) + '"/>';
    if (g.id === 'baseplate' && state.baseplateThumb) return '<img src="' + state.baseplateThumb + '" alt="Baseplate"/>';
    return '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#2FA4F4,#005B96);color:#fff;font-weight:800;font-size:18px;padding:12px;text-align:center;">' + esc(g.title) + '</div>';
  }

  function gameCardHtml(g) {
    return '<div class="fx-card">' +
      '<div class="fx-card-thumb" data-open-game="' + esc(g.id) + '">' + gameThumbHtml(g) +
      (g.isOfficial ? '<span class="fx-badge fx-badge-official" style="position:absolute;top:6px;left:6px;">OFICIAL</span>' : '') +
      '</div>' +
      '<div class="fx-card-body">' +
      '<div class="fx-card-title" data-open-game="' + esc(g.id) + '">' + esc(g.title) + '</div>' +
      '<div class="fx-card-meta"><span>Por ' + esc(g.creatorName) + (g.creatorIsOfficial ? ' <span class="fx-badge fx-badge-owner">✓</span>' : '') + '</span></div>' +
      '<div class="fx-card-meta"><span>👥 ' + g.onlinePlayers + ' ' + t('players_online') + '</span><span>👁 ' + g.visitCount + '</span></div>' +
      '<div class="fx-card-actions">' +
      '<button class="fx-btn fx-btn-play fx-btn-sm" style="flex:1;" data-play-game="' + esc(g.id) + '">' + t('play') + '</button>' +
      '<button class="fx-btn fx-btn-sm" data-open-game="' + esc(g.id) + '">' + t('details') + '</button>' +
      '</div></div></div>';
  }

  // ---------- BOOT / SPLASH ----------
  async function boot() {
    state.baseplateThumb = generateBaseplateThumb();
    $('splashProgress').style.width = '38%';
    $('splashStatus').textContent = 'Comprobando conexión con el servidor...';
    try {
      state.health = await api('/api/health');
      $('splashProgress').style.width = '72%';
      $('splashStatus').textContent = 'Comprobando actualizaciones...';
      await api('/api/updates');
      $('splashProgress').style.width = '100%';
      $('splashStatus').textContent = '¡Listo!';
    } catch (e) {
      $('splashStatus').textContent = 'Error conectando con FirexServer';
      $('splashSub').textContent = 'Asegúrate de que FirexServer.exe esté ejecutándose en 127.0.0.1:47820.';
      return;
    }

    var modeText = state.health.backendMode === 'supabase' ? 'ONLINE' : 'MODO LOCAL';
    $('authModePill').textContent = modeText;
    $('topModePill').textContent = modeText;
    if (state.health.backendMode === 'supabase') {
      $('authModePill').classList.add('online');
      $('topModePill').classList.add('online');
    }

    // Try existing token or shared DPAPI session bridge
    var restored = false;
    if (state.token) {
      try {
        var me = await api('/api/auth/me');
        state.user = me.user;
        restored = true;
      } catch (e) {
        state.token = '';
        localStorage.removeItem('firex_token');
      }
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

    setTimeout(function () {
      $('splashScreen').style.display = 'none';
      if (restored) enterApp();
      else showAuth('login');
    }, 350);
  }

  // ---------- AUTH SCREENS ----------
  async function showAuth(mode) {
    $('appShell').style.display = 'none';
    $('authScreen').style.display = 'flex';
    var bootInfo = { ownerInitialized: true };
    try { bootInfo = await api('/api/auth/bootstrap-status'); } catch (e) {}

    if (mode === 'login') {
      $('authBody').innerHTML =
        '<h2 style="margin:0 0 12px;font-size:18px;color:#005B96;">Iniciar sesión en Firex</h2>' +
        '<div id="authErr"></div>' +
        '<form id="loginForm">' +
        '<div class="fx-form-row"><label>Usuario o correo electrónico</label><input class="fx-input" id="lgIdent" required autocomplete="username"/></div>' +
        '<div class="fx-form-row"><label>Contraseña</label><input class="fx-input" id="lgPass" type="password" required autocomplete="current-password"/></div>' +
        '<label class="fx-flex" style="margin-bottom:12px;font-size:12px;cursor:pointer;"><input type="checkbox" id="lgRem" checked/> Recordar sesión de forma segura</label>' +
        '<button class="fx-btn fx-btn-primary" style="width:100%;height:34px;" type="submit">INICIAR SESIÓN</button>' +
        '</form>' +
        '<div style="margin-top:12px;display:flex;justify-content:space-between;font-size:12px;">' +
        '<a href="#" id="goReg">Crear cuenta nueva</a>' +
        '<a href="#" id="goRecover">¿Olvidaste tu contraseña?</a>' +
        '</div>' +
        (!bootInfo.ownerInitialized
          ? '<div class="fx-alert fx-alert-warn" style="margin-top:14px;margin-bottom:0;"><strong>Propietario oficial:</strong> la cuenta reservada <strong>Firex</strong> aún no ha sido inicializada.<br/><a href="#" id="goOwnerBoot" style="font-weight:700;">Configurar cuenta propietaria oficial →</a></div>'
          : '');

      $('goReg').onclick = function (e) { e.preventDefault(); showAuth('register'); };
      $('goRecover').onclick = function (e) { e.preventDefault(); showAuth('recover'); };
      if ($('goOwnerBoot')) $('goOwnerBoot').onclick = function (e) { e.preventDefault(); showAuth('owner_boot'); };
      $('loginForm').onsubmit = async function (e) {
        e.preventDefault();
        $('authErr').innerHTML = '';
        try {
          var res = await api('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ identifier: $('lgIdent').value, password: $('lgPass').value, remember: $('lgRem').checked })
          });
          state.token = res.token;
          state.user = res.user;
          localStorage.setItem('firex_token', res.token);
          enterApp();
        } catch (err) {
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>';
        }
      };
    } else if (mode === 'register') {
      $('authBody').innerHTML =
        '<h2 style="margin:0 0 12px;font-size:18px;color:#005B96;">Crear cuenta en Firex</h2>' +
        '<div id="authErr"></div>' +
        '<form id="regForm">' +
        '<div class="fx-form-row"><label>Nombre de usuario (3-20 letras, números o _)</label><input class="fx-input" id="rgUser" required maxlength="20"/></div>' +
        '<div class="fx-form-row"><label>Correo electrónico</label><input class="fx-input" id="rgEmail" type="email" required/></div>' +
        '<div class="fx-form-row"><label>Contraseña (mínimo 6 caracteres)</label><input class="fx-input" id="rgPass" type="password" required/></div>' +
        '<div class="fx-form-row"><label>Confirmar contraseña</label><input class="fx-input" id="rgConf" type="password" required/></div>' +
        '<label class="fx-flex" style="margin-bottom:12px;font-size:12px;cursor:pointer;"><input type="checkbox" id="rgTerms" required/> Acepto los términos de uso y privacidad de Firex</label>' +
        '<button class="fx-btn fx-btn-play" style="width:100%;height:34px;" type="submit">CREAR CUENTA</button>' +
        '</form>' +
        '<div style="margin-top:12px;text-align:center;font-size:12px;"><a href="#" id="goLogin">¿Ya tienes cuenta? Inicia sesión</a></div>';
      $('goLogin').onclick = function (e) { e.preventDefault(); showAuth('login'); };
      $('regForm').onsubmit = async function (e) {
        e.preventDefault();
        $('authErr').innerHTML = '';
        try {
          var res = await api('/api/auth/register', {
            method: 'POST',
            body: JSON.stringify({
              username: $('rgUser').value,
              email: $('rgEmail').value,
              password: $('rgPass').value,
              confirmPassword: $('rgConf').value,
              acceptTerms: $('rgTerms').checked
            })
          });
          state.token = res.token;
          state.user = res.user;
          localStorage.setItem('firex_token', res.token);
          toast('¡Cuenta creada correctamente! Bienvenido a Firex.', 'success');
          enterApp();
        } catch (err) {
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>';
        }
      };
    } else if (mode === 'recover') {
      $('authBody').innerHTML =
        '<h2 style="margin:0 0 12px;font-size:18px;color:#005B96;">Recuperar contraseña</h2>' +
        '<div id="authErr"></div>' +
        '<form id="recForm">' +
        '<div class="fx-form-row"><label>Correo electrónico de tu cuenta</label><input class="fx-input" id="recEmail" type="email" required/></div>' +
        '<button class="fx-btn fx-btn-primary" style="width:100%;">Enviar instrucciones</button>' +
        '</form>' +
        '<div style="margin-top:12px;text-align:center;font-size:12px;"><a href="#" id="goLogin">Volver a iniciar sesión</a></div>';
      $('goLogin').onclick = function (e) { e.preventDefault(); showAuth('login'); };
      $('recForm').onsubmit = async function (e) {
        e.preventDefault();
        try {
          var r = await api('/api/auth/recover', { method: 'POST', body: JSON.stringify({ email: $('recEmail').value }) });
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-info">' + esc(r.message) + '</div>';
        } catch (err) {
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>';
        }
      };
    } else if (mode === 'owner_boot') {
      $('authBody').innerHTML =
        '<h2 style="margin:0 0 8px;font-size:17px;color:#9B1C12;">Inicialización segura de Firex (OWNER)</h2>' +
        '<p class="fx-muted" style="font-size:12px;margin-top:0;">Este asistente de un solo uso crea la cuenta oficial <strong>Firex</strong> sin contraseñas predeterminadas en el código fuente.</p>' +
        '<div id="authErr"></div>' +
        '<div class="fx-form-row"><label>1. Correo del propietario</label><div class="fx-flex"><input class="fx-input" id="obEmail" type="email" placeholder="propietario@dominio.com"/><button class="fx-btn" type="button" id="obSendCode">Generar código</button></div></div>' +
        '<form id="obForm">' +
        '<div class="fx-form-row"><label>2. Código de verificación de 6 dígitos</label><input class="fx-input" id="obCode" required maxlength="6"/></div>' +
        '<div class="fx-form-row"><label>3. Nueva contraseña privada (mínimo 10 caracteres)</label><input class="fx-input" id="obPass" type="password" required/></div>' +
        '<div class="fx-form-row"><label>Confirmar contraseña</label><input class="fx-input" id="obConf" type="password" required/></div>' +
        '<button class="fx-btn fx-btn-danger" style="width:100%;height:34px;" type="submit">ACTIVAR CUENTA OFICIAL FIREX</button>' +
        '</form>' +
        '<div style="margin-top:12px;text-align:center;font-size:12px;"><a href="#" id="goLogin">Cancelar y volver</a></div>';
      $('goLogin').onclick = function (e) { e.preventDefault(); showAuth('login'); };
      $('obSendCode').onclick = async function () {
        try {
          var r = await api('/api/auth/bootstrap-request-code', { method: 'POST', body: JSON.stringify({ email: $('obEmail').value }) });
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-info">' + esc(r.message) + '<br/><code style="font-size:11px;word-break:break-all;">' + esc(r.codeFilePath) + '</code></div>';
        } catch (err) {
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>';
        }
      };
      $('obForm').onsubmit = async function (e) {
        e.preventDefault();
        try {
          var res = await api('/api/auth/bootstrap-complete', {
            method: 'POST',
            body: JSON.stringify({
              email: $('obEmail').value,
              code: $('obCode').value,
              password: $('obPass').value,
              confirmPassword: $('obConf').value
            })
          });
          state.token = res.token;
          state.user = res.user;
          localStorage.setItem('firex_token', res.token);
          toast('¡Cuenta propietaria oficial Firex activada y bloqueada!', 'success');
          enterApp();
        } catch (err) {
          $('authErr').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>';
        }
      };
    }
  }

  // ---------- ENTER MAIN APP ----------
  function enterApp() {
    $('authScreen').style.display = 'none';
    $('appShell').style.display = 'block';
    var isAdm = state.user && (state.user.role === 'OWNER' || state.user.role === 'ADMIN');
    $('navAdminBtn').style.display = isAdm ? 'inline-flex' : 'none';
    $('sideAdminBtn').style.display = isAdm ? 'flex' : 'none';
    $('topUsername').textContent = state.user.username;
    if (state.user.language) window.FirexI18n.setLang(state.user.language);
    applyI18nLabels();

    if (state.health && state.health.announcement) {
      $('globalBanner').innerHTML = '<div class="fx-banner"><span>📢 ' + esc(state.health.announcement) + '</span></div>';
    } else {
      $('globalBanner').innerHTML = '';
    }

    // Presence heartbeat every 25s
    setInterval(function () {
      if (state.token) api('/api/presence/ping', { method: 'POST', body: JSON.stringify({ status: 'online' }) }).catch(function () {});
    }, 25000);
    refreshNotifications();

    var hash = (location.hash || '#home').replace('#', '');
    var parts = hash.split('/');
    navigate(parts[0] || 'home', parts.slice(1).join('/'));
  }

  function applyI18nLabels() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    $('globalSearchInput').placeholder = t('search_placeholder');
  }

  async function refreshNotifications() {
    try {
      var r = await api('/api/notifications');
      state.notifications = r.notifications || [];
      var unread = state.notifications.filter(function (n) { return !n.isRead; }).length;
      $('notifDot').style.display = unread > 0 ? 'flex' : 'none';
      $('notifDot').textContent = String(unread);
    } catch (e) {}
  }

  function launchGame(gameId) {
    location.href = 'file:///android_asset/engine/firex-runtime/player.html?gameId=' + encodeURIComponent(gameId) + '&token=' + encodeURIComponent(state.token);
  }

  function navigate(route, arg) {
    cleanupViewer();
    state.route = route;
    state.routeArg = arg || '';
    location.hash = '#' + route + (arg ? '/' + arg : '');

    document.querySelectorAll('[data-nav]').forEach(function (el) {
      el.classList.toggle('active', el.getAttribute('data-nav') === route);
    });

    if (route === 'home') renderHome();
    else if (route === 'games') renderGames(arg);
    else if (route === 'game') renderGameDetail(arg);
    else if (route === 'catalog') renderCatalog();
    else if (route === 'avatar') renderAvatarEditor();
    else if (route === 'profile') renderProfile(arg || state.user.username);
    else if (route === 'friends') renderFriends();
    else if (route === 'messages') renderMessages(arg);
    else if (route === 'create') renderCreate();
    else if (route === 'admin') renderAdmin();
    else if (route === 'settings') renderSettings();
    else renderHome();
  }

  // ---------- 1. HOME ----------
  async function renderHome() {
    $('pageContainer').innerHTML = '<div class="fx-panel"><div class="fx-panel-body">Cargando inicio...</div></div>';
    var gRes = await api('/api/games');
    state.games = gRes.games || [];
    state.continueIds = gRes.continueIds || [];
    await refreshNotifications();

    var continueGames = state.continueIds.map(function (id) {
      return state.games.find(function (g) { return g.id === id; });
    }).filter(Boolean);
    var recentGames = state.games.slice().sort(function (a, b) { return b.createdAt.localeCompare(a.createdAt); });

    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-body fx-between" style="flex-wrap:wrap;gap:14px;">' +
      '<div class="fx-flex" style="gap:14px;">' +
      '<div style="width:92px;height:92px;border:1px solid #B8B8B8;background:#DCEAF7;border-radius:2px;overflow:hidden;"><canvas id="homeAvCanvas" style="width:100%;height:100%;display:block;"></canvas></div>' +
      '<div><h1 style="margin:0 0 4px;font-size:22px;">' + t('welcome_back') + ' ' + esc(state.user.username) + '!' + roleBadges(state.user.role, state.user.isOfficialOwner) + '</h1>' +
      '<div class="fx-muted" style="font-size:12.5px;">' + (state.health.backendMode === 'local' ? 'Ejecutando en modo local con datos reales guardados en tu equipo.' : 'Conectado a Supabase.') + '</div>' +
      '<div class="fx-flex" style="margin-top:8px;">' +
      '<button class="fx-btn fx-btn-play" data-play-game="baseplate">▶ JUGAR BASEPLATE</button>' +
      '<button class="fx-btn" data-nav="avatar">Editar Avatar</button>' +
      '<button class="fx-btn" data-nav="catalog">Catálogo GRATIS</button>' +
      '</div></div></div></div></div>' +

      '<div class="fx-panel"><div class="fx-panel-header"><span>⭐ ' + t('featured_games') + '</span><a href="#" data-nav="games" style="font-size:12px;">Ver todos →</a></div>' +
      '<div class="fx-panel-body">' + (state.games.length ? '<div class="fx-grid-games">' + state.games.slice(0, 6).map(gameCardHtml).join('') + '</div>' : '<div class="fx-empty">Todavía no hay juegos publicados.</div>') + '</div></div>' +

      (continueGames.length
        ? '<div class="fx-panel"><div class="fx-panel-header"><span>▶ ' + t('continue_playing') + '</span></div><div class="fx-panel-body"><div class="fx-grid-games">' + continueGames.map(gameCardHtml).join('') + '</div></div></div>'
        : '') +

      '<div style="display:grid;grid-template-columns:2fr 1fr;gap:14px;">' +
      '<div class="fx-panel"><div class="fx-panel-header"><span>🆕 ' + t('recent_games') + '</span></div><div class="fx-panel-body">' +
      (recentGames.length ? '<div class="fx-grid-games">' + recentGames.slice(0, 4).map(gameCardHtml).join('') + '</div>' : '<div class="fx-empty">Sin juegos recientes.</div>') +
      '</div></div>' +
      '<div class="fx-panel"><div class="fx-panel-header"><span>🔔 ' + t('activity') + '</span></div><div class="fx-panel-body">' +
      (state.notifications.length
        ? state.notifications.slice(0, 6).map(function (n) {
            return '<div style="padding:7px 0;border-bottom:1px solid #EAEAEA;font-size:12px;"><strong>' + esc(n.title) + '</strong><div class="fx-muted">' + esc(n.body) + '</div></div>';
          }).join('')
        : '<div class="fx-empty">Sin actividad reciente.</div>') +
      '</div></div></div>';

    if ($('homeAvCanvas')) {
      state.activeViewer = Firex3D.createAvatarViewer($('homeAvCanvas'), function () { return state.user.avatar; });
      if (state.activeViewer) state.activeViewer.setAutoSpin(true);
    }
    bindDynamicActions();
  }

  // ---------- 2. GAMES EXPLORER ----------
  async function renderGames(qParam) {
    var genres = [
      ['todos','Todos'], ['populares','Populares'], ['recomendados','Recomendados'], ['recientes','Recientes'],
      ['aventura','Aventura'], ['simulacion','Simulación'], ['construccion','Construcción'],
      ['sandbox','Sandbox'], ['minijuegos','Minijuegos'], ['obby','Obby'], ['creatividad','Creatividad']
    ];
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>🎮 Explorador de Juegos</span><button class="fx-btn fx-btn-primary fx-btn-sm" data-nav="create">+ Crear Juego</button></div>' +
      '<div class="fx-panel-body">' +
      '<div class="fx-tabs" id="genreTabs">' + genres.map(function (g, i) {
        return '<button class="fx-tab ' + (i === 0 ? 'active' : '') + '" data-genre="' + g[0] + '">' + g[1] + '</button>';
      }).join('') + '</div>' +
      '<div id="gamesGridArea">Cargando juegos reales...</div>' +
      '</div></div>';

    async function load(genre) {
      var url = '/api/games?genre=' + encodeURIComponent(genre) + (qParam ? '&q=' + encodeURIComponent(qParam) : '');
      var r = await api(url);
      var list = r.games || [];
      $('gamesGridArea').innerHTML = list.length
        ? '<div class="fx-grid-games">' + list.map(gameCardHtml).join('') + '</div>'
        : '<div class="fx-empty">No hay juegos disponibles en esta categoría todavía.</div>';
      bindDynamicActions();
    }

    document.querySelectorAll('#genreTabs .fx-tab').forEach(function (b) {
      b.onclick = function () {
        document.querySelectorAll('#genreTabs .fx-tab').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        load(b.getAttribute('data-genre'));
      };
    });
    load('todos');
  }

  // ---------- 3. GAME DETAILS ----------
  async function renderGameDetail(gameId) {
    var r = await api('/api/games/' + encodeURIComponent(gameId));
    var g = r.game;
    var servers = r.servers || [];
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-body">' +
      '<div style="display:grid;grid-template-columns:1.45fr 1fr;gap:18px;">' +
      '<div class="game-hero">' + gameThumbHtml(g) + '</div>' +
      '<div style="display:flex;flex-direction:column;gap:10px;">' +
      '<h1 style="margin:0;font-size:24px;">' + esc(g.title) + (g.isOfficial ? ' <span class="fx-badge fx-badge-official">OFICIAL</span>' : '') + '</h1>' +
      '<div>Creador: <a href="#" data-open-profile="' + esc(g.creatorName) + '"><strong>' + esc(g.creatorName) + '</strong></a>' + roleBadges(g.creatorRole, g.creatorIsOfficial) + '</div>' +
      '<div class="fx-stat-grid" style="grid-template-columns:1fr 1fr;">' +
      '<div class="fx-stat-box"><div class="fx-stat-val">' + g.onlinePlayers + '</div><div class="fx-stat-label">Conectados reales</div></div>' +
      '<div class="fx-stat-box"><div class="fx-stat-val">' + g.visitCount + '</div><div class="fx-stat-label">Visitas reales</div></div>' +
      '</div>' +
      '<div style="font-size:12px;" class="fx-muted">Género: <strong>' + esc(g.genre) + '</strong> · Versión: <strong>v' + g.currentVersion + '</strong><br/>Creado: ' + fmtDate(g.createdAt) + ' · Actualizado: ' + fmtDate(g.updatedAt) + '</div>' +
      '<div style="margin-top:auto;display:flex;gap:8px;flex-wrap:wrap;">' +
      '<button class="fx-btn fx-btn-play fx-btn-lg" style="flex:1;" data-play-game="' + esc(g.id) + '">▶ ' + t('play') + '</button>' +
      '<button class="fx-btn fx-btn-lg" id="btnFavToggle">' + (g.isFavorite ? '★ ' + t('favorited') : '☆ ' + t('favorite')) + '</button>' +
      '</div></div></div>' +
      '<div class="fx-tabs" style="margin-top:18px;"><button class="fx-tab active">Descripción</button><button class="fx-tab" id="tabSrv">Servidores (' + servers.length + ')</button></div>' +
      '<div id="gdTabBody" style="white-space:pre-wrap;font-size:13.5px;line-height:1.55;">' + esc(g.description) + '</div>' +
      '<div style="margin-top:16px;"><button class="fx-btn fx-btn-sm" id="btnReportGame">⚑ Reportar juego</button></div>' +
      '</div></div>' +
      (r.related && r.related.length
        ? '<div class="fx-panel"><div class="fx-panel-header"><span>Juegos relacionados</span></div><div class="fx-panel-body"><div class="fx-grid-games">' + r.related.map(gameCardHtml).join('') + '</div></div></div>'
        : '');

    $('btnFavToggle').onclick = async function () {
      var res = await api('/api/games/' + encodeURIComponent(g.id) + '/favorite', { method: 'POST' });
      $('btnFavToggle').textContent = res.isFavorite ? '★ ' + t('favorited') : '☆ ' + t('favorite');
      toast(res.isFavorite ? 'Añadido a favoritos.' : 'Eliminado de favoritos.', 'success');
    };
    $('btnReportGame').onclick = function () {
      renderModal('Reportar juego', '<div class="fx-form-row"><label>Motivo</label><textarea class="fx-textarea" id="repReason" rows="3" placeholder="Describe el problema..."></textarea></div>',
        '<button class="fx-btn fx-btn-danger" id="repSend">Enviar denuncia</button>');
      $('repSend').onclick = async function () {
        await api('/api/reports', { method: 'POST', body: JSON.stringify({ targetType: 'game', targetId: g.id, reason: $('repReason').value }) });
        closeModal();
        toast('Denuncia registrada correctamente.', 'success');
      };
    };
    $('tabSrv').onclick = function () {
      $('gdTabBody').innerHTML = servers.length
        ? servers.map(function (s) {
            return '<div class="fx-panel" style="margin-bottom:8px;"><div class="fx-panel-body fx-between"><div><strong>' + esc(s.region) + '</strong> <span class="fx-badge fx-badge-local">SESIÓN LOCAL</span><div class="fx-muted" style="font-size:12px;">' + s.currentPlayers + ' / ' + s.maxPlayers + ' jugadores</div></div><button class="fx-btn fx-btn-play fx-btn-sm" data-play-game="' + esc(g.id) + '">Unirse</button></div></div>';
          }).join('')
        : '<div class="fx-empty">Actualmente hay 0 servidores activos. Pulsa <strong>JUGAR</strong> para abrir una sesión local real.</div>';
      bindDynamicActions();
    };
    bindDynamicActions();
  }

  // ---------- 4. CATALOG ----------
  async function renderCatalog() {
    var cats = [
      ['all','Todo'], ['hats','Sombreros'], ['hair','Pelo'], ['faces','Caras'],
      ['shirts','Camisetas'], ['pants','Pantalones'], ['accessories','Accesorios'], ['other','Otros']
    ];
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>🛒 Catálogo de Firex</span><span class="fx-badge fx-badge-free">OBJETOS INICIALES GRATIS</span></div>' +
      '<div class="fx-panel-body">' +
      '<div class="fx-tabs" id="catTabs">' + cats.map(function (c, i) {
        return '<button class="fx-tab ' + (i === 0 ? 'active' : '') + '" data-cat="' + c[0] + '">' + c[1] + '</button>';
      }).join('') + '</div>' +
      '<div id="catGrid">Cargando catálogo...</div>' +
      '</div></div>';

    async function load(cat) {
      var r = await api('/api/catalog?category=' + encodeURIComponent(cat));
      state.catalog = r.items || [];
      if (!state.catalog.length) {
        $('catGrid').innerHTML = '<div class="fx-empty">No hay artículos en esta categoría.</div>';
        return;
      }
      $('catGrid').innerHTML = '<div class="fx-grid-catalog">' + state.catalog.map(function (it) {
        return '<div class="fx-card">' +
          '<div class="fx-card-thumb square" data-open-item="' + esc(it.id) + '"><canvas id="thumb-' + esc(it.id) + '" width="180" height="180"></canvas>' +
          (it.owned ? '<span class="fx-badge fx-badge-admin" style="position:absolute;top:5px;right:5px;">TUYO</span>' : '') +
          '</div>' +
          '<div class="fx-card-body">' +
          '<div class="fx-card-title" data-open-item="' + esc(it.id) + '">' + esc(it.name) + '</div>' +
          '<div class="fx-card-meta"><span>Por ' + esc(it.creatorName) + '</span>' +
          (it.isFree ? '<span class="fx-badge fx-badge-free">' + t('free') + '</span>' : '<strong>' + it.price + '</strong>') + '</div>' +
          '<div class="fx-card-actions">' +
          (it.owned
            ? '<button class="fx-btn fx-btn-sm" style="flex:1;" data-equip-item="' + esc(it.id) + '">' + (it.equipped ? 'Quitar' : 'Equipar') + '</button>'
            : '<button class="fx-btn fx-btn-play fx-btn-sm" style="flex:1;" data-claim-item="' + esc(it.id) + '">' + t('get_item') + '</button>') +
          '</div></div></div>';
      }).join('') + '</div>';

      // Render real 3D thumbnails
      setTimeout(function () {
        state.catalog.forEach(function (it) {
          var c = $('thumb-' + it.id);
          if (c) Firex3D.renderItemThumbnail(c, it);
        });
      }, 20);

      document.querySelectorAll('[data-claim-item]').forEach(function (b) {
        b.onclick = async function () {
          var id = b.getAttribute('data-claim-item');
          try {
            await api('/api/catalog/claim', { method: 'POST', body: JSON.stringify({ itemId: id }) });
            toast('¡Artículo añadido GRATIS a tu inventario!', 'success');
            load(cat);
          } catch (err) { toast(err.message, 'error'); }
        };
      });
      document.querySelectorAll('[data-equip-item]').forEach(function (b) {
        b.onclick = async function () {
          var id = b.getAttribute('data-equip-item');
          var eq = state.user.avatar.equippedItems.slice();
          var idx = eq.indexOf(id);
          if (idx >= 0) eq.splice(idx, 1); else eq.push(id);
          state.user.avatar.equippedItems = eq;
          await api('/api/avatar', { method: 'POST', body: JSON.stringify(state.user.avatar) });
          toast('Avatar actualizado.', 'success');
          load(cat);
        };
      });
      document.querySelectorAll('[data-open-item]').forEach(function (el) {
        el.onclick = function () {
          var it = state.catalog.find(function (x) { return x.id === el.getAttribute('data-open-item'); });
          if (!it) return;
          renderModal(it.name,
            '<div style="display:flex;gap:14px;">' +
            '<div style="width:180px;height:180px;border:1px solid #CCC;background:#F2F5F8;flex-shrink:0;"><canvas id="modalItemCanvas" width="180" height="180" style="width:100%;height:100%;"></canvas></div>' +
            '<div><div style="margin-bottom:6px;">' + (it.isFree ? '<span class="fx-badge fx-badge-free">GRATIS (Precio: 0)</span>' : 'Precio: ' + it.price) + '</div>' +
            '<p style="margin:6px 0;">' + esc(it.description) + '</p>' +
            '<div class="fx-muted" style="font-size:12px;">Creador: ' + esc(it.creatorName) + '<br/>Publicado: ' + fmtDate(it.createdAt) + '</div></div></div>',
            it.owned
              ? '<button class="fx-btn fx-btn-primary" id="mEquipBtn">' + (it.equipped ? 'Quitar' : 'Equipar') + '</button><button class="fx-btn" id="mOk">Cerrar</button>'
              : '<button class="fx-btn fx-btn-play" id="mClaimBtn">CONSEGUIR GRATIS</button><button class="fx-btn" id="mOk">Cerrar</button>'
          );
          Firex3D.renderItemThumbnail($('modalItemCanvas'), it);
          if ($('mClaimBtn')) $('mClaimBtn').onclick = async function () {
            try {
              await api('/api/catalog/claim', { method: 'POST', body: JSON.stringify({ itemId: it.id }) });
              toast('¡Conseguido! Guardado en tu inventario.', 'success');
              closeModal(); load(cat);
            } catch (err) { toast(err.message, 'error'); }
          };
          if ($('mEquipBtn')) $('mEquipBtn').onclick = async function () {
            var eq = state.user.avatar.equippedItems.slice();
            var idx = eq.indexOf(it.id);
            if (idx >= 0) eq.splice(idx, 1); else eq.push(it.id);
            state.user.avatar.equippedItems = eq;
            await api('/api/avatar', { method: 'POST', body: JSON.stringify(state.user.avatar) });
            toast('Avatar actualizado.', 'success');
            closeModal(); load(cat);
          };
        };
      });
    }

    document.querySelectorAll('#catTabs .fx-tab').forEach(function (b) {
      b.onclick = function () {
        document.querySelectorAll('#catTabs .fx-tab').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        load(b.getAttribute('data-cat'));
      };
    });
    load('all');
  }

  // ---------- 5. AVATAR EDITOR ----------
  async function renderAvatarEditor() {
    var invRes = await api('/api/inventory');
    state.inventory = invRes.items || [];
    state.user.avatar = invRes.avatar || state.user.avatar;
    var draft = JSON.parse(JSON.stringify(state.user.avatar));
    var palette = ['#F5CD30','#E8B982','#A16B43','#0074BD','#2FA4F4','#C4281C','#02B757','#4B974B','#6B3FA0','#F2F3F3','#52606D','#2B3A4A','#1B2A35'];
    var parts = [
      ['headColor','Cabeza'], ['torsoColor','Torso'], ['leftArmColor','Brazo izq.'],
      ['rightArmColor','Brazo der.'], ['leftLegColor','Pierna izq.'], ['rightLegColor','Pierna der.']
    ];
    var selPart = 'torsoColor';

    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>🧍 Editor de Avatar 3D</span>' +
      '<div class="fx-flex"><button class="fx-btn fx-btn-sm" id="avReset">' + t('reset_avatar') + '</button><button class="fx-btn fx-btn-play fx-btn-sm" id="avSave">💾 ' + t('save_changes') + '</button></div></div>' +
      '<div class="fx-panel-body">' +
      '<div style="display:grid;grid-template-columns:340px 1fr;gap:16px;">' +
      '<div><div class="avatar-viewer-box"><canvas id="avEditCanvas"></canvas>' +
      '<div class="avatar-controls">' +
      '<button class="fx-btn fx-btn-sm" id="avFront">Frente</button>' +
      '<button class="fx-btn fx-btn-sm" id="avBack">Espalda</button>' +
      '<button class="fx-btn fx-btn-sm" id="avZoomIn">+</button>' +
      '<button class="fx-btn fx-btn-sm" id="avZoomOut">−</button>' +
      '</div></div><div class="fx-muted" style="font-size:11px;text-align:center;margin-top:5px;">Arrastra para rotar el personaje · Rueda para acercar/alejar</div></div>' +
      '<div>' +
      '<div class="fx-tabs"><button class="fx-tab active" id="avTabInv">Inventario (' + state.inventory.length + ')</button><button class="fx-tab" id="avTabCol">Colores del cuerpo</button></div>' +
      '<div id="avRightBody"></div>' +
      '</div></div></div></div>';

    state.activeViewer = Firex3D.createAvatarViewer($('avEditCanvas'), function () { return draft; });
    $('avFront').onclick = function () { state.activeViewer.setViewFront(); };
    $('avBack').onclick = function () { state.activeViewer.setViewBack(); };
    $('avZoomIn').onclick = function () { state.activeViewer.zoomIn(); };
    $('avZoomOut').onclick = function () { state.activeViewer.zoomOut(); };

    function showInv() {
      $('avTabInv').classList.add('active'); $('avTabCol').classList.remove('active');
      if (!state.inventory.length) {
        $('avRightBody').innerHTML = '<div class="fx-empty">Aún no tienes objetos. Visita el <a href="#" data-nav="catalog">Catálogo</a> para conseguir artículos GRATIS.</div>';
        bindDynamicActions();
        return;
      }
      $('avRightBody').innerHTML = '<div class="fx-grid-catalog">' + state.inventory.map(function (it) {
        var isEq = draft.equippedItems.indexOf(it.id) >= 0;
        return '<div class="fx-card"><div class="fx-card-thumb square"><canvas id="invt-' + esc(it.id) + '" width="140" height="140"></canvas>' +
          (isEq ? '<span class="fx-badge fx-badge-free" style="position:absolute;top:4px;left:4px;">EQUIPADO</span>' : '') + '</div>' +
          '<div class="fx-card-body"><div class="fx-card-title">' + esc(it.name) + '</div>' +
          '<button class="fx-btn fx-btn-sm ' + (isEq ? 'fx-btn-danger' : 'fx-btn-primary') + '" data-toggle-eq="' + esc(it.id) + '">' + (isEq ? 'Quitar' : 'Equipar') + '</button></div></div>';
      }).join('') + '</div>';
      setTimeout(function () {
        state.inventory.forEach(function (it) {
          var c = $('invt-' + it.id); if (c) Firex3D.renderItemThumbnail(c, it);
        });
      }, 20);
      document.querySelectorAll('[data-toggle-eq]').forEach(function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-toggle-eq');
          var idx = draft.equippedItems.indexOf(id);
          if (idx >= 0) draft.equippedItems.splice(idx, 1); else draft.equippedItems.push(id);
          showInv();
        };
      });
    }

    function showColors() {
      $('avTabCol').classList.add('active'); $('avTabInv').classList.remove('active');
      $('avRightBody').innerHTML =
        '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;">' + parts.map(function (p) {
          return '<button class="fx-btn fx-btn-sm ' + (selPart === p[0] ? 'fx-btn-primary' : '') + '" data-part="' + p[0] + '">' + p[1] + '</button>';
        }).join('') + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' + palette.map(function (hex) {
          return '<span class="color-swatch ' + (draft[selPart] === hex ? 'active' : '') + '" data-hex="' + hex + '" style="background:' + hex + ';" title="' + hex + '"></span>';
        }).join('') + '</div>';
      document.querySelectorAll('[data-part]').forEach(function (b) {
        b.onclick = function () { selPart = b.getAttribute('data-part'); showColors(); };
      });
      document.querySelectorAll('[data-hex]').forEach(function (s) {
        s.onclick = function () { draft[selPart] = s.getAttribute('data-hex'); showColors(); };
      });
    }

    $('avTabInv').onclick = showInv;
    $('avTabCol').onclick = showColors;
    $('avSave').onclick = async function () {
      var r = await api('/api/avatar', { method: 'POST', body: JSON.stringify(draft) });
      state.user.avatar = r.avatar;
      toast('Avatar guardado permanentemente.', 'success');
    };
    $('avReset').onclick = async function () {
      var r = await api('/api/avatar/reset', { method: 'POST' });
      state.user.avatar = r.avatar;
      draft = JSON.parse(JSON.stringify(r.avatar));
      toast('Apariencia restaurada a valores predeterminados.', 'success');
      showInv();
    };
    showInv();
  }

  // ---------- 6. PROFILE ----------
  async function renderProfile(username) {
    var r;
    try { r = await api('/api/users/' + encodeURIComponent(username)); }
    catch (err) { $('pageContainer').innerHTML = '<div class="fx-alert fx-alert-error">' + esc(err.message) + '</div>'; return; }
    var p = r.profile;
    var isSelf = p.id === state.user.id;
    $('pageContainer').innerHTML =
      '<div class="fx-panel ' + (p.isOfficialOwner ? 'owner-profile-hdr' : '') + '"><div class="fx-panel-body" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap;">' +
      '<div style="width:150px;height:150px;border:1px solid #B8B8B8;background:#DCEAF7;"><canvas id="profAvCanvas" style="width:100%;height:100%;display:block;"></canvas></div>' +
      '<div style="flex:1;min-width:220px;">' +
      '<h1 style="margin:0 0 6px;font-size:26px;">' + esc(p.username) + roleBadges(p.role, p.isOfficialOwner) + '</h1>' +
      (p.isOfficialOwner ? '<div style="font-weight:700;color:#8A1A11;font-size:12px;margin-bottom:6px;">★ PROPIETARIO OFICIAL DE LA PLATAFORMA FIREX</div>' : '') +
      '<div style="margin-bottom:6px;"><span class="fx-badge ' + (p.online ? 'fx-badge-online' : 'fx-badge-offline') + '">' + (p.presence === 'in_game' ? 'EN JUEGO' : (p.presence === 'in_studios' ? 'EN STUDIOS' : (p.online ? 'ONLINE' : 'OFFLINE'))) + '</span> · Miembro desde: <strong>' + fmtDate(p.createdAt) + '</strong></div>' +
      '<p style="margin:6px 0 12px;">' + esc(p.bio) + '</p>' +
      '<div class="fx-flex">' +
      (isSelf
        ? '<button class="fx-btn fx-btn-primary" data-nav="avatar">Editar Avatar</button>'
        : (r.friendStatus === 'friends' ? '<span class="fx-badge fx-badge-free">AMIGOS</span>'
           : r.friendStatus === 'pending_sent' ? '<button class="fx-btn" disabled>Solicitud enviada</button>'
           : '<button class="fx-btn fx-btn-primary" id="btnAddFr">Añadir amigo</button>') +
          '<button class="fx-btn" id="btnMsgUser">Enviar mensaje</button>') +
      '</div></div></div></div>' +
      '<div class="fx-panel"><div class="fx-panel-header"><span>Juegos creados (' + r.createdGames.length + ')</span></div><div class="fx-panel-body">' +
      (r.createdGames.length ? '<div class="fx-grid-games">' + r.createdGames.map(function (g) {
        g.creatorName = p.username; g.creatorIsOfficial = p.isOfficialOwner; return gameCardHtml(g);
      }).join('') + '</div>' : '<div class="fx-empty">Este usuario aún no ha publicado juegos.</div>') + '</div></div>' +
      '<div class="fx-panel"><div class="fx-panel-header"><span>Amigos (' + r.friends.length + ')</span></div><div class="fx-panel-body">' +
      (r.friends.length ? '<div class="fx-flex-wrap">' + r.friends.map(function (f) {
        return '<button class="fx-btn" data-open-profile="' + esc(f.username) + '">' + esc(f.username) + '</button>';
      }).join('') + '</div>' : '<div class="fx-empty">Sin amigos todavía.</div>') + '</div></div>';

    state.activeViewer = Firex3D.createAvatarViewer($('profAvCanvas'), function () { return p.avatar; });
    if ($('btnAddFr')) $('btnAddFr').onclick = async function () {
      await api('/api/friends/request', { method: 'POST', body: JSON.stringify({ targetUserId: p.id }) });
      toast('Solicitud de amistad enviada.', 'success');
      renderProfile(p.username);
    };
    if ($('btnMsgUser')) $('btnMsgUser').onclick = function () { navigate('messages', p.username); };
    bindDynamicActions();
  }

  // ---------- 7. FRIENDS ----------
  async function renderFriends() {
    var r = await api('/api/friends');
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>👥 Amigos y solicitudes</span></div>' +
      '<div class="fx-panel-body">' +
      '<div class="fx-flex" style="margin-bottom:14px;"><input class="fx-input" id="frSearch" placeholder="Buscar usuarios registrados..." style="max-width:300px;"/><button class="fx-btn fx-btn-primary" id="frSearchBtn">Buscar</button></div>' +
      '<div id="frSearchResults"></div>' +
      '<h3>Solicitudes recibidas (' + r.incoming.length + ')</h3>' +
      (r.incoming.length ? r.incoming.map(function (req) {
        return '<div class="fx-panel"><div class="fx-panel-body fx-between"><strong>' + esc(req.user.username) + '</strong><div class="fx-flex"><button class="fx-btn fx-btn-play fx-btn-sm" data-fr-act="accept" data-fr-id="' + esc(req.id) + '">Aceptar</button><button class="fx-btn fx-btn-danger fx-btn-sm" data-fr-act="decline" data-fr-id="' + esc(req.id) + '">Rechazar</button></div></div></div>';
      }).join('') : '<div class="fx-empty" style="margin-bottom:12px;">No tienes solicitudes pendientes.</div>') +
      '<h3>Mis amigos (' + r.friends.length + ')</h3>' +
      (r.friends.length ? '<div class="fx-grid-games">' + r.friends.map(function (f) {
        return '<div class="fx-card"><div class="fx-card-body"><div class="fx-between"><strong>' + esc(f.username) + '</strong><span class="fx-badge ' + (f.online ? 'fx-badge-online' : 'fx-badge-offline') + '">' + (f.online ? 'ONLINE' : 'OFFLINE') + '</span></div>' +
          '<div class="fx-card-actions"><button class="fx-btn fx-btn-sm" data-open-profile="' + esc(f.username) + '">Perfil</button><button class="fx-btn fx-btn-sm" data-invite="' + esc(f.username) + '">Invitar</button><button class="fx-btn fx-btn-danger fx-btn-sm" data-fr-act="remove" data-fr-id="' + esc(f.id) + '">✕</button></div></div></div>';
      }).join('') + '</div>' : '<div class="fx-empty">Todavía no has añadido amigos.</div>') +
      '</div></div>';

    $('frSearchBtn').onclick = async function () {
      var res = await api('/api/users/search?q=' + encodeURIComponent($('frSearch').value));
      var users = (res.users || []).filter(function (u) { return u.id !== state.user.id; });
      $('frSearchResults').innerHTML = users.length
        ? '<div class="fx-panel" style="margin-bottom:12px;"><div class="fx-panel-body">' + users.map(function (u) {
            return '<div class="fx-between" style="padding:5px 0;border-bottom:1px solid #EEE;"><span><strong>' + esc(u.username) + '</strong>' + roleBadges(u.role, u.isOfficialOwner) + '</span><div class="fx-flex"><button class="fx-btn fx-btn-sm" data-open-profile="' + esc(u.username) + '">Perfil</button><button class="fx-btn fx-btn-primary fx-btn-sm" data-add-u="' + esc(u.id) + '">Añadir</button></div></div>';
          }).join('') + '</div></div>'
        : '<div class="fx-muted" style="margin-bottom:10px;">No se encontraron usuarios.</div>';
      document.querySelectorAll('[data-add-u]').forEach(function (b) {
        b.onclick = async function () {
          try { await api('/api/friends/request', { method: 'POST', body: JSON.stringify({ targetUserId: b.getAttribute('data-add-u') }) }); toast('Solicitud enviada.', 'success'); }
          catch (err) { toast(err.message, 'error'); }
        };
      });
      bindDynamicActions();
    };
    document.querySelectorAll('[data-fr-act]').forEach(function (b) {
      b.onclick = async function () {
        await api('/api/friends/respond', { method: 'POST', body: JSON.stringify({ requestId: b.getAttribute('data-fr-id'), action: b.getAttribute('data-fr-act') }) });
        toast('Actualizado.', 'success');
        renderFriends();
      };
    });
    document.querySelectorAll('[data-invite]').forEach(function (b) {
      b.onclick = async function () {
        var to = b.getAttribute('data-invite');
        await api('/api/messages/send', { method: 'POST', body: JSON.stringify({ recipient: to, subject: '¡Invitación a Baseplate!', body: '¡Ven a jugar conmigo en Baseplate!', inviteGameId: 'baseplate' }) });
        toast('Invitación enviada a ' + to, 'success');
      };
    });
    bindDynamicActions();
  }

  // ---------- 8. MESSAGES ----------
  async function renderMessages(prefillTo) {
    var r = await api('/api/messages');
    var msgs = r.messages || [];
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>✉ Mensajes privados</span><button class="fx-btn fx-btn-primary fx-btn-sm" id="btnNewMsg">Nuevo mensaje</button></div>' +
      '<div class="fx-panel-body">' +
      (msgs.length ? '<table class="fx-table"><thead><tr><th>Dirección</th><th>Asunto</th><th>Mensaje</th><th>Fecha</th></tr></thead><tbody>' +
        msgs.map(function (m) {
          return '<tr><td><strong>' + (m.isIncoming ? 'De: ' + esc(m.senderName) : 'Para: ' + esc(m.recipientName)) + '</strong></td>' +
            '<td>' + esc(m.subject) + (m.inviteGameId ? ' <button class="fx-btn fx-btn-play fx-btn-sm" data-play-game="' + esc(m.inviteGameId) + '">Unirse</button>' : '') + '</td>' +
            '<td>' + esc(m.body) + '</td><td>' + fmtDate(m.createdAt) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="fx-empty">No tienes mensajes todavía.</div>') +
      '</div></div>';

    function openCompose(to) {
      renderModal('Enviar mensaje',
        '<div class="fx-form-row"><label>Usuario destinatario</label><input class="fx-input" id="msgTo" value="' + esc(to || '') + '"/></div>' +
        '<div class="fx-form-row"><label>Asunto</label><input class="fx-input" id="msgSubj"/></div>' +
        '<div class="fx-form-row"><label>Mensaje</label><textarea class="fx-textarea" id="msgBody" rows="4"></textarea></div>',
        '<button class="fx-btn fx-btn-primary" id="msgSend">Enviar</button><button class="fx-btn" id="mOk">Cancelar</button>'
      );
      $('msgSend').onclick = async function () {
        try {
          await api('/api/messages/send', { method: 'POST', body: JSON.stringify({ recipient: $('msgTo').value, subject: $('msgSubj').value, body: $('msgBody').value }) });
          closeModal(); toast('Mensaje enviado.', 'success'); renderMessages();
        } catch (err) { toast(err.message, 'error'); }
      };
    }
    $('btnNewMsg').onclick = function () { openCompose(''); };
    if (prefillTo) openCompose(prefillTo);
    bindDynamicActions();
  }

  // ---------- 9. CREATE / LAUNCH FIREX STUDIOS ----------
  async function renderCreate() {
    var r = await api('/api/games');
    var mine = (r.games || []).filter(function (g) { return g.creatorId === state.user.id; });
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>🛠 Crear juegos con Firex Studios</span></div>' +
      '<div class="fx-panel-body">' +
      '<div class="fx-between" style="flex-wrap:wrap;gap:14px;background:#EBF4FC;border:1px solid #9FC6E8;padding:16px;border-radius:2px;margin-bottom:16px;">' +
      '<div style="max-width:540px;"><h2 style="margin:0 0 6px;color:#004B7A;">FIREX STUDIOS — Editor 3D independiente</h2>' +
      '<p style="margin:0;font-size:13px;">Abre la aplicación independiente <strong>Firex Studios</strong> para crear mundos 3D, construir bloques, escribir scripts en GDScript, probar tu juego localmente y publicarlo directamente en el catálogo de Firex.</p></div>' +
      '<button class="fx-btn fx-btn-primary fx-btn-lg" id="btnLaunchStudios">🚀 ABRIR FIREX STUDIOS</button>' +
      '</div>' +
      '<h3>Mis juegos publicados (' + mine.length + ')</h3>' +
      (mine.length ? '<div class="fx-grid-games">' + mine.map(gameCardHtml).join('') + '</div>' : '<div class="fx-empty">Aún no has publicado juegos. ¡Crea tu primer juego en Firex Studios!</div>') +
      '</div></div>';

    $('btnLaunchStudios').onclick = async function () {
      var res = await api('/api/launcher/open-studios', { method: 'POST' });
      if (res.launched) toast('Abriendo aplicación independiente Firex Studios...', 'success');
      else location.href = 'file:///android_asset/studios/index.html';
    };
    bindDynamicActions();
  }

  // ---------- 10. ADMIN PANEL (REAL SERVER RBAC) ----------
  async function renderAdmin() {
    if (!state.user || (state.user.role !== 'OWNER' && state.user.role !== 'ADMIN')) {
      $('pageContainer').innerHTML = '<div class="fx-alert fx-alert-error">Acceso denegado. Esta sección es exclusiva para administradores reales verificados en el servidor.</div>';
      return;
    }
    var dash = await api('/api/admin/dashboard');
    var st = dash.stats;
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>🛡 Panel de Administración — Firex</span><span class="fx-badge fx-badge-owner">' + esc(state.user.role) + '</span></div>' +
      '<div class="fx-panel-body">' +
      '<div class="fx-tabs" id="admTabs">' +
      '<button class="fx-tab active" data-at="dash">Dashboard</button>' +
      '<button class="fx-tab" data-at="users">Usuarios</button>' +
      '<button class="fx-tab" data-at="games">Juegos</button>' +
      '<button class="fx-tab" data-at="catalog">Catálogo</button>' +
      '<button class="fx-tab" data-at="platform">Plataforma</button>' +
      '<button class="fx-tab" data-at="audit">Auditoría</button>' +
      '</div><div id="admBody"></div></div></div>';

    async function showTab(tab) {
      document.querySelectorAll('#admTabs .fx-tab').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-at') === tab); });
      if (tab === 'dash') {
        $('admBody').innerHTML = '<div class="fx-stat-grid">' +
          '<div class="fx-stat-box"><div class="fx-stat-val">' + st.registeredUsers + '</div><div class="fx-stat-label">Usuarios registrados</div></div>' +
          '<div class="fx-stat-box"><div class="fx-stat-val">' + st.onlineUsers + '</div><div class="fx-stat-label">Usuarios online</div></div>' +
          '<div class="fx-stat-box"><div class="fx-stat-val">' + st.publishedGames + '</div><div class="fx-stat-label">Juegos publicados</div></div>' +
          '<div class="fx-stat-box"><div class="fx-stat-val">' + st.activeGames + '</div><div class="fx-stat-label">Juegos activos</div></div>' +
          '<div class="fx-stat-box"><div class="fx-stat-val">' + st.totalVisits + '</div><div class="fx-stat-label">Visitas reales</div></div>' +
          '<div class="fx-stat-box"><div class="fx-stat-val">' + st.catalogItems + '</div><div class="fx-stat-label">Artículos catálogo</div></div>' +
          '</div>';
      } else if (tab === 'users') {
        var ur = await api('/api/admin/users');
        $('admBody').innerHTML = '<table class="fx-table"><thead><tr><th>Usuario</th><th>Rol</th><th>Registro</th><th>Estado</th><th>Acción</th></tr></thead><tbody>' +
          ur.users.map(function (u) {
            return '<tr><td><strong>' + esc(u.username) + '</strong></td><td>' + esc(u.role) + '</td><td>' + fmtDate(u.createdAt) + '</td>' +
              '<td>' + (u.isSuspended ? '<span class="fx-badge fx-badge-owner">SUSPENDIDO</span>' : '<span class="fx-badge fx-badge-free">ACTIVO</span>') + '</td>' +
              '<td>' + (u.isOfficialOwner ? '—' : '<button class="fx-btn fx-btn-sm ' + (u.isSuspended ? 'fx-btn-play' : 'fx-btn-danger') + '" data-mod-u="' + esc(u.id) + '" data-act="' + (u.isSuspended ? 'unsuspend' : 'suspend') + '">' + (u.isSuspended ? 'Reactivar' : 'Suspender') + '</button>') + '</td></tr>';
          }).join('') + '</tbody></table>';
        document.querySelectorAll('[data-mod-u]').forEach(function (b) {
          b.onclick = async function () {
            await api('/api/admin/users/moderate', { method: 'POST', body: JSON.stringify({ userId: b.getAttribute('data-mod-u'), action: b.getAttribute('data-act'), reason: 'Moderación desde Admin Panel.' }) });
            toast('Usuario actualizado.', 'success'); showTab('users');
          };
        });
      } else if (tab === 'games') {
        var gr = await api('/api/admin/games');
        $('admBody').innerHTML = '<table class="fx-table"><thead><tr><th>Juego</th><th>Creador</th><th>Visitas</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>' +
          gr.games.map(function (g) {
            return '<tr><td><strong>' + esc(g.Title) + '</strong></td><td>' + esc(g.CreatorName) + '</td><td>' + g.VisitCount + '</td>' +
              '<td>' + (g.IsDeleted ? 'Eliminado' : (g.IsHidden ? 'Oculto' : 'Visible')) + '</td>' +
              '<td class="fx-flex"><button class="fx-btn fx-btn-sm" data-mg="' + esc(g.Id) + '" data-act="hide">Ocultar</button><button class="fx-btn fx-btn-sm fx-btn-play" data-mg="' + esc(g.Id) + '" data-act="restore">Restaurar</button><button class="fx-btn fx-btn-sm fx-btn-danger" data-mg="' + esc(g.Id) + '" data-act="delete">Eliminar</button></td></tr>';
          }).join('') + '</tbody></table>';
        document.querySelectorAll('[data-mg]').forEach(function (b) {
          b.onclick = async function () {
            await api('/api/admin/games/moderate', { method: 'POST', body: JSON.stringify({ gameId: b.getAttribute('data-mg'), action: b.getAttribute('data-act') }) });
            toast('Juego actualizado.', 'success'); showTab('games');
          };
        });
      } else if (tab === 'catalog') {
        $('admBody').innerHTML =
          '<form id="admCatForm" style="max-width:460px;">' +
          '<div class="fx-form-row"><label>Nombre del artículo</label><input class="fx-input" id="acName" required/></div>' +
          '<div class="fx-form-row"><label>Categoría</label><select class="fx-select" id="acCat"><option value="hats">Sombreros</option><option value="hair">Pelo</option><option value="shirts">Camisetas</option><option value="pants">Pantalones</option><option value="accessories">Accesorios</option></select></div>' +
          '<div class="fx-form-row"><label>Precio (0 = GRATIS)</label><input class="fx-input" id="acPrice" type="number" min="0" value="0"/></div>' +
          '<div class="fx-form-row"><label>Color principal</label><input class="fx-input" id="acCol" type="color" value="#0074BD"/></div>' +
          '<div class="fx-form-row"><label>Descripción</label><textarea class="fx-textarea" id="acDesc" rows="2"></textarea></div>' +
          '<button class="fx-btn fx-btn-play" type="submit">Publicar artículo</button></form>';
        $('admCatForm').onsubmit = async function (e) {
          e.preventDefault();
          await api('/api/admin/catalog', { method: 'POST', body: JSON.stringify({ name: $('acName').value, category: $('acCat').value, price: Number($('acPrice').value), colorHex: $('acCol').value, description: $('acDesc').value, isActive: true }) });
          toast('Artículo publicado en el catálogo.', 'success');
        };
      } else if (tab === 'platform') {
        $('admBody').innerHTML =
          '<form id="admPlatForm" style="max-width:480px;">' +
          '<div class="fx-form-row"><label>Aviso global en la plataforma</label><input class="fx-input" id="apAnn" value="' + esc(st.announcement || '') + '"/></div>' +
          '<label class="fx-flex" style="margin-bottom:10px;"><input type="checkbox" id="apMaint" ' + (st.maintenanceMode ? 'checked' : '') + '/> Activar modo mantenimiento</label>' +
          '<button class="fx-btn fx-btn-primary" type="submit">Guardar configuración</button></form>';
        $('admPlatForm').onsubmit = async function (e) {
          e.preventDefault();
          await api('/api/admin/platform', { method: 'POST', body: JSON.stringify({ announcement: $('apAnn').value, maintenanceMode: $('apMaint').checked }) });
          state.health.announcement = $('apAnn').value;
          toast('Configuración guardada.', 'success');
        };
      } else if (tab === 'audit') {
        var ar = await api('/api/admin/audit-logs');
        $('admBody').innerHTML = ar.logs.length
          ? '<table class="fx-table"><thead><tr><th>Fecha</th><th>Administrador</th><th>Acción</th><th>Objetivo</th><th>Detalles</th></tr></thead><tbody>' +
            ar.logs.map(function (l) {
              return '<tr><td>' + fmtDate(l.CreatedAt) + '</td><td><strong>' + esc(l.AdminUsername) + '</strong></td><td>' + esc(l.Action) + '</td><td>' + esc(l.TargetType + ':' + l.TargetId) + '</td><td>' + esc(l.Details) + '</td></tr>';
            }).join('') + '</tbody></table>'
          : '<div class="fx-empty">Sin registros de auditoría.</div>';
      }
    }
    document.querySelectorAll('#admTabs .fx-tab').forEach(function (b) { b.onclick = function () { showTab(b.getAttribute('data-at')); }; });
    showTab('dash');
  }

  // ---------- 11. SETTINGS ----------
  function renderSettings() {
    $('pageContainer').innerHTML =
      '<div class="fx-panel"><div class="fx-panel-header"><span>⚙ ' + t('settings') + '</span></div>' +
      '<div class="fx-panel-body" style="max-width:520px;">' +
      '<div class="fx-form-row"><label>' + t('language') + '</label><select class="fx-select" id="setLang"><option value="es">Español</option><option value="en">English</option></select></div>' +
      '<div class="fx-alert fx-alert-info"><strong>Backend activo:</strong> ' + esc(state.health.backendMode) + ' · Versión Firex ' + esc(state.health.version) + '<br/>Para conectar con Supabase en la nube, consulta <code>docs/SUPABASE_SETUP.md</code>.</div>' +
      '<div class="fx-flex"><button class="fx-btn fx-btn-primary" id="setSave">Guardar</button><button class="fx-btn fx-btn-danger" id="setLogout">Cerrar sesión</button></div>' +
      '</div></div>';
    $('setLang').value = window.FirexI18n.getLang();
    $('setSave').onclick = async function () {
      var l = $('setLang').value;
      window.FirexI18n.setLang(l);
      await api('/api/user/language', { method: 'POST', body: JSON.stringify({ language: l }) });
      applyI18nLabels();
      toast(t('saved'), 'success');
      renderSettings();
    };
    $('setLogout').onclick = doLogout;
  }

  async function doLogout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
    state.token = '';
    state.user = null;
    localStorage.removeItem('firex_token');
    showAuth('login');
  }

  function bindDynamicActions() {
    var scope = $('pageContainer') || document;
    scope.querySelectorAll('[data-play-game]').forEach(function (b) {
      b.onclick = function () { launchGame(b.getAttribute('data-play-game')); };
    });
    scope.querySelectorAll('[data-open-game]').forEach(function (el) {
      el.onclick = function () { navigate('game', el.getAttribute('data-open-game')); };
    });
    scope.querySelectorAll('[data-open-profile]').forEach(function (el) {
      el.onclick = function (e) { e.preventDefault(); navigate('profile', el.getAttribute('data-open-profile')); };
    });
    scope.querySelectorAll('[data-nav]').forEach(function (el) {
      el.onclick = function (e) { e.preventDefault(); navigate(el.getAttribute('data-nav')); };
    });
  }

  // Static shell listeners
  document.querySelectorAll('[data-nav]').forEach(function (el) {
    el.addEventListener('click', function () { navigate(el.getAttribute('data-nav')); });
  });
  $('btnLogout').onclick = doLogout;
  $('globalSearchForm').onsubmit = function (e) {
    e.preventDefault();
    navigate('games', $('globalSearchInput').value.trim());
  };
  $('btnNotif').onclick = async function () {
    await refreshNotifications();
    renderModal('Notificaciones',
      state.notifications.length
        ? state.notifications.map(function (n) {
            return '<div style="padding:8px 0;border-bottom:1px solid #EEE;"><strong>' + esc(n.title) + '</strong><div class="fx-muted" style="font-size:12px;">' + esc(n.body) + '</div></div>';
          }).join('')
        : '<div class="fx-empty">No tienes notificaciones.</div>',
      '<button class="fx-btn fx-btn-primary" id="mReadAll">Marcar leídas</button><button class="fx-btn" id="mOk">Cerrar</button>'
    );
    $('mReadAll').onclick = async function () {
      await api('/api/notifications/read-all', { method: 'POST' });
      refreshNotifications(); closeModal();
    };
  };

  boot();
})();

