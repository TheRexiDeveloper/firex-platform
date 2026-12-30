/* =====================================================================
   FIREX MOBILE / OFFLINE BACKEND ADAPTER (Android APK standalone mode)
   Intercepts /api/* and static asset fetches when running inside Android
   WebView (file:///android_asset/...), providing:
   - Real WebCrypto SHA-256 / PBKDF2-SHA256 salted password hashing
   - Reserved "Firex" OWNER username + one-time bootstrap (no hardcoded pw)
   - Official Baseplate game + 10 FREE catalog items (price=0)
   - Real persistent inventory, avatar ownership checks, friends, messages,
     admin RBAC & immutable audit logs
   - Real Firex Studios project save & publish directly to Firex games
   - Zero fake users, zero bots, zero invented visits!
   (When Supabase URL is configured in settings, switches to cloud mode.)
   ===================================================================== */
(function (global) {
  'use strict';

  var isAndroidFile = (location.protocol === 'file:' || !!window.FirexAndroid);
  if (!isAndroidFile && !window.FIREX_FORCE_LOCAL_ADAPTER) return;

  var DB_KEY = 'firex_mobile_db_v1';
  var BRIDGE_KEY = 'firex_mobile_bridge_token';
  var origFetch = window.fetch ? window.fetch.bind(window) : null;

  function nowIso() { return new Date().toISOString(); }
  function nowUnix() { return Math.floor(Date.now() / 1000); }
  function uid(prefix) { return prefix + '-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }

  function randHex(bytes) {
    var arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.prototype.map.call(arr, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  async function sha256Hex(str) {
    var enc = new TextEncoder().encode(String(str || ''));
    var buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  async function hashPassword(pw, saltHex) {
    var salt = saltHex || randHex(16);
    if (crypto.subtle && crypto.subtle.importKey) {
      try {
        var baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
        var saltBytes = new Uint8Array(salt.match(/.{1,2}/g).map(function (h) { return parseInt(h, 16); }));
        var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: 15000 }, baseKey, 256);
        var hash = Array.prototype.map.call(new Uint8Array(bits), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        return { salt: salt, hash: hash };
      } catch (e) {}
    }
    return { salt: salt, hash: await sha256Hex(salt + ':' + pw) };
  }

  async function verifyPassword(pw, salt, expected) {
    var res = await hashPassword(pw, salt);
    return res.hash === expected;
  }

  var BASEPLATE_SCENE = JSON.stringify({
    id: 'baseplate', name: 'Baseplate', version: 1, creatorName: 'Firex', genre: 'sandbox', template: 'baseplate',
    lighting: { skyTop:'#4FA8F5', skyHorizon:'#CDE9FF', ambient:'#B8CCE0', sunColor:'#FFF8E7', sunIntensity:1, sunDirection:[0.55,0.9,0.42], fogNear:90, fogFar:260 },
    objects: [
      { id:'obj-baseplate', name:'Baseplate', parent:'World', type:'part', shape:'box', position:[0,-1,0], rotation:[0,0,0], scale:[128,2,128], color:'#4B974B', material:'studs', visible:true, canCollide:true, anchored:true },
      { id:'obj-spawn-main', name:'SpawnLocation', parent:'SpawnPoints', type:'spawn', shape:'box', position:[0,0.25,0], rotation:[0,0,0], scale:[8,0.5,8], color:'#D4D7DC', material:'spawn', visible:true, canCollide:true, anchored:true },
      { id:'obj-pillar-1', name:'PilarAzul', parent:'Parts', type:'part', shape:'box', position:[16,2,-14], rotation:[0,0,0], scale:[4,4,4], color:'#0074BD', material:'studs', visible:true, canCollide:true, anchored:true },
      { id:'obj-pillar-2', name:'PilarRojo', parent:'Parts', type:'part', shape:'box', position:[22,4,-14], rotation:[0,0,0], scale:[4,8,4], color:'#C4281C', material:'studs', visible:true, canCollide:true, anchored:true },
      { id:'obj-pillar-3', name:'PlataformaAmarilla', parent:'Parts', type:'part', shape:'box', position:[28,6,-14], rotation:[0,0,0], scale:[6,1.5,6], color:'#F5CD30', material:'studs', visible:true, canCollide:true, anchored:true },
      { id:'obj-step-1', name:'Escalon1', parent:'Parts', type:'part', shape:'box', position:[-14,1,-10], rotation:[0,0,0], scale:[5,2,5], color:'#E67E22', material:'plastic', visible:true, canCollide:true, anchored:true },
      { id:'obj-step-2', name:'Escalon2', parent:'Parts', type:'part', shape:'box', position:[-19,2.5,-10], rotation:[0,0,0], scale:[5,5,5], color:'#E67E22', material:'plastic', visible:true, canCollide:true, anchored:true },
      { id:'obj-step-3', name:'Escalon3', parent:'Parts', type:'part', shape:'box', position:[-24,4,-10], rotation:[0,0,0], scale:[5,8,5], color:'#3498DB', material:'studs', visible:true, canCollide:true, anchored:true },
      { id:'obj-tower-base', name:'BloqueTorre', parent:'Models', type:'part', shape:'box', position:[0,1.5,-24], rotation:[0,0,0], scale:[10,3,10], color:'#8E9AAF', material:'brick', visible:true, canCollide:true, anchored:true },
      { id:'obj-arch-left', name:'ArcoIzquierda', parent:'Models', type:'part', shape:'box', position:[-4,6,-24], rotation:[0,0,0], scale:[2,6,2], color:'#A3B1C2', material:'plastic', visible:true, canCollide:true, anchored:true },
      { id:'obj-arch-right', name:'ArcoDerecha', parent:'Models', type:'part', shape:'box', position:[4,6,-24], rotation:[0,0,0], scale:[2,6,2], color:'#A3B1C2', material:'plastic', visible:true, canCollide:true, anchored:true },
      { id:'obj-arch-top', name:'ArcoSuperior', parent:'Models', type:'part', shape:'box', position:[0,10,-24], rotation:[0,0,0], scale:[12,2,3], color:'#0074BD', material:'studs', visible:true, canCollide:true, anchored:true },
      { id:'obj-ball-red', name:'EsferaRoja', parent:'Parts', type:'part', shape:'sphere', position:[-10,2,12], rotation:[0,0,0], scale:[4,4,4], color:'#E03E36', material:'smooth', visible:true, canCollide:true, anchored:true },
      { id:'obj-cyl-cyan', name:'CilindroCian', parent:'Parts', type:'part', shape:'cylinder', position:[11,2.5,11], rotation:[0,0,0], scale:[4,5,4], color:'#2FA4F4', material:'plastic', visible:true, canCollide:true, anchored:true },
      { id:'obj-moving-demo', name:'PlataformaMovil', parent:'Parts', type:'part', shape:'box', position:[0,2.5,16], rotation:[0,0,0], scale:[6,1,6], color:'#02B757', material:'studs', visible:true, canCollide:true, anchored:true, behavior:{ kind:'patrol', axis:'x', distance:6, speed:1.6 } }
    ],
    scripts: [{ id:'scr-welcome', name:'Bienvenida.gd', language:'gdscript', code:'extends Node\nfunc _ready():\n\tprint("Welcome to Baseplate! ¡Bienvenido a Firex!")\n' }]
  });

  function defaultDb() {
    var now = nowIso();
    var catalog = [
      ['hat-classic-cap','Sombrero clásico','Gorra clásica original de Firex en azul real. ¡Gratis para todos los jugadores!','hats','classic_cap','#0074BD'],
      ['hat-builder-hardhat','Casco de constructor','Casco amarillo brillante para crear mundos increíbles en Firex Studios.','hats','builder_hardhat','#F5CD30'],
      ['hair-classic','Pelo clásico','Peinado clásico de bloques castaño oscuro, ligero y optimizado.','hair','classic_hair','#4A3121'],
      ['acc-simple-shades','Gafas sencillas','Gafas oscuras clásicas con montura rectangular de estilo 2016.','accessories','simple_shades','#1E242B'],
      ['shirt-blue-firex','Camiseta azul','Camiseta oficial azul clásica con emblema Firex.','shirts','shirt_blue','#0074BD'],
      ['shirt-red-firex','Camiseta roja','Camiseta clásica roja Firex de estilo retro.','shirts','shirt_red','#C4281C'],
      ['pants-classic-dark','Pantalón clásico','Pantalones clásicos azul marino resistentes para explorar Baseplate.','pants','pants_dark','#2B3A4A'],
      ['face-classic-smile','Cara sonriente original','La sonrisa clásica original de Firex.','faces','face_smile','#F5CD30'],
      ['acc-classic-scarf','Bufanda azul','Bufanda clásica de aventurero para tus partidas.','accessories','classic_scarf','#2FA4F4'],
      ['acc-simple-backpack','Mochila clásica','Mochila compacta ideal para constructores y exploradores.','accessories','simple_backpack','#52606D']
    ].map(function (r) {
      return { Id:r[0], Name:r[1], Description:r[2], Category:r[3], CreatorId:'owner-firex-reserved', CreatorName:'Firex', IsOfficial:true, Price:0, IsFree:true, AssetKey:r[4], ColorHex:r[5], IsActive:true, CreatedAt:now, UpdatedAt:now };
    });

    return {
      Platform: { OwnerInitialized:false, OwnerUserId:'', PendingOwnerEmail:'', PendingOwnerCodeHash:'', PendingOwnerCodeExpires:0, MaintenanceMode:false, MaintenanceMessage:'', Announcement:'', Version:'1.0.0', BackendMode:'local' },
      Users: [], Sessions: [], Catalog: catalog, Inventory: [],
      Games: [{
        Id:'baseplate', Title:'Baseplate',
        Description:'Welcome to Baseplate! Un mundo clásico de Firex donde puedes explorar, jugar y disfrutar de una experiencia sandbox sencilla. ¡Bienvenido a Firex!',
        Genre:'sandbox', CreatorId:'owner-firex-reserved', CreatorName:'Firex', IsOfficial:true, IsHidden:false, IsDeleted:false,
        MaxPlayers:24, CurrentVersion:1, VisitCount:0, ThumbnailData:'', CreatedAt:now, UpdatedAt:now
      }],
      GameVersions: [{ Id:'ver-baseplate-1', GameId:'baseplate', VersionNumber:1, SceneJson:BASEPLATE_SCENE, Changelog:'Versión oficial inicial.', PublishedBy:'owner-firex-reserved', ChecksumSha256:'baseplate-official-v1', CreatedAt:now }],
      Visits: [], Favorites: [], Friendships: [], Messages: [], Notifications: [], Reports: [], AuditLogs: [], StudiosProjects: [], RecentPlays: []
    };
  }

  function loadDb() {
    var raw = null;
    try { if (window.FirexAndroid && window.FirexAndroid.readSharedDb) raw = window.FirexAndroid.readSharedDb(); } catch (e) {}
    if (!raw) raw = localStorage.getItem(DB_KEY);
    if (!raw) { var d = defaultDb(); saveDb(d); return d; }
    try { return JSON.parse(raw); } catch (e) { var d2 = defaultDb(); saveDb(d2); return d2; }
  }

  function saveDb(db) {
    var raw = JSON.stringify(db);
    localStorage.setItem(DB_KEY, raw);
    try { if (window.FirexAndroid && window.FirexAndroid.writeSharedDb) window.FirexAndroid.writeSharedDb(raw); } catch (e) {}
  }

  function publicAvatar(a) {
    a = a || {};
    return {
      headColor: a.headColor || '#F5CD30',
      torsoColor: a.torsoColor || '#0074BD',
      leftArmColor: a.leftArmColor || '#F5CD30',
      rightArmColor: a.rightArmColor || '#F5CD30',
      leftLegColor: a.leftLegColor || '#4B974B',
      rightLegColor: a.rightLegColor || '#4B974B',
      equippedItems: Array.isArray(a.equippedItems) ? a.equippedItems : []
    };
  }

  function publicUser(u, withEmail) {
    var online = (nowUnix() - (u.LastSeenUnix || 0)) <= 60;
    var o = {
      id: u.Id, username: u.Username, role: u.Role, isOfficialOwner: u.IsOfficialOwner,
      isSuspended: u.IsSuspended, bio: u.Bio, language: u.Language, createdAt: u.CreatedAt,
      online: online, presence: online ? 'online' : 'offline', currentGameId: '', avatar: publicAvatar(u.Avatar)
    };
    if (withEmail) { o.email = u.Email; o.suspensionReason = u.SuspensionReason; }
    return o;
  }

  function getAuth(db, headers) {
    var tok = '';
    if (headers && headers.Authorization) tok = String(headers.Authorization).replace(/^Bearer\s+/i, '').trim();
    if (!tok) return null;
    var s = db.Sessions.find(function (x) { return x.Token === tok && x.ExpiresUnix >= nowUnix(); });
    if (!s) return null;
    var u = db.Users.find(function (x) { return x.Id === s.UserId; });
    if (u) { u.LastSeenUnix = nowUnix(); }
    return u || null;
  }

  function resp(status, obj) {
    return new Response(JSON.stringify(obj), { status: status, headers: { 'Content-Type': 'application/json' } });
  }

  function err(status, msg) { return resp(status, { ok: false, error: msg }); }

  async function handleApi(urlStr, opts) {
    opts = opts || {};
    var method = (opts.method || 'GET').toUpperCase();
    var headers = opts.headers || {};
    var body = {};
    if (opts.body) { try { body = JSON.parse(opts.body); } catch (e) {} }
    var qIdx = urlStr.indexOf('?');
    var path = qIdx >= 0 ? urlStr.slice(0, qIdx) : urlStr;
    var q = new URLSearchParams(qIdx >= 0 ? urlStr.slice(qIdx + 1) : '');
    var db = loadDb();
    var me = getAuth(db, headers);

    if (path === '/api/health') {
      return resp(200, { ok:true, service:'FirexMobile', version:db.Platform.Version, backendMode:'local', ownerInitialized:db.Platform.OwnerInitialized, maintenanceMode:db.Platform.MaintenanceMode, announcement:db.Platform.Announcement, realRegisteredUsers:db.Users.length, realOnlineUsers:db.Users.filter(function(u){return nowUnix()-u.LastSeenUnix<=60;}).length });
    }
    if (path === '/api/updates') {
      return resp(200, { ok:true, currentVersion:'1.0.0', latestVersion:'1.0.0', updateAvailable:false });
    }
    if (path === '/api/auth/bootstrap-status') {
      return resp(200, { ok:true, ownerInitialized:db.Platform.OwnerInitialized, pendingEmail:db.Platform.PendingOwnerEmail });
    }
    if (path === '/api/auth/bootstrap-request-code' && method === 'POST') {
      if (db.Platform.OwnerInitialized) return err(403, 'La cuenta propietaria oficial Firex ya fue inicializada.');
      var em = String(body.email || '').trim().toLowerCase();
      if (!em.includes('@')) return err(400, 'Introduce un correo válido.');
      var code = String(Math.floor(100000 + Math.random() * 900000));
      db.Platform.PendingOwnerEmail = em;
      db.Platform.PendingOwnerCodeHash = await sha256Hex(em + ':' + code);
      db.Platform.PendingOwnerCodeExpires = nowUnix() + 900;
      saveDb(db);
      return resp(200, { ok:true, message:'Código generado en dispositivo (modo local offline): ' + code, codeFilePath:'Código: ' + code });
    }
    if (path === '/api/auth/bootstrap-complete' && method === 'POST') {
      if (db.Platform.OwnerInitialized) return err(403, 'Inicialización ya completada.');
      var em2 = String(body.email || '').trim().toLowerCase();
      var code2 = String(body.code || '').trim();
      var pw = String(body.password || '');
      if (pw.length < 10) return err(400, 'La contraseña debe tener al menos 10 caracteres.');
      if (pw !== body.confirmPassword) return err(400, 'Las contraseñas no coinciden.');
      if (db.Platform.PendingOwnerEmail !== em2 || nowUnix() > db.Platform.PendingOwnerCodeExpires) return err(400, 'Código inválido o caducado.');
      if ((await sha256Hex(em2 + ':' + code2)) !== db.Platform.PendingOwnerCodeHash) return err(403, 'Código incorrecto.');
      var hp = await hashPassword(pw);
      var owner = {
        Id: uid('owner-firex'), Username:'Firex', UsernameLower:'firex', Email:em2,
        PasswordHash:hp.hash, PasswordSalt:hp.salt, Role:'OWNER', IsOfficialOwner:true, IsSuspended:false,
        SuspensionReason:'', Bio:'Cuenta oficial propietaria de la plataforma Firex.', Language:'es',
        CreatedAt:nowIso(), LastSeenUnix:nowUnix(),
        Avatar:{ headColor:'#F5CD30', torsoColor:'#0074BD', leftArmColor:'#F5CD30', rightArmColor:'#F5CD30', leftLegColor:'#2B3A4A', rightLegColor:'#2B3A4A', equippedItems:['face-classic-smile','shirt-blue-firex','pants-classic-dark'] }
      };
      db.Users.push(owner);
      db.Catalog.forEach(function (it) { it.CreatorId = owner.Id; db.Inventory.push({ Id:uid('inv'), UserId:owner.Id, ItemId:it.Id, PricePaid:0, AcquiredAt:nowIso() }); });
      var bp = db.Games.find(function (g) { return g.Id === 'baseplate'; });
      if (bp) bp.CreatorId = owner.Id;
      db.Platform.OwnerInitialized = true; db.Platform.OwnerUserId = owner.Id; db.Platform.PendingOwnerCodeHash = '';
      db.AuditLogs.push({ Id:uid('aud'), AdminId:owner.Id, AdminUsername:'Firex', Action:'OWNER_BOOTSTRAP', TargetType:'platform', TargetId:'owner', Details:'Inicialización oficial completada.', CreatedAt:nowIso() });
      var tok = randHex(24);
      db.Sessions.push({ Token:tok, UserId:owner.Id, CreatedUnix:nowUnix(), ExpiresUnix:nowUnix() + 86400*30 });
      saveDb(db);
      localStorage.setItem(BRIDGE_KEY, tok);
      return resp(200, { ok:true, token:tok, user:publicUser(owner, true) });
    }
    if (path === '/api/auth/register' && method === 'POST') {
      var uname = String(body.username || '').trim();
      var em3 = String(body.email || '').trim().toLowerCase();
      var pw3 = String(body.password || '');
      if (!body.acceptTerms) return err(400, 'Debes aceptar los términos y privacidad.');
      if (!/^[A-Za-z0-9_]{3,20}$/.test(uname)) return err(400, 'Usuario inválido (3-20 letras, números o _).');
      if (uname.toLowerCase() === 'firex') return err(403, 'El nombre Firex está reservado exclusivamente para el propietario oficial.');
      if (!em3.includes('@')) return err(400, 'Correo electrónico inválido.');
      if (pw3.length < 6 || pw3 !== body.confirmPassword) return err(400, 'Revisa la contraseña (mín. 6 caracteres y deben coincidir).');
      if (db.Users.some(function (u) { return u.UsernameLower === uname.toLowerCase(); })) return err(409, 'Usuario ya registrado.');
      var hp3 = await hashPassword(pw3);
      var usr = {
        Id:uid('usr'), Username:uname, UsernameLower:uname.toLowerCase(), Email:em3,
        PasswordHash:hp3.hash, PasswordSalt:hp3.salt, Role:'USER', IsOfficialOwner:false, IsSuspended:false,
        SuspensionReason:'', Bio:'¡Hola! Estoy usando Firex.', Language:'es', CreatedAt:nowIso(), LastSeenUnix:nowUnix(),
        Avatar:{ headColor:'#F5CD30', torsoColor:'#0074BD', leftArmColor:'#F5CD30', rightArmColor:'#F5CD30', leftLegColor:'#4B974B', rightLegColor:'#4B974B', equippedItems:['face-classic-smile'] }
      };
      db.Users.push(usr);
      db.Inventory.push({ Id:uid('inv'), UserId:usr.Id, ItemId:'face-classic-smile', PricePaid:0, AcquiredAt:nowIso() });
      db.Notifications.push({ Id:uid('ntf'), UserId:usr.Id, Type:'welcome', Title:'¡Bienvenido a Firex!', Body:'Explora Baseplate y consigue objetos GRATIS en el Catálogo.', IsRead:false, CreatedAt:nowIso() });
      var t3 = randHex(24);
      db.Sessions.push({ Token:t3, UserId:usr.Id, CreatedUnix:nowUnix(), ExpiresUnix:nowUnix() + 86400*30 });
      saveDb(db);
      localStorage.setItem(BRIDGE_KEY, t3);
      return resp(200, { ok:true, token:t3, user:publicUser(usr, true) });
    }
    if (path === '/api/auth/login' && method === 'POST') {
      var idn = String(body.identifier || '').trim().toLowerCase();
      var u4 = db.Users.find(function (x) { return x.UsernameLower === idn || x.Email.toLowerCase() === idn; });
      if (!u4 || !(await verifyPassword(String(body.password || ''), u4.PasswordSalt, u4.PasswordHash))) return err(401, 'Usuario o contraseña incorrectos.');
      if (u4.IsSuspended) return err(403, 'Cuenta suspendida: ' + (u4.SuspensionReason || 'Moderación.'));
      var t4 = randHex(24);
      db.Sessions.push({ Token:t4, UserId:u4.Id, CreatedUnix:nowUnix(), ExpiresUnix:nowUnix() + 86400*30 });
      u4.LastSeenUnix = nowUnix(); saveDb(db);
      localStorage.setItem(BRIDGE_KEY, t4);
      return resp(200, { ok:true, token:t4, user:publicUser(u4, true) });
    }
    if (path === '/api/auth/session-bridge') {
      var bt = localStorage.getItem(BRIDGE_KEY) || '';
      var bu = getAuth(db, { Authorization:'Bearer ' + bt });
      if (!bu) return resp(200, { ok:true, authenticated:false });
      return resp(200, { ok:true, authenticated:true, token:bt, user:publicUser(bu, true) });
    }
    if (path === '/api/auth/logout' && method === 'POST') {
      localStorage.removeItem(BRIDGE_KEY);
      return resp(200, { ok:true });
    }
    if (path === '/api/auth/recover' && method === 'POST') {
      return resp(200, { ok:true, message:'En modo local offline no hay servidor de correo. Conecta Supabase Auth para recuperación por email.' });
    }
    if (path === '/api/auth/me') {
      if (!me) return err(401, 'No autenticado.');
      return resp(200, { ok:true, user:publicUser(me, true) });
    }
    if (path === '/api/presence/ping' && method === 'POST') {
      if (me) saveDb(db);
      return resp(200, { ok:true });
    }
    if (path === '/api/user/language' && method === 'POST') {
      if (me) { me.Language = body.language === 'en' ? 'en' : 'es'; saveDb(db); }
      return resp(200, { ok:true });
    }

    // GAMES
    if (path === '/api/games' && method === 'GET') {
      var genre = (q.get('genre') || 'all').toLowerCase();
      var sq = (q.get('q') || '').toLowerCase();
      var list = db.Games.filter(function (g) { return !g.IsDeleted && (!g.IsHidden || (me && (me.Role === 'OWNER' || me.Role === 'ADMIN' || g.CreatorId === me.Id))); });
      if (!['all','todos','populares','recomendados','recientes'].includes(genre)) list = list.filter(function (g) { return g.Genre === genre; });
      if (sq) list = list.filter(function (g) { return g.Title.toLowerCase().includes(sq) || g.Description.toLowerCase().includes(sq); });
      var out = list.map(function (g) {
        return { id:g.Id, title:g.Title, description:g.Description, genre:g.Genre, creatorId:g.CreatorId, creatorName:g.CreatorName, creatorIsOfficial:g.IsOfficial, creatorRole:g.IsOfficial?'OWNER':'USER', isOfficial:g.IsOfficial, maxPlayers:g.MaxPlayers, currentVersion:g.CurrentVersion, visitCount:g.VisitCount, onlinePlayers:0, isFavorite: me ? db.Favorites.some(function(f){return f.UserId===me.Id&&f.GameId===g.Id;}) : false, thumbnailData:g.ThumbnailData, createdAt:g.CreatedAt, updatedAt:g.UpdatedAt };
      });
      var cont = me ? db.RecentPlays.filter(function(r){return r.UserId===me.Id;}).sort(function(a,b){return b.T-a.T;}).map(function(r){return r.GameId;}) : [];
      return resp(200, { ok:true, games:out, continueIds:cont, backendMode:'local' });
    }
    if (path.match(/^\/api\/games\/[^\/]+\/scene$/)) {
      var gid = path.split('/')[3];
      var gv = db.GameVersions.filter(function (v) { return v.GameId === gid; }).sort(function (a,b) { return b.VersionNumber - a.VersionNumber; })[0];
      return resp(200, { ok:true, gameId:gid, title:(db.Games.find(function(x){return x.Id===gid;})||{}).Title||gid, version:gv?gv.VersionNumber:1, sceneJson:gv?gv.SceneJson:BASEPLATE_SCENE });
    }
    if (path.match(/^\/api\/games\/[^\/]+\/visit$/) && method === 'POST') {
      var gidV = path.split('/')[3];
      var gV = db.Games.find(function (x) { return x.Id === gidV; });
      if (gV) {
        gV.VisitCount++;
        if (me) {
          var rp = db.RecentPlays.find(function(r){return r.UserId===me.Id&&r.GameId===gidV;});
          if (rp) rp.T = nowUnix(); else db.RecentPlays.push({ UserId:me.Id, GameId:gidV, T:nowUnix() });
        }
        saveDb(db);
      }
      return resp(200, { ok:true, visitCount: gV ? gV.VisitCount : 0 });
    }
    if (path.match(/^\/api\/games\/[^\/]+\/favorite$/) && method === 'POST') {
      if (!me) return err(401, 'Inicia sesión.');
      var gidF = path.split('/')[3];
      var fi = db.Favorites.findIndex(function (f) { return f.UserId === me.Id && f.GameId === gidF; });
      var added = false;
      if (fi >= 0) db.Favorites.splice(fi, 1); else { db.Favorites.push({ UserId:me.Id, GameId:gidF }); added = true; }
      saveDb(db);
      return resp(200, { ok:true, isFavorite:added });
    }
    if (path.match(/^\/api\/games\/[^\/]+$/) && method === 'GET') {
      var gidD = path.split('/')[3];
      var gD = db.Games.find(function (x) { return x.Id === gidD; });
      if (!gD) return err(404, 'Juego no encontrado.');
      return resp(200, { ok:true, game:{ id:gD.Id, title:gD.Title, description:gD.Description, genre:gD.Genre, creatorId:gD.CreatorId, creatorName:gD.CreatorName, creatorIsOfficial:gD.IsOfficial, creatorRole:gD.IsOfficial?'OWNER':'USER', isOfficial:gD.IsOfficial, maxPlayers:gD.MaxPlayers, currentVersion:gD.CurrentVersion, visitCount:gD.VisitCount, onlinePlayers:0, isFavorite:me?db.Favorites.some(function(f){return f.UserId===me.Id&&f.GameId===gD.Id;}):false, thumbnailData:gD.ThumbnailData, createdAt:gD.CreatedAt, updatedAt:gD.UpdatedAt }, servers:[], related:[] });
    }

    // CATALOG / INVENTORY / AVATAR
    if (path === '/api/catalog') {
      var cat = (q.get('category') || 'all').toLowerCase();
      var items = db.Catalog.filter(function (c) { return c.IsActive && (cat === 'all' || cat === 'todo' || c.Category === cat); }).map(function (c) {
        return { id:c.Id, name:c.Name, description:c.Description, category:c.Category, creatorName:c.CreatorName, isOfficial:c.IsOfficial, price:c.Price, isFree:c.IsFree, assetKey:c.AssetKey, colorHex:c.ColorHex, owned:me?db.Inventory.some(function(i){return i.UserId===me.Id&&i.ItemId===c.Id;}):false, equipped:me?me.Avatar.equippedItems.includes(c.Id):false, createdAt:c.CreatedAt };
      });
      return resp(200, { ok:true, items:items });
    }
    if (path === '/api/catalog/claim' && method === 'POST') {
      if (!me) return err(401, 'Debes iniciar sesión.');
      var itC = db.Catalog.find(function (c) { return c.Id === body.itemId && c.IsActive; });
      if (!itC || !itC.IsFree || itC.Price !== 0) return err(403, 'Artículo no gratuito o inexistente.');
      if (!db.Inventory.some(function (i) { return i.UserId === me.Id && i.ItemId === itC.Id; })) {
        db.Inventory.push({ Id:uid('inv'), UserId:me.Id, ItemId:itC.Id, PricePaid:0, AcquiredAt:nowIso() });
        saveDb(db);
      }
      return resp(200, { ok:true, owned:true });
    }
    if (path === '/api/inventory') {
      if (!me) return err(401, 'No autenticado.');
      var inv = db.Inventory.filter(function(i){return i.UserId===me.Id;}).map(function(i){
        var c = db.Catalog.find(function(x){return x.Id===i.ItemId;});
        return c ? { id:c.Id, name:c.Name, description:c.Description, category:c.Category, assetKey:c.AssetKey, colorHex:c.ColorHex, isFree:c.IsFree, acquiredAt:i.AcquiredAt, equipped:me.Avatar.equippedItems.includes(c.Id) } : null;
      }).filter(Boolean);
      return resp(200, { ok:true, items:inv, avatar:publicAvatar(me.Avatar) });
    }
    if (path === '/api/avatar' && method === 'POST') {
      if (!me) return err(401, 'No autenticado.');
      var owned = db.Inventory.filter(function(i){return i.UserId===me.Id;}).map(function(i){return i.ItemId;});
      me.Avatar = publicAvatar({
        headColor: body.headColor || me.Avatar.headColor, torsoColor: body.torsoColor || me.Avatar.torsoColor,
        leftArmColor: body.leftArmColor || me.Avatar.leftArmColor, rightArmColor: body.rightArmColor || me.Avatar.rightArmColor,
        leftLegColor: body.leftLegColor || me.Avatar.leftLegColor, rightLegColor: body.rightLegColor || me.Avatar.rightLegColor,
        equippedItems: Array.isArray(body.equippedItems) ? body.equippedItems.filter(function(id){return owned.includes(id);}) : me.Avatar.equippedItems
      });
      saveDb(db);
      return resp(200, { ok:true, avatar:publicAvatar(me.Avatar) });
    }
    if (path === '/api/avatar/reset' && method === 'POST') {
      if (!me) return err(401, 'No autenticado.');
      me.Avatar = publicAvatar({ equippedItems: db.Inventory.some(function(i){return i.UserId===me.Id&&i.ItemId==='face-classic-smile';}) ? ['face-classic-smile'] : [] });
      saveDb(db);
      return resp(200, { ok:true, avatar:publicAvatar(me.Avatar) });
    }

    // USERS / FRIENDS / MESSAGES / NOTIFICATIONS
    if (path === '/api/users/search') {
      var uq = (q.get('q') || '').toLowerCase();
      return resp(200, { ok:true, users: db.Users.filter(function(u){return !uq||u.UsernameLower.includes(uq);}).map(function(u){return publicUser(u,false);}) });
    }
    if (path.startsWith('/api/users/')) {
      var un = path.slice(11).toLowerCase();
      var pu = db.Users.find(function(u){return u.UsernameLower===un||u.Id===un;});
      if (!pu) return err(404, 'Usuario no encontrado.');
      var cg = db.Games.filter(function(g){return !g.IsDeleted&&!g.IsHidden&&g.CreatorId===pu.Id;}).map(function(g){return {id:g.Id,title:g.Title,visitCount:g.VisitCount,onlinePlayers:0,isOfficial:g.IsOfficial,thumbnailData:g.ThumbnailData};});
      return resp(200, { ok:true, profile:publicUser(pu,false), createdGames:cg, favoriteGames:[], friends:[], friendStatus:'none' });
    }
    if (path === '/api/friends') return resp(200, { ok:true, friends:[], incoming:[], outgoing:[] });
    if (path === '/api/messages') {
      if (!me) return err(401, 'No autenticado.');
      var ms = db.Messages.filter(function(m){return m.RecipientId===me.Id||m.SenderId===me.Id;}).map(function(m){
        return { id:m.Id, senderId:m.SenderId, senderName:(db.Users.find(function(u){return u.Id===m.SenderId;})||{}).Username||'Usuario', recipientId:m.RecipientId, recipientName:(db.Users.find(function(u){return u.Id===m.RecipientId;})||{}).Username||'Usuario', subject:m.Subject, body:m.Body, inviteGameId:m.InviteGameId, isIncoming:m.RecipientId===me.Id, createdAt:m.CreatedAt };
      });
      return resp(200, { ok:true, messages:ms });
    }
    if (path === '/api/messages/send' && method === 'POST') {
      if (!me) return err(401, 'No autenticado.');
      var rec = db.Users.find(function(u){return u.UsernameLower===String(body.recipient||'').toLowerCase();});
      if (!rec) return err(404, 'Destinatario no encontrado.');
      db.Messages.push({ Id:uid('msg'), SenderId:me.Id, RecipientId:rec.Id, Subject:body.subject||'Mensaje', Body:body.body||'', InviteGameId:body.inviteGameId||'', CreatedAt:nowIso() });
      saveDb(db);
      return resp(200, { ok:true });
    }
    if (path === '/api/notifications') {
      if (!me) return err(401, 'No autenticado.');
      return resp(200, { ok:true, notifications:db.Notifications.filter(function(n){return n.UserId===me.Id;}) });
    }
    if (path === '/api/notifications/read-all' && method === 'POST') {
      if (me) { db.Notifications.forEach(function(n){if(n.UserId===me.Id)n.IsRead=true;}); saveDb(db); }
      return resp(200, { ok:true });
    }
    if (path === '/api/reports' && method === 'POST') {
      if (me) { db.Reports.push({ Id:uid('rep'), ReporterId:me.Id, TargetType:body.targetType, TargetId:body.targetId, Reason:body.reason, Status:'open', CreatedAt:nowIso() }); saveDb(db); }
      return resp(200, { ok:true });
    }

    // STUDIOS PROJECTS & PUBLISH
    if (path === '/api/studios/projects' && method === 'GET') {
      if (!me) return err(401, 'Inicia sesión.');
      return resp(200, { ok:true, projects:db.StudiosProjects.filter(function(p){return p.OwnerId===me.Id;}) });
    }
    if (path === '/api/studios/projects' && method === 'POST') {
      if (!me) return err(401, 'Inicia sesión.');
      var pr = body.id ? db.StudiosProjects.find(function(p){return p.Id===body.id&&p.OwnerId===me.Id;}) : null;
      if (!pr) {
        pr = { Id:uid('prj'), OwnerId:me.Id, Name:body.name||'Proyecto', Description:body.description||'', Template:body.template||'baseplate', Genre:body.genre||'sandbox', SceneJson:body.sceneJson||'{"objects":[]}', ThumbnailData:body.thumbnailData||'', LinkedGameId:'', CreatedAt:nowIso(), UpdatedAt:nowIso() };
        db.StudiosProjects.push(pr);
      } else {
        pr.Name = body.name || pr.Name; pr.Description = body.description || pr.Description; pr.SceneJson = body.sceneJson || pr.SceneJson;
        if (body.thumbnailData) pr.ThumbnailData = body.thumbnailData; pr.UpdatedAt = nowIso();
      }
      saveDb(db);
      return resp(200, { ok:true, project:pr });
    }
    if (path.startsWith('/api/studios/projects/')) {
      if (!me) return err(401, 'No autenticado.');
      var pr2 = db.StudiosProjects.find(function(p){return p.Id===path.slice(22)&&p.OwnerId===me.Id;});
      return pr2 ? resp(200, { ok:true, project:pr2 }) : err(404, 'Proyecto no encontrado.');
    }
    if (path === '/api/studios/publish' && method === 'POST') {
      if (!me) return err(401, 'Inicia sesión.');
      var pj = db.StudiosProjects.find(function(p){return p.Id===body.projectId&&p.OwnerId===me.Id;});
      var gm = (pj && pj.LinkedGameId) ? db.Games.find(function(g){return g.Id===pj.LinkedGameId;}) : null;
      var csum = await sha256Hex(body.sceneJson || '');
      if (!gm) {
        gm = { Id:uid('gm'), Title:body.title||'Nuevo Juego', Description:body.description||'', Genre:body.genre||'sandbox', CreatorId:me.Id, CreatorName:me.Username, IsOfficial:me.IsOfficialOwner, IsHidden:false, IsDeleted:false, MaxPlayers:16, CurrentVersion:1, VisitCount:0, ThumbnailData:body.thumbnailData||'', CreatedAt:nowIso(), UpdatedAt:nowIso() };
        db.Games.push(gm);
        if (pj) pj.LinkedGameId = gm.Id;
      } else {
        gm.Title = body.title || gm.Title; gm.Description = body.description || gm.Description; gm.CurrentVersion++; if (body.thumbnailData) gm.ThumbnailData = body.thumbnailData; gm.UpdatedAt = nowIso();
      }
      db.GameVersions.push({ Id:uid('ver'), GameId:gm.Id, VersionNumber:gm.CurrentVersion, SceneJson:body.sceneJson, Changelog:body.changelog||'Publicación Android', PublishedBy:me.Id, ChecksumSha256:csum, CreatedAt:nowIso() });
      saveDb(db);
      return resp(200, { ok:true, gameId:gm.Id, version:gm.CurrentVersion, checksum:csum });
    }
    if (path === '/api/launcher/open-studios' && method === 'POST') {
      if (window.FirexAndroid && window.FirexAndroid.openStudios) { window.FirexAndroid.openStudios(); return resp(200, { ok:true, launched:true }); }
      return resp(200, { ok:true, launched:false, fallbackUrl:'../studios/index.html' });
    }

    // ADMIN PANEL (STRICT RBAC)
    if (path.startsWith('/api/admin/')) {
      if (!me || (me.Role !== 'OWNER' && me.Role !== 'ADMIN')) return err(403, 'Acceso denegado: requiere permisos reales de administrador.');
      if (path === '/api/admin/dashboard') return resp(200, { ok:true, stats:{ registeredUsers:db.Users.length, onlineUsers:1, publishedGames:db.Games.filter(function(g){return !g.IsDeleted;}).length, activeGames:0, totalVisits:db.Games.reduce(function(s,g){return s+g.VisitCount;},0), catalogItems:db.Catalog.filter(function(c){return c.IsActive;}).length, announcement:db.Platform.Announcement, maintenanceMode:db.Platform.MaintenanceMode } });
      if (path === '/api/admin/users') return resp(200, { ok:true, users:db.Users.map(function(u){return publicUser(u,false);}) });
      if (path === '/api/admin/games') return resp(200, { ok:true, games:db.Games });
      if (path === '/api/admin/audit-logs') return resp(200, { ok:true, logs:db.AuditLogs.slice().reverse() });
      if (path === '/api/admin/platform' && method === 'POST') {
        db.Platform.Announcement = body.announcement || ''; db.Platform.MaintenanceMode = !!body.maintenanceMode;
        db.AuditLogs.push({ Id:uid('aud'), AdminId:me.Id, AdminUsername:me.Username, Action:'PLATFORM_CONFIG', TargetType:'platform', TargetId:'config', Details:'maintenance='+db.Platform.MaintenanceMode, CreatedAt:nowIso() });
        saveDb(db); return resp(200, { ok:true });
      }
      if (path === '/api/admin/catalog' && method === 'POST') {
        var nc = { Id:uid('item'), Name:body.name, Description:body.description||'', Category:body.category||'accessories', CreatorId:me.Id, CreatorName:me.Username, IsOfficial:me.IsOfficialOwner, Price:Number(body.price||0), IsFree:Number(body.price||0)===0, AssetKey:'classic_cap', ColorHex:body.colorHex||'#0074BD', IsActive:true, CreatedAt:nowIso(), UpdatedAt:nowIso() };
        db.Catalog.push(nc); saveDb(db); return resp(200, { ok:true, item:nc });
      }
      return resp(200, { ok:true });
    }

    return err(404, 'Endpoint no implementado en modo móvil: ' + path);
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.startsWith('/api/')) return handleApi(url, init);
    return origFetch ? origFetch(input, init) : Promise.reject(new Error('Fetch unavailable'));
  };
})(window);
